/**
 * Db.gs
 * Batch Google Sheets database helpers, LockService-safe ticket ID generator,
 * and simulated-date-aware getToday() helper.
 */

/**
 * Returns the active container-bound Spreadsheet.
 * Open your Google Sheet and create/open this script via Extensions > Apps Script.
 *
 * @return {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function getSpreadsheet_() {
  var ss = SpreadsheetApp.getActive();
  if (ss) {
    return ss;
  }
  throw new Error(
    'No active spreadsheet found. Open your Google Sheet and create or open this script via Extensions > Apps Script.'
  );
}

/**
 * Returns a Sheet tab by name, throwing a clear error if missing.
 *
 * @param {string} name Tab name
 * @return {GoogleAppsScript.Spreadsheet.Sheet}
 */
function getSheet(name) {
  if (!name || typeof name !== 'string') {
    throw new Error('Sheet name must be a non-empty string.');
  }
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error('Sheet "' + name + '" does not exist. Run setupAll() first.');
  }
  return sheet;
}

/**
 * Reads an entire sheet tab in one batch and returns an array of objects
 * keyed by row 1 header names.
 *
 * @param {string} name Tab name
 * @return {Array<Object>}
 */
function readTable(name) {
  var sheet = getSheet(name);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) {
    return [];
  }

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0];
  var rows = [];

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var isEmptyRow = true;
    var obj = {};

    for (var c = 0; c < headers.length; c++) {
      var header = String(headers[c] || '').trim();
      if (!header) {
        continue;
      }
      var cellVal = row[c];
      if (cellVal !== '' && cellVal !== null && cellVal !== undefined) {
        isEmptyRow = false;
      }
      obj[header] = cellVal;
    }

    if (!isEmptyRow) {
      rows.push(obj);
    }
  }

  return rows;
}

/**
 * Appends a single object as a new row in the target sheet using LockService.
 * Only values matching row 1 headers are written.
 *
 * @param {string} name Tab name
 * @param {Object} obj Row data object
 * @return {Object} The normalized row object written
 */
function appendRow(name, obj) {
  if (!obj || typeof obj !== 'object') {
    throw new Error('appendRow requires a data object.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet(name);
    var lastCol = sheet.getLastColumn();
    if (lastCol === 0) {
      throw new Error('Sheet "' + name + '" has no header row.');
    }

    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var rowValues = [];
    var writtenObj = {};

    for (var c = 0; c < headers.length; c++) {
      var header = String(headers[c] || '').trim();
      var val = obj.hasOwnProperty(header) && obj[header] !== undefined && obj[header] !== null
        ? obj[header]
        : '';
      rowValues.push(val);
      if (header) {
        writtenObj[header] = val;
      }
    }

    var targetRow = sheet.getLastRow() + 1;
    sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);
    return writtenObj;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Appends multiple objects to a sheet in a single batch write using LockService.
 *
 * @param {string} name Tab name
 * @param {Array<Object>} objects Array of row objects
 * @return {number} Number of rows written
 */
function appendRows(name, objects) {
  if (!Array.isArray(objects) || objects.length === 0) {
    return 0;
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet(name);
    var lastCol = sheet.getLastColumn();
    if (lastCol === 0) {
      throw new Error('Sheet "' + name + '" has no header row.');
    }

    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var matrix = [];

    for (var i = 0; i < objects.length; i++) {
      var obj = objects[i] || {};
      var rowValues = [];
      for (var c = 0; c < headers.length; c++) {
        var header = String(headers[c] || '').trim();
        var val = obj.hasOwnProperty(header) && obj[header] !== undefined && obj[header] !== null
          ? obj[header]
          : '';
        rowValues.push(val);
      }
      matrix.push(rowValues);
    }

    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, matrix.length, headers.length).setValues(matrix);
    return matrix.length;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Updates the first row where idColumn equals id, merging fields from obj.
 * Reads and writes in batches under LockService.
 *
 * @param {string} name Tab name
 * @param {string} idColumn Header name to match
 * @param {string|number} id Value to match
 * @param {Object} obj Partial object with fields to update
 * @return {boolean} True if a matching row was found and updated
 */
function updateRow(name, idColumn, id, obj) {
  if (!idColumn || id === undefined || id === null || id === '') {
    throw new Error('updateRow requires idColumn and id.');
  }
  if (!obj || typeof obj !== 'object') {
    throw new Error('updateRow requires an update object.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet(name);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow <= 1 || lastCol === 0) {
      return false;
    }

    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0];
    var idColIndex = -1;

    for (var c = 0; c < headers.length; c++) {
      if (String(headers[c]).trim() === String(idColumn).trim()) {
        idColIndex = c;
        break;
      }
    }
    if (idColIndex === -1) {
      throw new Error('Column "' + idColumn + '" not found in sheet "' + name + '".');
    }

    var targetId = String(id);
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][idColIndex]) === targetId) {
        var updatedRow = values[r].slice();
        for (var col = 0; col < headers.length; col++) {
          var header = String(headers[col] || '').trim();
          if (header && obj.hasOwnProperty(header) && obj[header] !== undefined) {
            updatedRow[col] = obj[header] === null ? '' : obj[header];
          }
        }
        sheet.getRange(r + 1, 1, 1, headers.length).setValues([updatedRow]);
        return true;
      }
    }

    return false;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Returns the active simulate_date setting as YYYY-MM-DD (or '' if unset).
 * Uses CacheService to avoid repeated Settings sheet reads.
 *
 * @return {string}
 */
function getSimulateDateString() {
  try {
    var cache = CacheService.getScriptCache();
    var cached = cache.get('SIMULATE_DATE_VAL');
    if (cached !== null && cached !== undefined) {
      return cached;
    }
  } catch (e) {
    // Ignore cache errors in isolated tests
  }

  var valStr = '';
  try {
    var settingsRows = readTable(CONFIG.SHEETS.SETTINGS);
    for (var i = 0; i < settingsRows.length; i++) {
      if (String(settingsRows[i].key).trim() === 'simulate_date') {
        var raw = settingsRows[i].value;
        if (raw instanceof Date && !isNaN(raw.getTime())) {
          var yyyy = raw.getFullYear();
          var mm = String(raw.getMonth() + 1);
          if (mm.length < 2) mm = '0' + mm;
          var dd = String(raw.getDate());
          if (dd.length < 2) dd = '0' + dd;
          valStr = yyyy + '-' + mm + '-' + dd;
        } else {
          valStr = String(raw || '').trim();
        }
        break;
      }
    }
    try {
      CacheService.getScriptCache().put('SIMULATE_DATE_VAL', valStr, CONFIG.CACHE_TTL_SECONDS || 300);
    } catch (e2) {}
  } catch (err) {
    valStr = '';
  }
  return valStr;
}

/**
 * Ensures a column header exists in row 1 of the given sheet (adds it at the end if missing).
 *
 * @param {string} name Tab name
 * @param {string} columnName Header name to ensure
 */
function ensureColumn_(name, columnName) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet(name);
    var lastCol = sheet.getLastColumn();
    if (lastCol === 0) {
      return;
    }
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    for (var c = 0; c < headers.length; c++) {
      if (String(headers[c]).trim() === columnName) {
        return;
      }
    }
    var newCol = lastCol + 1;
    sheet.getRange(1, newCol, 1, 1).setValues([[columnName]]).setFontWeight('bold');
  } finally {
    lock.releaseLock();
  }
}

/**
 * Deletes the first row where idColumn equals id under LockService.
 *
 * @param {string} name Tab name
 * @param {string} idColumn Header name
 * @param {string|number} id Value to match
 * @return {boolean}
 */
function deleteRowById(name, idColumn, id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet(name);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow <= 1 || lastCol === 0) {
      return false;
    }
    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0];
    var idColIndex = -1;
    for (var c = 0; c < headers.length; c++) {
      if (String(headers[c]).trim() === String(idColumn).trim()) {
        idColIndex = c;
        break;
      }
    }
    if (idColIndex === -1) {
      throw new Error('Column "' + idColumn + '" not found in sheet "' + name + '".');
    }
    var targetId = String(id);
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][idColIndex]) === targetId) {
        sheet.deleteRow(r + 1);
        return true;
      }
    }
    return false;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Returns today's Date, honoring Settings.simulate_date if set.
 * Parses YYYY-MM-DD strings as local calendar dates to avoid UTC offset drift.
 *
 * @return {Date}
 */
function getToday() {
  var str = getSimulateDateString();
  if (str) {
    var ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymdMatch) {
      return new Date(
        Number(ymdMatch[1]),
        Number(ymdMatch[2]) - 1,
        Number(ymdMatch[3])
      );
    }
    var parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}

/**
 * Generates the next sequential ticket ID formatted as TKT-000123.
 * Uses LockService to prevent duplicate IDs under concurrent requests.
 *
 * @return {string}
 */
function generateTicketId() {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var currentStr = props.getProperty('TICKET_COUNTER');
    var currentNum = currentStr ? parseInt(currentStr, 10) : 0;

    if (isNaN(currentNum) || currentNum < 0) {
      currentNum = 0;
    }

    // Sync with existing Tickets sheet if counter was reset or unset
    if (!currentStr) {
      var tickets = [];
      try {
        tickets = readTable(CONFIG.SHEETS.TICKETS);
      } catch (e) {
        tickets = [];
      }
      for (var i = 0; i < tickets.length; i++) {
        var match = String(tickets[i].ticket_id || '').match(/^TKT-(\d+)$/);
        if (match) {
          var num = parseInt(match[1], 10);
          if (num > currentNum) {
            currentNum = num;
          }
        }
      }
    }

    var nextNum = currentNum + 1;
    props.setProperty('TICKET_COUNTER', String(nextNum));

    var padded = String(nextNum);
    while (padded.length < 6) {
      padded = '0' + padded;
    }
    return 'TKT-' + padded;
  } finally {
    lock.releaseLock();
  }
}
