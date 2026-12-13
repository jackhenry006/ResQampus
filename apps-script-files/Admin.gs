/**
 * Admin.gs
 * Admin management handlers for Departments (list/create/update) and
 * System Settings (outbreak_threshold, outbreak_window_minutes, simulate_date,
 * and urgency scoring weights), taking effect immediately without code edits.
 */

/* ---------------- Departments Management ---------------- */

function handleListDepartments_(token) {
  requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  return { departments: readTable(CONFIG.SHEETS.DEPARTMENTS) };
}

function handleCreateDepartment_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var deptId = requireString_(data, 'department_id', { minLength: 3, maxLength: 40 }).toUpperCase();
  var name = requireString_(data, 'name', { minLength: 2, maxLength: 80 });
  var description = data.description ? String(data.description).trim().slice(0, 300) : '';
  var categories = data.categories ? String(data.categories).trim() : '';
  var slaHours = Number(data.sla_hours) || 24;
  var active =
    data.active === undefined
      ? true
      : data.active === true || String(data.active).toLowerCase() === 'true';

  var existing = readTable(CONFIG.SHEETS.DEPARTMENTS);
  for (var i = 0; i < existing.length; i++) {
    if (String(existing[i].department_id || '').trim().toUpperCase() === deptId) {
      throw new Error('Department "' + deptId + '" already exists.');
    }
  }

  var dept = {
    department_id: deptId,
    name: name,
    description: description,
    categories: categories,
    sla_hours: slaHours,
    active: active
  };
  appendRow(CONFIG.SHEETS.DEPARTMENTS, dept);
  try {
    CacheService.getScriptCache().remove('DEPARTMENTS_LIST');
  } catch (e) {}

  return { department: dept };
}

function handleUpdateDepartment_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var deptId = requireString_(data, 'department_id', { minLength: 3, maxLength: 40 }).toUpperCase();
  var name = requireString_(data, 'name', { minLength: 2, maxLength: 80 });
  var description = data.description ? String(data.description).trim().slice(0, 300) : '';
  var categories = data.categories ? String(data.categories).trim() : '';
  var slaHours = Number(data.sla_hours) || 24;
  var active =
    data.active === undefined
      ? true
      : data.active === true || String(data.active).toLowerCase() === 'true';

  var updated = updateRow(CONFIG.SHEETS.DEPARTMENTS, 'department_id', deptId, {
    name: name,
    description: description,
    categories: categories,
    sla_hours: slaHours,
    active: active
  });
  if (!updated) {
    throw new Error('Department not found: ' + deptId);
  }
  try {
    CacheService.getScriptCache().remove('DEPARTMENTS_LIST');
  } catch (e) {}

  return { department_id: deptId, updated: true };
}

/* ---------------- Dynamic System Settings Management ---------------- */

/**
 * Action: getSettings (ADMIN)
 * Returns merged Settings map with defaults so all scoring weights & outbreak settings appear.
 */
function handleGetSettings_(token) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var rows = readTable(CONFIG.SHEETS.SETTINGS);
  var byKey = {};
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].key) {
      byKey[String(rows[i].key).trim()] = String(rows[i].value !== undefined ? rows[i].value : '');
    }
  }

  return {
    settings: {
      simulate_date: byKey.simulate_date !== undefined ? byKey.simulate_date : '',
      outbreak_threshold:
        byKey.outbreak_threshold || String(CONFIG.OUTBREAK_DEFAULTS.THRESHOLD),
      outbreak_window_minutes:
        byKey.outbreak_window_minutes || String(CONFIG.OUTBREAK_DEFAULTS.WINDOW_MINUTES),
      weight_deadline_1_day:
        byKey.weight_deadline_1_day || String(CONFIG.SCORING_WEIGHTS.DEADLINE_1_DAY),
      weight_deadline_7_days:
        byKey.weight_deadline_7_days || String(CONFIG.SCORING_WEIGHTS.DEADLINE_7_DAYS),
      weight_deadline_30_days:
        byKey.weight_deadline_30_days || String(CONFIG.SCORING_WEIGHTS.DEADLINE_30_DAYS),
      weight_blocks_exam:
        byKey.weight_blocks_exam || String(CONFIG.SCORING_WEIGHTS.BLOCKS_EXAM_OR_HALL_TICKET),
      weight_waiting_24h:
        byKey.weight_waiting_24h || String(CONFIG.SCORING_WEIGHTS.WAITING_OVER_24H)
    }
  };
}

/**
 * Action: updateSettings (ADMIN)
 * Updates Settings in a single batch, invalidates caches, and immediately recalculates
 * open ticket urgency and outbreak detection.
 */
function handleUpdateSettings_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var input = requireObject_(data, 'data');

  var numericSpecs = [
    { key: 'outbreak_threshold', min: 2, max: 500 },
    { key: 'outbreak_window_minutes', min: 5, max: 1440 },
    { key: 'weight_deadline_1_day', min: 0, max: 200 },
    { key: 'weight_deadline_7_days', min: 0, max: 200 },
    { key: 'weight_deadline_30_days', min: 0, max: 200 },
    { key: 'weight_blocks_exam', min: 0, max: 200 },
    { key: 'weight_waiting_24h', min: 0, max: 200 }
  ];

  var updates = {};
  if (input.hasOwnProperty('simulate_date')) {
    var sim = String(input.simulate_date || '').trim();
    if (sim !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(sim) || !parseCalendarDate_(sim))) {
      throw new Error('simulate_date must be YYYY-MM-DD or empty string.');
    }
    updates.simulate_date = sim;
  }

  for (var s = 0; s < numericSpecs.length; s++) {
    var spec = numericSpecs[s];
    if (input.hasOwnProperty(spec.key)) {
      var val = Number(input[spec.key]);
      if (isNaN(val) || val < spec.min || val > spec.max) {
        throw new Error(spec.key + ' must be between ' + spec.min + ' and ' + spec.max + '.');
      }
      updates[spec.key] = String(Math.floor(val));
    }
  }

  var nowIso = new Date().toISOString();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet(CONFIG.SHEETS.SETTINGS);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var values = lastRow > 0 && lastCol > 0 ? sheet.getRange(1, 1, lastRow, lastCol).getValues() : [];
    var headers = values[0] || ['key', 'value', 'description', 'updated_at'];
    var col = {};
    for (var c = 0; c < headers.length; c++) {
      col[String(headers[c]).trim()] = c;
    }

    var rowByKey = {};
    for (var r = 1; r < values.length; r++) {
      rowByKey[String(values[r][col.key] || '').trim()] = r;
    }

    var toAppend = [];
    var updateKeys = Object.keys(updates);
    for (var k = 0; k < updateKeys.length; k++) {
      var key = updateKeys[k];
      if (rowByKey.hasOwnProperty(key)) {
        var rIdx = rowByKey[key];
        values[rIdx][col.value] = updates[key];
        if (col.updated_at !== undefined) values[rIdx][col.updated_at] = nowIso;
      } else {
        toAppend.push({
          key: key,
          value: updates[key],
          description: '',
          updated_at: nowIso
        });
      }
    }

    if (values.length > 1) {
      sheet.getRange(2, 1, values.length - 1, lastCol).setValues(values.slice(1));
    }
    if (toAppend.length > 0) {
      appendRows(CONFIG.SHEETS.SETTINGS, toAppend);
    }
  } finally {
    lock.releaseLock();
  }

  try {
    var cache = CacheService.getScriptCache();
    cache.remove('SCORING_WEIGHTS_CACHE');
    if (updates.hasOwnProperty('simulate_date')) {
      cache.put('SIMULATE_DATE_VAL', updates.simulate_date, CONFIG.CACHE_TTL_SECONDS || 300);
    }
  } catch (e) {}

  var recalc = recalculateAllOpenTickets();
  var outbreak = detectOutbreaks();

  return {
    updated: updates,
    today: formatYmd_(getToday()),
    is_simulated: Boolean(getSimulateDateString()),
    recalculated: recalc,
    outbreak: outbreak
  };
}
