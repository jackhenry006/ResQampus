/**
 * RippleEngine.gs
 * Generates category + calendar-driven ripple warnings ("may be at risk"),
 * supporting multiple rules per category sorted by soonest upcoming event.
 * Never claims or reads any student's personal fee or attendance record.
 */

var RIPPLE_CACHE_KEY_ = 'RIPPLE_RULES_CACHE_V1';

/**
 * Loads RippleRules from CacheService or Google Sheet.
 *
 * @return {Array<Object>}
 */
function getRippleRulesCached_() {
  var rows = null;
  try {
    var cached = CacheService.getScriptCache().get(RIPPLE_CACHE_KEY_);
    if (cached) {
      rows = JSON.parse(cached);
    }
  } catch (e) {
    rows = null;
  }

  if (!rows) {
    try {
      rows = readTable(CONFIG.SHEETS.RIPPLE_RULES);
      try {
        CacheService.getScriptCache().put(
          RIPPLE_CACHE_KEY_,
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
    if (!r.rule_id && !r.category) continue;
    var active =
      r.active === true ||
      String(r.active).toLowerCase() === 'true' ||
      String(r.active) === '1';

    normalized.push({
      rule_id: String(r.rule_id || ''),
      category: String(r.category || '').trim(),
      linked_event_category: String(r.linked_event_category || '').trim(),
      event_type: String(r.event_type || '').trim(),
      days_before_threshold: Number(r.days_before_threshold) || 0,
      warning_text: String(r.warning_text || '').trim(),
      active: active
    });
  }
  return normalized;
}

/**
 * Clears RippleRules cache.
 */
function invalidateRippleCache_() {
  try {
    CacheService.getScriptCache().remove(RIPPLE_CACHE_KEY_);
  } catch (e) {}
}

/**
 * Finds the soonest upcoming (or active) CalendarEvent matching a ripple rule.
 *
 * @param {Object} rule
 * @param {Array<Object>} events Normalized CalendarEvents list
 * @return {Object|null} Matching event with days_until, or null
 */
function findMatchingEventForRule_(rule, events) {
  var best = null;
  var threshold = Number(rule.days_before_threshold) || 0;

  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    var endDiff = daysUntil(ev.end_date || ev.start_date || ev.date);
    if (endDiff < 0) {
      continue;
    }

    var matches = false;
    if (rule.linked_event_category) {
      matches = ev.category === rule.linked_event_category;
    } else if (rule.event_type) {
      matches = ev.event_type === rule.event_type;
    } else {
      matches = ev.category === rule.category;
    }

    if (!matches) {
      continue;
    }

    var days = Math.max(0, daysUntil(ev.start_date || ev.date));
    if (threshold > 0 && days > threshold) {
      continue;
    }

    if (!best || days < best.days_until) {
      best = {
        event_id: ev.event_id,
        title: ev.title || ev.name,
        category: ev.category,
        event_type: ev.event_type,
        start_date: ev.start_date || ev.date,
        end_date: ev.end_date || ev.start_date || ev.date,
        days_until: days
      };
    }
  }

  return best;
}

/**
 * Formats a rule + matched calendar event into a clear "may be at risk" warning string.
 *
 * @param {Object} rule
 * @param {Object} event
 * @param {string} departmentName
 * @param {string} category
 * @return {string}
 */
function formatRuleWarningText_(rule, event, departmentName, category) {
  var dept = departmentName || 'the relevant office';
  var catLabel = String(category || 'issue').replace(/_/g, ' ');
  var template = String(rule.warning_text || '').trim();

  var hasDatePlaceholder = template.indexOf('{date}') !== -1;
  var rendered = template
    .replace(/\{date\}/g, event.start_date)
    .replace(/\{event\}/g, event.title)
    .replace(/\{days\}/g, String(event.days_until))
    .replace(/\{department\}/g, dept);

  if (!rendered) {
    rendered =
      'Your ' +
      catLabel +
      ' was sent to ' +
      dept +
      '. If it is not resolved before ' +
      event.start_date +
      ' (' +
      event.title +
      '), related eligibility or clearance may be at risk.';
  } else if (!hasDatePlaceholder && rendered.indexOf(event.start_date) === -1) {
    rendered =
      'Your ' +
      catLabel +
      ' was sent to ' +
      dept +
      '. Before ' +
      event.start_date +
      ' (' +
      event.title +
      '): ' +
      rendered;
  }

  // Enforce "may be at risk" phrasing invariant
  if (!/may be at risk/i.test(rendered)) {
    rendered = rendered.replace(/\.+$/, '') + ' — related deadlines or clearance may be at risk.';
  }

  return rendered;
}

/**
 * Builds ripple warning text for a ticket using ONLY ticket category + calendar events.
 * Supports multiple active rules per category, sorted most urgent (soonest event) first.
 * Returns "" if no active rule or no upcoming event matches.
 *
 * @param {Object} ticket { category, department_id?, department? }
 * @param {Object=} options { rules?: Array, events?: Array, departmentName?: string }
 * @return {string}
 */
function buildWarning(ticket, options) {
  if (!ticket || !ticket.category) {
    return '';
  }

  var opts = options || {};
  var rules = Array.isArray(opts.rules) ? opts.rules : getRippleRulesCached_();
  var events = Array.isArray(opts.events) ? opts.events : getCalendarEventsCached_();

  var deptName = opts.departmentName || ticket.department || '';
  if (!deptName && ticket.department_id) {
    try {
      var deptMap = getDepartmentLookupMap_();
      if (deptMap[String(ticket.department_id)]) {
        deptName = deptMap[String(ticket.department_id)].name;
      }
    } catch (e) {}
  }
  if (!deptName) {
    try {
      deptName = mapCategoryToDepartment(ticket.category).department;
    } catch (e2) {
      deptName = 'the assigned department';
    }
  }

  var matchedPairs = [];
  for (var i = 0; i < rules.length; i++) {
    var rule = rules[i];
    if (!rule.active) {
      continue;
    }
    if (rule.category !== ticket.category && rule.category !== 'all') {
      continue;
    }

    var matchedEvent = findMatchingEventForRule_(rule, events);
    if (matchedEvent) {
      matchedPairs.push({ rule: rule, event: matchedEvent });
    }
  }

  if (matchedPairs.length === 0) {
    return '';
  }

  // Most urgent (soonest event) first
  matchedPairs.sort(function (a, b) {
    return a.event.days_until - b.event.days_until;
  });

  var messages = [];
  var seen = {};
  for (var j = 0; j < matchedPairs.length; j++) {
    var msg = formatRuleWarningText_(
      matchedPairs[j].rule,
      matchedPairs[j].event,
      deptName,
      ticket.category
    );
    if (msg && !seen[msg]) {
      seen[msg] = true;
      messages.push(msg);
    }
  }

  return messages.join('\n');
}

/**
 * Generates next RIP-XXX rule ID.
 * @return {string}
 */
function generateRuleId_() {
  var rows = readTable(CONFIG.SHEETS.RIPPLE_RULES);
  var maxNum = 0;
  for (var i = 0; i < rows.length; i++) {
    var m = String(rows[i].rule_id || '').match(/^RIP-(\d+)$/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  var next = String(maxNum + 1);
  while (next.length < 3) next = '0' + next;
  return 'RIP-' + next;
}

/**
 * Validates RippleRule payload for create/update.
 *
 * @param {Object} data
 * @return {Object}
 */
function validateRippleRulePayload_(data) {
  var category = requireOneOf_(
    requireString_(data, 'category', { minLength: 2, maxLength: 40 }),
    CONFIG.CATEGORIES,
    'category'
  );
  var linkedCat = requireOneOf_(
    requireString_(data, 'linked_event_category', { minLength: 2, maxLength: 40 }),
    CONFIG.CATEGORIES,
    'linked_event_category'
  );
  var threshold = Number(data.days_before_threshold);
  if (isNaN(threshold) || threshold < 0 || threshold > 365) {
    throw new Error('days_before_threshold must be a number between 0 and 365.');
  }
  var warningText = requireString_(data, 'warning_text', { minLength: 10, maxLength: 600 });
  var active =
    data.active === undefined
      ? true
      : data.active === true || String(data.active).toLowerCase() === 'true';

  return {
    category: category,
    linked_event_category: linkedCat,
    event_type: data.event_type ? String(data.event_type).trim().slice(0, 60) : '',
    days_before_threshold: Math.floor(threshold),
    warning_text: warningText,
    active: active
  };
}

/* ---------------- RippleRules Admin API Handlers ---------------- */

function handleListRippleRules_(token) {
  requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  ensureColumn_(CONFIG.SHEETS.RIPPLE_RULES, 'linked_event_category');
  return { rules: getRippleRulesCached_() };
}

function handleCreateRippleRule_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  ensureColumn_(CONFIG.SHEETS.RIPPLE_RULES, 'linked_event_category');
  var validated = validateRippleRulePayload_(data);
  var rule = {
    rule_id: generateRuleId_(),
    category: validated.category,
    linked_event_category: validated.linked_event_category,
    event_type: validated.event_type,
    days_before_threshold: validated.days_before_threshold,
    warning_text: validated.warning_text,
    active: validated.active
  };
  appendRow(CONFIG.SHEETS.RIPPLE_RULES, rule);
  invalidateRippleCache_();
  var recalc = recalculateAllOpenTickets();
  return { rule: rule, recalculated: recalc };
}

function handleUpdateRippleRule_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  ensureColumn_(CONFIG.SHEETS.RIPPLE_RULES, 'linked_event_category');
  var ruleId = requireString_(data, 'rule_id', { minLength: 2, maxLength: 40 });
  var validated = validateRippleRulePayload_(data);

  var updated = updateRow(CONFIG.SHEETS.RIPPLE_RULES, 'rule_id', ruleId, validated);
  if (!updated) {
    throw new Error('Ripple rule not found: ' + ruleId);
  }
  invalidateRippleCache_();
  var recalc = recalculateAllOpenTickets();
  return { rule_id: ruleId, updated: true, recalculated: recalc };
}

function handleToggleRippleRule_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var ruleId = requireString_(data, 'rule_id', { minLength: 2, maxLength: 40 });
  var active = data.active === true || String(data.active).toLowerCase() === 'true';

  var updated = updateRow(CONFIG.SHEETS.RIPPLE_RULES, 'rule_id', ruleId, { active: active });
  if (!updated) {
    throw new Error('Ripple rule not found: ' + ruleId);
  }
  invalidateRippleCache_();
  var recalc = recalculateAllOpenTickets();
  return { rule_id: ruleId, active: active, recalculated: recalc };
}

function handlePreviewRippleWarning_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var validated = validateRippleRulePayload_(data);
  var tempRule = {
    rule_id: 'PREVIEW',
    category: validated.category,
    linked_event_category: validated.linked_event_category,
    event_type: validated.event_type,
    days_before_threshold: validated.days_before_threshold,
    warning_text: validated.warning_text,
    active: true
  };
  var preview = buildWarning(
    { category: validated.category },
    { rules: [tempRule] }
  );
  return {
    preview: preview,
    has_upcoming_event: Boolean(preview)
  };
}
