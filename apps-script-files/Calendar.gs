/**
 * Calendar.gs
 * CRUD and CSV import for CalendarEvents, CacheService caching,
 * daysUntil(date) based on getToday(), and getNextEvent(category).
 */

var CALENDAR_CACHE_KEY_ = 'CALENDAR_EVENTS_CACHE_V1';

/**
 * Parses a Date object or YYYY-MM-DD / ISO string into a local calendar midnight Date.
 *
 * @param {Date|string} value
 * @return {Date|null}
 */
function parseCalendarDate_(value) {
  if (!value) return null;
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  var str = String(value).trim();
  if (!str) return null;

  var ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
  }
  var parsed = new Date(str);
  if (isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

/**
 * Formats a Date as YYYY-MM-DD in local calendar components.
 *
 * @param {Date} date
 * @return {string}
 */
function formatYmd_(date) {
  var d = parseCalendarDate_(date);
  if (!d) return '';
  var yyyy = d.getFullYear();
  var mm = String(d.getMonth() + 1);
  if (mm.length < 2) mm = '0' + mm;
  var dd = String(d.getDate());
  if (dd.length < 2) dd = '0' + dd;
  return yyyy + '-' + mm + '-' + dd;
}

/**
 * Returns integer days from getToday() until the target date.
 * Positive = future, 0 = today, negative = past.
 *
 * @param {Date|string} date
 * @return {number}
 */
function daysUntil(date) {
  var target = parseCalendarDate_(date);
  if (!target) {
    throw new Error('Invalid date provided to daysUntil().');
  }
  var today = parseCalendarDate_(getToday());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

/**
 * Loads CalendarEvents from CacheService or Google Sheet.
 *
 * @return {Array<Object>} Normalized event objects
 */
function getCalendarEventsCached_() {
  var rows = null;
  try {
    var cache = CacheService.getScriptCache();
    var cached = cache.get(CALENDAR_CACHE_KEY_);
    if (cached) {
      rows = JSON.parse(cached);
    }
  } catch (e) {
    rows = null;
  }

  if (!rows) {
    try {
      rows = readTable(CONFIG.SHEETS.CALENDAR_EVENTS);
      try {
        CacheService.getScriptCache().put(
          CALENDAR_CACHE_KEY_,
          JSON.stringify(rows),
          CONFIG.CACHE_TTL_SECONDS || 300
        );
      } catch (e2) {}
    } catch (err) {
      rows = [];
    }
  }

  var normalized = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var startStr = formatYmd_(r.start_date || r.date);
    var endStr = formatYmd_(r.end_date || r.start_date || r.date);
    if (!startStr) continue;

    var blocks =
      r.blocks_exam_or_hall_ticket === true ||
      String(r.blocks_exam_or_hall_ticket).toLowerCase() === 'true' ||
      String(r.blocks_exam_or_hall_ticket).toLowerCase() === 'yes' ||
      String(r.blocks_exam_or_hall_ticket) === '1';

    normalized.push({
      event_id: String(r.event_id || ''),
      title: String(r.title || r.name || ''),
      name: String(r.title || r.name || ''),
      event_type: String(r.event_type || 'deadline'),
      category: String(r.category || 'other'),
      date: startStr,
      start_date: startStr,
      end_date: endStr || startStr,
      blocks_exam_or_hall_ticket: blocks,
      description: String(r.description || '')
    });
  }
  return normalized;
}

/**
 * Clears CalendarEvents cache.
 */
function invalidateCalendarCache_() {
  try {
    CacheService.getScriptCache().remove(CALENDAR_CACHE_KEY_);
  } catch (e) {}
}

/**
 * Finds the soonest upcoming (or currently active) calendar event relevant
 * to the given ticket category using CONFIG.CATEGORY_TO_EVENT_CATEGORIES.
 *
 * @param {string} category Ticket category
 * @param {Array<Object>=} overrideEvents Optional events list for unit testing
 * @return {Object|null} Soonest matching event with days_until, or null
 */
function getNextEvent(category, overrideEvents) {
  var events = Array.isArray(overrideEvents) ? overrideEvents : getCalendarEventsCached_();
  var mapping = CONFIG.CATEGORY_TO_EVENT_CATEGORIES || {};
  var relatedCategories = mapping[category] || [category || 'other', 'other'];

  var best = null;
  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    var catIdx = relatedCategories.indexOf(ev.category);
    if (catIdx === -1) {
      continue;
    }

    var startDiff = daysUntil(ev.start_date || ev.date);
    var endDiff = daysUntil(ev.end_date || ev.start_date || ev.date);

    // Skip events that already ended before today
    if (endDiff < 0) {
      continue;
    }

    // Active multi-day event counts as 0 days until deadline
    var effectiveDays = Math.max(0, startDiff);

    if (
      !best ||
      effectiveDays < best.days_until ||
      (effectiveDays === best.days_until && catIdx < best._catIdx) ||
      (effectiveDays === best.days_until &&
        catIdx === best._catIdx &&
        ev.blocks_exam_or_hall_ticket &&
        !best.blocks_exam_or_hall_ticket)
    ) {
      best = {
        event_id: ev.event_id,
        title: ev.title || ev.name,
        name: ev.title || ev.name,
        event_type: ev.event_type,
        category: ev.category,
        date: ev.date || ev.start_date,
        start_date: ev.start_date || ev.date,
        end_date: ev.end_date || ev.start_date || ev.date,
        blocks_exam_or_hall_ticket: Boolean(ev.blocks_exam_or_hall_ticket),
        description: ev.description || '',
        days_until: effectiveDays,
        _catIdx: catIdx
      };
    }
  }

  if (best) {
    delete best._catIdx;
  }
  return best;
}

/**
 * Generates next CAL-XXX event ID safely.
 *
 * @return {string}
 */
function generateEventId_() {
  var existing = readTable(CONFIG.SHEETS.CALENDAR_EVENTS);
  var maxNum = 0;
  for (var i = 0; i < existing.length; i++) {
    var m = String(existing[i].event_id || '').match(/^CAL-(\d+)$/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  var next = String(maxNum + 1);
  while (next.length < 3) next = '0' + next;
  return 'CAL-' + next;
}

/**
 * Normalizes and validates incoming event fields for create/update.
 *
 * @param {Object} data
 * @return {Object}
 */
function validateCalendarEventPayload_(data) {
  var title = requireString_(
    { title: data.title !== undefined ? data.title : data.name },
    'title',
    { minLength: 2, maxLength: 160 }
  );
  var rawStart = data.start_date !== undefined ? data.start_date : data.date;
  var startStr = formatYmd_(requireString_({ date: rawStart }, 'date', { minLength: 8, maxLength: 30 }));
  if (!startStr) {
    throw new Error('Invalid start date. Use YYYY-MM-DD.');
  }

  var rawEnd = data.end_date !== undefined && String(data.end_date).trim() ? data.end_date : startStr;
  var endStr = formatYmd_(rawEnd);
  if (!endStr) {
    throw new Error('Invalid end_date. Use YYYY-MM-DD.');
  }

  var category = requireOneOf_(
    requireString_(data, 'category', { minLength: 2, maxLength: 40 }),
    CONFIG.CATEGORIES,
    'category'
  );

  var blocks =
    data.blocks_exam_or_hall_ticket === true ||
    String(data.blocks_exam_or_hall_ticket).toLowerCase() === 'true' ||
    String(data.blocks_exam_or_hall_ticket) === '1';

  return {
    title: title,
    event_type: data.event_type ? String(data.event_type).trim().slice(0, 60) : 'deadline',
    category: category,
    start_date: startStr,
    end_date: endStr,
    blocks_exam_or_hall_ticket: blocks,
    description: data.description ? String(data.description).trim().slice(0, 500) : ''
  };
}

/* ---------------- Calendar API Handlers ---------------- */

/**
 * Action: listCalendarEvents (Staff/Admin or Student read)
 */
function handleListCalendarEvents_(token) {
  resolveViewerSession_(token);
  var events = getCalendarEventsCached_().map(function (ev) {
    return {
      event_id: ev.event_id,
      title: ev.title,
      name: ev.name,
      event_type: ev.event_type,
      category: ev.category,
      date: ev.date,
      start_date: ev.start_date,
      end_date: ev.end_date,
      blocks_exam_or_hall_ticket: ev.blocks_exam_or_hall_ticket,
      description: ev.description,
      days_until: daysUntil(ev.start_date)
    };
  });

  events.sort(function (a, b) {
    return a.start_date.localeCompare(b.start_date);
  });

  return {
    today: formatYmd_(getToday()),
    simulate_date: getSimulateDateString(),
    events: events
  };
}

/**
 * Action: createCalendarEvent (ADMIN)
 */
function handleCreateCalendarEvent_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var validated = validateCalendarEventPayload_(data);
  var eventId = generateEventId_();

  var record = {
    event_id: eventId,
    title: validated.title,
    event_type: validated.event_type,
    category: validated.category,
    start_date: validated.start_date,
    end_date: validated.end_date,
    blocks_exam_or_hall_ticket: validated.blocks_exam_or_hall_ticket,
    description: validated.description
  };

  appendRow(CONFIG.SHEETS.CALENDAR_EVENTS, record);
  invalidateCalendarCache_();
  var recalc = recalculateAllOpenTickets();

  return { event: record, recalculated: recalc };
}

/**
 * Action: updateCalendarEvent (ADMIN)
 */
function handleUpdateCalendarEvent_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var eventId = requireString_(data, 'event_id', { minLength: 2, maxLength: 40 });
  var validated = validateCalendarEventPayload_(data);

  var updated = updateRow(CONFIG.SHEETS.CALENDAR_EVENTS, 'event_id', eventId, validated);
  if (!updated) {
    throw new Error('Calendar event not found: ' + eventId);
  }
  invalidateCalendarCache_();
  var recalc = recalculateAllOpenTickets();

  return { event_id: eventId, updated: true, recalculated: recalc };
}

/**
 * Action: deleteCalendarEvent (ADMIN)
 */
function handleDeleteCalendarEvent_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var eventId = requireString_(data, 'event_id', { minLength: 2, maxLength: 40 });

  var deleted = deleteRowById(CONFIG.SHEETS.CALENDAR_EVENTS, 'event_id', eventId);
  if (!deleted) {
    throw new Error('Calendar event not found: ' + eventId);
  }
  invalidateCalendarCache_();
  var recalc = recalculateAllOpenTickets();

  return { event_id: eventId, deleted: true, recalculated: recalc };
}

/**
 * Action: importCalendarCsv (ADMIN)
 * Parses pasted CSV lines: title,date,category,blocks_exam_or_hall_ticket[,description]
 * Optional header row is detected and skipped automatically.
 */
function handleImportCalendarCsv_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var csvText = requireString_(data, 'csv', { minLength: 5, maxLength: 50000 });
  var lines = csvText.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  if (lines.length === 0) {
    throw new Error('CSV input contains no rows.');
  }

  var existing = readTable(CONFIG.SHEETS.CALENDAR_EVENTS);
  var maxNum = 0;
  for (var e = 0; e < existing.length; e++) {
    var m = String(existing[e].event_id || '').match(/^CAL-(\d+)$/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }

  var rowsToInsert = [];
  for (var i = 0; i < lines.length; i++) {
    var cols = lines[i].split(',').map(function (c) { return c.trim().replace(/^"|"$/g, ''); });
    if (i === 0 && /^(name|title)$/i.test(cols[0])) {
      continue; // Skip header row
    }
    if (cols.length < 3) {
      throw new Error('CSV line ' + (i + 1) + ' must have at least 3 columns: title,date,category');
    }
    var validated = validateCalendarEventPayload_({
      title: cols[0],
      date: cols[1],
      category: cols[2],
      blocks_exam_or_hall_ticket: cols[3] || false,
      description: cols[4] || ''
    });

    maxNum++;
    var idNum = String(maxNum);
    while (idNum.length < 3) idNum = '0' + idNum;

    rowsToInsert.push({
      event_id: 'CAL-' + idNum,
      title: validated.title,
      event_type: validated.event_type,
      category: validated.category,
      start_date: validated.start_date,
      end_date: validated.end_date,
      blocks_exam_or_hall_ticket: validated.blocks_exam_or_hall_ticket,
      description: validated.description
    });
  }

  var imported = appendRows(CONFIG.SHEETS.CALENDAR_EVENTS, rowsToInsert);
  invalidateCalendarCache_();
  var recalc = recalculateAllOpenTickets();

  return { imported: imported, recalculated: recalc };
}
