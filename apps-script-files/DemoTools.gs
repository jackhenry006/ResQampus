/**
 * DemoTools.gs
 * Demo helpers to simulate an outbreak spike (fireFakeTickets) and cleanly
 * clear synthetic demo records (resetDemoData).
 */

/**
 * Generates N sequential ticket IDs in a single LockService transaction.
 *
 * @param {number} count
 * @return {Array<string>}
 */
function allocateTicketIdsBatch_(count) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var currentStr = props.getProperty('TICKET_COUNTER');
    var currentNum = currentStr ? parseInt(currentStr, 10) : 0;
    if (isNaN(currentNum) || currentNum < 0) currentNum = 0;

    if (!currentStr) {
      var existing = [];
      try {
        existing = readTable(CONFIG.SHEETS.TICKETS);
      } catch (e) {}
      for (var i = 0; i < existing.length; i++) {
        var m = String(existing[i].ticket_id || '').match(/^TKT-(\d+)$/);
        if (m) {
          var num = parseInt(m[1], 10);
          if (num > currentNum) currentNum = num;
        }
      }
    }

    var ids = [];
    for (var k = 1; k <= count; k++) {
      var padded = String(currentNum + k);
      while (padded.length < 6) padded = '0' + padded;
      ids.push('TKT-' + padded);
    }
    props.setProperty('TICKET_COUNTER', String(currentNum + count));
    return ids;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Creates n similar fake tickets with random fake roll/registration numbers
 * in batch writes and triggers detectOutbreaks().
 *
 * @param {number=} n Number of fake tickets (default 35)
 * @param {string=} text Problem text (default portal/payment gateway outage)
 * @return {Object}
 */
function fireFakeTickets(n, text) {
  var count = Number(n) || 35;
  if (count < 1 || count > 100) {
    throw new Error('Fake ticket count must be between 1 and 100.');
  }
  var sampleText = String(
    text || 'Student portal login keeps showing payment gateway error 500 timeout when paying fee'
  ).trim();

  ensureColumn_(CONFIG.SHEETS.TICKETS, 'urgency_reason');

  var classified = classify(sampleText, { useAi: false });
  var fp = createFingerprint(classified.english_text);
  var nowMs = getEffectiveNow_().getTime();
  var baseIso = new Date(nowMs).toISOString();

  var urgency = calculateUrgency({
    category: classified.category,
    status: 'Received',
    created_at: baseIso
  });
  var rippleWarning = buildWarning({
    category: classified.category,
    department_id: classified.department_id,
    department: classified.department
  });

  var ticketIds = allocateTicketIdsBatch_(count);
  var ticketRows = [];
  var messageRows = [];

  for (var i = 0; i < count; i++) {
    var randSuffix = Math.floor(1000 + Math.random() * 9000);
    var rollNo = 'DEMO-24CS' + randSuffix;
    var regNo = 'REG-DEMO-' + (10000 + i);
    var createdIso = new Date(nowMs - i * 15000).toISOString();
    var tId = ticketIds[i];

    ticketRows.push({
      ticket_id: tId,
      roll_no: rollNo,
      registration_no: regNo,
      text: sampleText,
      original_language: classified.language,
      english_text: classified.english_text,
      category: classified.category,
      department_id: classified.department_id,
      urgency_score: urgency.urgency_score,
      urgency_level: urgency.urgency_level,
      urgency_reason: urgency.urgency_reason,
      status: 'Received',
      incident_id: '',
      ripple_warning: rippleWarning,
      fingerprint: fp,
      summary: classified.summary,
      created_at: createdIso,
      updated_at: createdIso
    });

    messageRows.push({
      message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
      ticket_id: tId,
      sender_role: 'STUDENT',
      sender_id: rollNo,
      body: sampleText,
      created_at: createdIso
    });
  }

  appendRows(CONFIG.SHEETS.TICKETS, ticketRows);
  appendRows(CONFIG.SHEETS.MESSAGES, messageRows);

  var outbreakSummary = detectOutbreaks();
  return {
    created_tickets: count,
    category: classified.category,
    fingerprint: fp,
    outbreak: outbreakSummary
  };
}

/**
 * Removes rows from a sheet matching predicate(rowObj), rewriting remaining rows in one batch.
 *
 * @param {string} sheetName
 * @param {Function} shouldRemoveFn
 * @return {number} Count of removed rows
 */
function deleteMatchingRowsBatch_(sheetName, shouldRemoveFn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet(sheetName);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow <= 1 || lastCol === 0) {
      return 0;
    }

    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0];
    var kept = [headers];
    var removed = 0;

    for (var r = 1; r < values.length; r++) {
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        obj[String(headers[c]).trim()] = values[r][c];
      }
      if (shouldRemoveFn(obj)) {
        removed++;
      } else {
        kept.push(values[r]);
      }
    }

    if (removed > 0) {
      sheet.clearContents();
      sheet.getRange(1, 1, kept.length, lastCol).setValues(kept);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, lastCol).setFontWeight('bold');
    }
    return removed;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Clears all synthetic demo tickets (roll_no starting with DEMO-),
 * their messages, notifications, and empty/demo-only incidents.
 *
 * @return {Object}
 */
function resetDemoData() {
  var demoTicketIds = {};
  var demoIncidentIds = {};
  var realIncidentIds = {};

  var allTickets = readTable(CONFIG.SHEETS.TICKETS);
  for (var i = 0; i < allTickets.length; i++) {
    var t = allTickets[i];
    var isDemo = String(t.roll_no || '').indexOf('DEMO-') === 0;
    var incId = String(t.incident_id || '').trim();
    if (isDemo) {
      demoTicketIds[String(t.ticket_id)] = true;
      if (incId) demoIncidentIds[incId] = true;
    } else if (incId) {
      realIncidentIds[incId] = true;
    }
  }

  var removedTickets = deleteMatchingRowsBatch_(CONFIG.SHEETS.TICKETS, function (row) {
    return String(row.roll_no || '').indexOf('DEMO-') === 0;
  });

  var removedMessages = deleteMatchingRowsBatch_(CONFIG.SHEETS.MESSAGES, function (row) {
    return Boolean(demoTicketIds[String(row.ticket_id || '')]);
  });

  var removedIncidents = deleteMatchingRowsBatch_(CONFIG.SHEETS.INCIDENTS, function (row) {
    var id = String(row.incident_id || '').trim();
    return Boolean(demoIncidentIds[id] && !realIncidentIds[id]);
  });

  var removedNotifs = deleteMatchingRowsBatch_(CONFIG.SHEETS.NOTIFICATIONS, function (row) {
    var targetId = String(row.ticket_id || '');
    return Boolean(
      demoTicketIds[targetId] || (demoIncidentIds[targetId] && !realIncidentIds[targetId])
    );
  });

  return {
    removed_tickets: removedTickets,
    removed_messages: removedMessages,
    removed_incidents: removedIncidents,
    removed_notifications: removedNotifs
  };
}

/* ---------------- Admin API Handlers ---------------- */

function handleRunOutbreakDemo_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var count = data && data.count !== undefined ? Number(data.count) : 35;
  var text = data && data.text ? String(data.text).trim() : '';
  return fireFakeTickets(count, text);
}

function handleResetOutbreakDemo_(token) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  return resetDemoData();
}
