/**
 * UrgencyEngine.gs
 * Computes calendar-aware urgency scores, urgency levels, short reason text,
 * deadline countdowns, and level-based expected response times.
 */

/**
 * Maps numeric urgency_score to urgency_level using CONFIG.URGENCY_LEVELS.
 * Critical 80+, High 50-79, Medium 20-49, Low <20.
 *
 * @param {number} score
 * @return {string}
 */
function getUrgencyLevelForScore_(score) {
  var levels = CONFIG.URGENCY_LEVELS;
  if (score >= levels.CRITICAL.min) return levels.CRITICAL.label;
  if (score >= levels.HIGH.min) return levels.HIGH.label;
  if (score >= levels.MEDIUM.min) return levels.MEDIUM.label;
  return levels.LOW.label;
}

/**
 * Returns effective "now" Date for waiting-time calculation, honoring simulate_date if set.
 *
 * @param {Date=} overrideNow
 * @return {Date}
 */
function getEffectiveNow_(overrideNow) {
  if (overrideNow instanceof Date && !isNaN(overrideNow.getTime())) {
    return overrideNow;
  }
  var simStr = getSimulateDateString();
  var realNow = new Date();
  if (simStr) {
    var simDate = parseCalendarDate_(simStr);
    if (simDate) {
      return new Date(
        simDate.getFullYear(),
        simDate.getMonth(),
        simDate.getDate(),
        realNow.getHours(),
        realNow.getMinutes(),
        realNow.getSeconds()
      );
    }
  }
  return realNow;
}

/**
 * Builds a concise human-readable countdown label for an upcoming calendar event.
 *
 * @param {Object|null} nextEvent
 * @return {string}
 */
function formatDeadlineCountdown_(nextEvent) {
  if (!nextEvent || nextEvent.days_until === undefined || nextEvent.days_until === null) {
    return '';
  }
  var d = Number(nextEvent.days_until);
  var title = nextEvent.title || nextEvent.name || 'Deadline';
  if (d === 0) return title + ' is today';
  if (d === 1) return title + ' in 1 day';
  return title + ' in ' + d + ' days';
}

/**
 * Loads urgency scoring weights from CacheService / Settings (falling back to CONFIG.SCORING_WEIGHTS).
 * Allows Admin to tune weights dynamically without editing code.
 *
 * @return {Object}
 */
function getScoringWeights_() {
  var defaults = CONFIG.SCORING_WEIGHTS;
  var weights = {
    DEADLINE_1_DAY: defaults.DEADLINE_1_DAY,
    DEADLINE_7_DAYS: defaults.DEADLINE_7_DAYS,
    DEADLINE_30_DAYS: defaults.DEADLINE_30_DAYS,
    BLOCKS_EXAM_OR_HALL_TICKET: defaults.BLOCKS_EXAM_OR_HALL_TICKET,
    WAITING_OVER_24H: defaults.WAITING_OVER_24H
  };

  try {
    var cached = CacheService.getScriptCache().get('SCORING_WEIGHTS_CACHE');
    if (cached) {
      return JSON.parse(cached);
    }
    var rows = readTable(CONFIG.SHEETS.SETTINGS);
    for (var i = 0; i < rows.length; i++) {
      var k = String(rows[i].key || '').trim();
      var v = Number(rows[i].value);
      if (isNaN(v)) continue;
      if (k === 'weight_deadline_1_day') weights.DEADLINE_1_DAY = v;
      else if (k === 'weight_deadline_7_days') weights.DEADLINE_7_DAYS = v;
      else if (k === 'weight_deadline_30_days') weights.DEADLINE_30_DAYS = v;
      else if (k === 'weight_blocks_exam') weights.BLOCKS_EXAM_OR_HALL_TICKET = v;
      else if (k === 'weight_waiting_24h') weights.WAITING_OVER_24H = v;
    }
    CacheService.getScriptCache().put(
      'SCORING_WEIGHTS_CACHE',
      JSON.stringify(weights),
      CONFIG.CACHE_TTL_SECONDS || 300
    );
  } catch (e) {
    // Use Config defaults if Settings is unavailable in isolated unit tests
  }
  return weights;
}

/**
 * Calculates urgency score, level, and reason for a ticket using:
 *   deadline closeness (1 day +50, 7 days +20, 30 days +5)
 * + impact (blocks exam/hall ticket +30)
 * + waiting time (open >24h +10)
 *
 * @param {Object} ticket { category, status, created_at, blocks_exam_or_hall_ticket? }
 * @param {Object=} options { nextEvent?: Object|null, nowDate?: Date, weights?: Object }
 * @return {Object} { urgency_score, urgency_level, urgency_reason, deadline_countdown, expected_response_time }
 */
function calculateUrgency(ticket, options) {
  var opts = options || {};
  var weights = opts.weights || getScoringWeights_();
  var score = 0;
  var reasons = [];

  var nextEvent =
    opts.nextEvent !== undefined ? opts.nextEvent : getNextEvent(ticket.category || 'other');

  if (nextEvent && nextEvent.days_until !== undefined && nextEvent.days_until !== null) {
    var days = Number(nextEvent.days_until);
    var deadlineTitle = nextEvent.title || nextEvent.name || 'Deadline';

    if (days <= 1) {
      score += weights.DEADLINE_1_DAY;
      reasons.push(days === 0 ? deadlineTitle + ' today' : deadlineTitle + ' in 1 day');
    } else if (days <= 7) {
      score += weights.DEADLINE_7_DAYS;
      reasons.push(deadlineTitle + ' in ' + days + ' days');
    } else if (days <= 30) {
      score += weights.DEADLINE_30_DAYS;
      reasons.push(deadlineTitle + ' in ' + days + ' days');
    }

    if (nextEvent.blocks_exam_or_hall_ticket || ticket.blocks_exam_or_hall_ticket) {
      score += weights.BLOCKS_EXAM_OR_HALL_TICKET;
      reasons.push('blocks exam/hall ticket');
    }
  } else if (ticket.blocks_exam_or_hall_ticket) {
    score += weights.BLOCKS_EXAM_OR_HALL_TICKET;
    reasons.push('blocks exam/hall ticket');
  }

  // Waiting over 24h bonus for non-resolved tickets
  var isResolved = String(ticket.status || '').trim() === 'Resolved';
  if (!isResolved && ticket.created_at) {
    var createdMs = new Date(ticket.created_at).getTime();
    var nowMs = getEffectiveNow_(opts.nowDate).getTime();
    if (!isNaN(createdMs) && nowMs - createdMs > 24 * 3600 * 1000) {
      score += weights.WAITING_OVER_24H;
      reasons.push('waiting over 24h');
    }
  }

  var level = getUrgencyLevelForScore_(score);
  var reasonText = reasons.length > 0 ? reasons.join(' · ') : 'No imminent calendar deadline';
  var expectedMap = CONFIG.EXPECTED_RESPONSE_BY_LEVEL || {};

  return {
    urgency_score: score,
    urgency_level: level,
    urgency_reason: reasonText,
    deadline_countdown: formatDeadlineCountdown_(nextEvent),
    expected_response_time: expectedMap[level] || 'Within 48 hours'
  };
}
