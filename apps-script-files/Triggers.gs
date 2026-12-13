/**
 * Triggers.gs
 * Daily time-driven urgency recalculation, plus installTriggers() and removeTriggers().
 */

var URGENCY_TRIGGER_FN_ = 'recalculateAllOpenTickets';
var OUTBREAK_TRIGGER_FN_ = 'detectOutbreaks';

/**
 * Recalculates urgency_score, urgency_level, and urgency_reason for all open tickets
 * (status !== 'Resolved') in a single batch read/write under LockService.
 * Called by the daily time-driven trigger and whenever simulate_date or CalendarEvents change.
 *
 * @return {Object} { total_open, updated_count }
 */
function recalculateAllOpenTickets() {
  ensureColumn_(CONFIG.SHEETS.TICKETS, 'urgency_reason');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet(CONFIG.SHEETS.TICKETS);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow <= 1 || lastCol === 0) {
      return { total_open: 0, updated_count: 0 };
    }

    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0];
    var col = {};
    for (var c = 0; c < headers.length; c++) {
      col[String(headers[c]).trim()] = c;
    }

    var totalOpen = 0;
    var updatedCount = 0;
    var changed = false;

    for (var r = 1; r < values.length; r++) {
      var row = values[r];
      if (!row[col.ticket_id]) {
        continue;
      }

      var status = String(row[col.status] || 'Received').trim();
      if (status === 'Resolved') {
        continue;
      }

      totalOpen++;
      var ticketObj = {
        ticket_id: row[col.ticket_id],
        category: row[col.category],
        department_id: row[col.department_id],
        status: status,
        created_at: row[col.created_at]
      };

      var computed = calculateUrgency(ticketObj);
      var computedWarning = buildWarning(ticketObj);
      var prevScore = Number(row[col.urgency_score]);
      var prevLevel = String(row[col.urgency_level] || '');
      var prevReason = String(row[col.urgency_reason] || '');
      var prevWarning = String(row[col.ripple_warning] || '');

      if (
        prevScore !== computed.urgency_score ||
        prevLevel !== computed.urgency_level ||
        prevReason !== computed.urgency_reason ||
        prevWarning !== computedWarning
      ) {
        values[r][col.urgency_score] = computed.urgency_score;
        values[r][col.urgency_level] = computed.urgency_level;
        values[r][col.urgency_reason] = computed.urgency_reason;
        values[r][col.ripple_warning] = computedWarning;
        updatedCount++;
        changed = true;
      }
    }

    if (changed) {
      sheet.getRange(2, 1, values.length - 1, lastCol).setValues(values.slice(1));
    }

    return { total_open: totalOpen, updated_count: updatedCount };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Installs time-driven triggers:
 * 1) Daily urgency & ripple recalculation (recalculateAllOpenTickets)
 * 2) Every-10-minutes outbreak detection (detectOutbreaks)
 * Idempotent: removes existing matching triggers first.
 *
 * @return {Object}
 */
function installTriggers() {
  removeTriggers();
  var urgencyTrigger = ScriptApp.newTrigger(URGENCY_TRIGGER_FN_)
    .timeBased()
    .everyDays(1)
    .atHour(1)
    .create();

  var outbreakTrigger = ScriptApp.newTrigger(OUTBREAK_TRIGGER_FN_)
    .timeBased()
    .everyMinutes(10)
    .create();

  return {
    installed: true,
    triggers: [
      { handler: URGENCY_TRIGGER_FN_, trigger_id: urgencyTrigger.getUniqueId() },
      { handler: OUTBREAK_TRIGGER_FN_, trigger_id: outbreakTrigger.getUniqueId() }
    ]
  };
}

/**
 * Removes all triggers targeting recalculateAllOpenTickets() and detectOutbreaks().
 *
 * @return {Object}
 */
function removeTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < triggers.length; i++) {
    var fn = triggers[i].getHandlerFunction();
    if (fn === URGENCY_TRIGGER_FN_ || fn === OUTBREAK_TRIGGER_FN_) {
      ScriptApp.deleteTrigger(triggers[i]);
      removed++;
    }
  }
  return { removed: removed, handlers: [URGENCY_TRIGGER_FN_, OUTBREAK_TRIGGER_FN_] };
}

/**
 * Action: getSystemSettings (Admin/Public status helper) & setSimulateDate (ADMIN)
 */
function handleGetSystemStatus_() {
  var simDate = getSimulateDateString();
  return {
    simulate_date: simDate,
    today: formatYmd_(getToday()),
    is_simulated: Boolean(simDate)
  };
}

/**
 * Action: setSimulateDate (ADMIN)
 * Updates Settings.simulate_date (YYYY-MM-DD or '' to clear), clears cache,
 * and recalculates all open tickets immediately.
 *
 * @param {string} token
 * @param {Object} data { simulate_date }
 * @return {Object}
 */
function handleSetSimulateDate_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var raw = data && data.simulate_date !== undefined ? String(data.simulate_date).trim() : '';

  if (raw !== '') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !parseCalendarDate_(raw)) {
      throw new Error('simulate_date must be YYYY-MM-DD or empty string to clear.');
    }
  }

  var nowIso = new Date().toISOString();
  var updated = updateRow(CONFIG.SHEETS.SETTINGS, 'key', 'simulate_date', {
    value: raw,
    updated_at: nowIso
  });
  if (!updated) {
    appendRow(CONFIG.SHEETS.SETTINGS, {
      key: 'simulate_date',
      value: raw,
      description: 'Optional YYYY-MM-DD override returned by getToday() for testing deadline urgency.',
      updated_at: nowIso
    });
  }

  try {
    CacheService.getScriptCache().put('SIMULATE_DATE_VAL', raw, CONFIG.CACHE_TTL_SECONDS || 300);
  } catch (e) {}

  var recalc = recalculateAllOpenTickets();
  return {
    simulate_date: raw,
    today: formatYmd_(getToday()),
    is_simulated: Boolean(raw),
    recalculated: recalc
  };
}
