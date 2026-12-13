/**
 * Faq.gs
 * Self-service FAQ search (cached with CacheService), ticket deflection feedback
 * tracking (FaqStats), live CalendarEvents quick-info buttons, and Admin FAQ CRUD.
 */

var FAQ_CACHE_KEY_ = 'FAQS_CACHE_V1';

var FAQ_STOP_WORDS_ = {
  a: 1, an: 1, the: 1, is: 1, am: 1, are: 1, was: 1, were: 1, to: 1, of: 1,
  in: 1, on: 1, at: 1, for: 1, by: 1, with: 1, from: 1, and: 1, or: 1, my: 1,
  our: 1, your: 1, i: 1, me: 1, we: 1, how: 1, what: 1, when: 1, where: 1,
  can: 1, do: 1, does: 1, get: 1, got: 1, not: 1, still: 1, please: 1, help: 1
};

/**
 * Ensures FaqStats sheet exists (safe on spreadsheets set up before Task 9).
 */
function ensureFaqStatsSheet_() {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.FAQ_STATS);
  if (!sheet) {
    ensureSheetWithHeaders_(ss, CONFIG.SHEETS.FAQ_STATS, [
      'stat_id',
      'faq_id',
      'query',
      'helped',
      'category',
      'language',
      'created_at'
    ]);
  }
}

/**
 * Loads FAQs from CacheService or Google Sheet.
 *
 * @return {Array<Object>}
 */
function getFaqsCached_() {
  var rows = null;
  try {
    var cached = CacheService.getScriptCache().get(FAQ_CACHE_KEY_);
    if (cached) {
      rows = JSON.parse(cached);
    }
  } catch (e) {
    rows = null;
  }

  if (!rows) {
    try {
      rows = readTable(CONFIG.SHEETS.FAQS);
      try {
        CacheService.getScriptCache().put(
          FAQ_CACHE_KEY_,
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
    if (!r.faq_id && !r.question) continue;
    var active =
      r.active === undefined ||
      r.active === '' ||
      r.active === true ||
      String(r.active).toLowerCase() === 'true' ||
      String(r.active) === '1';

    normalized.push({
      faq_id: String(r.faq_id || ''),
      category: String(r.category || 'other').trim(),
      language: String(r.language || 'en').trim().toLowerCase() || 'en',
      question: String(r.question || '').trim(),
      answer: String(r.answer || '').trim(),
      keywords: String(r.keywords || '').trim(),
      active: active
    });
  }
  return normalized;
}

/**
 * Clears FAQ cache.
 */
function invalidateFaqCache_() {
  try {
    CacheService.getScriptCache().remove(FAQ_CACHE_KEY_);
  } catch (e) {}
}

/**
 * Tokenizes a query or FAQ field for keyword scoring.
 *
 * @param {string} text
 * @return {Array<string>}
 */
function tokenizeFaqText_(text) {
  var parts = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/);

  var seen = {};
  var tokens = [];
  for (var i = 0; i < parts.length; i++) {
    var w = parts[i].trim();
    if (w.length < 2 || FAQ_STOP_WORDS_[w]) continue;
    var stem = typeof lightStem_ === 'function' ? lightStem_(w) : w;
    if (!seen[stem]) {
      seen[stem] = true;
      tokens.push(stem);
    }
  }
  return tokens;
}

/**
 * Searches FAQs using keyword scoring over question, answer, keywords, and category,
 * returning the top 3 active matches.
 *
 * @param {string} query
 * @param {string=} language Optional preferred language code (e.g. 'en', 'hi')
 * @param {Array<Object>=} overrideFaqs Optional list for unit testing
 * @return {Array<Object>} Top 3 matching FAQs
 */
function searchFaq(query, language, overrideFaqs) {
  var rawQuery = String(query || '').trim();
  if (!rawQuery) {
    return [];
  }

  var prefLang = String(language || 'en').trim().toLowerCase() || 'en';
  var searchText = rawQuery;
  try {
    if (typeof translateToEnglishFallback_ === 'function') {
      var translated = translateToEnglishFallback_(rawQuery);
      if (translated && translated.english_text && translated.english_text !== rawQuery) {
        searchText = rawQuery + ' ' + translated.english_text;
      }
    }
  } catch (e) {}

  var queryTokens = tokenizeFaqText_(searchText);
  if (queryTokens.length === 0) {
    return [];
  }

  var faqs = Array.isArray(overrideFaqs) ? overrideFaqs : getFaqsCached_();
  var scored = [];

  for (var i = 0; i < faqs.length; i++) {
    var faq = faqs[i];
    if (!faq.active) continue;

    var qTokens = tokenizeFaqText_(faq.question);
    var kwTokens = tokenizeFaqText_(faq.keywords);
    var aTokens = tokenizeFaqText_(faq.answer);
    var catTokens = tokenizeFaqText_(String(faq.category || '').replace(/_/g, ' '));

    var qSet = {};
    var kwSet = {};
    var aSet = {};
    var catSet = {};
    var x;
    for (x = 0; x < qTokens.length; x++) qSet[qTokens[x]] = true;
    for (x = 0; x < kwTokens.length; x++) kwSet[kwTokens[x]] = true;
    for (x = 0; x < aTokens.length; x++) aSet[aTokens[x]] = true;
    for (x = 0; x < catTokens.length; x++) catSet[catTokens[x]] = true;

    var score = 0;
    var matchCount = 0;
    for (var t = 0; t < queryTokens.length; t++) {
      var tok = queryTokens[t];
      var matchedThisToken = false;
      if (qSet[tok]) {
        score += 3;
        matchedThisToken = true;
      }
      if (kwSet[tok]) {
        score += 3;
        matchedThisToken = true;
      }
      if (catSet[tok]) {
        score += 2;
        matchedThisToken = true;
      }
      if (aSet[tok]) {
        score += 1;
        matchedThisToken = true;
      }
      if (matchedThisToken) {
        matchCount++;
      }
    }

    if (score <= 0 || matchCount === 0) {
      continue;
    }

    // Substring phrase boost for exact keyword phrases
    var lowerRaw = searchText.toLowerCase();
    var kwPhrases = String(faq.keywords || '').split(',').map(function (s) { return s.trim().toLowerCase(); });
    for (var p = 0; p < kwPhrases.length; p++) {
      if (kwPhrases[p].length >= 4 && lowerRaw.indexOf(kwPhrases[p]) !== -1) {
        score += 2;
      }
    }

    // Small language preference tie-breaker
    if (faq.language === prefLang) {
      score += 1;
    }

    scored.push({
      faq_id: faq.faq_id,
      category: faq.category,
      language: faq.language,
      question: faq.question,
      answer: faq.answer,
      keywords: faq.keywords,
      score: score
    });
  }

  scored.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.faq_id).localeCompare(String(b.faq_id));
  });

  return scored.slice(0, 3);
}

/**
 * Action: searchFaq (Student / Public)
 */
function handleSearchFaq_(data) {
  var query = requireString_(data, 'query', { minLength: 2, maxLength: 1000 });
  var language = data.language ? String(data.language).trim().toLowerCase() : 'en';
  return {
    query: query,
    language: language,
    matches: searchFaq(query, language)
  };
}

/**
 * Action: recordFaqFeedback (Student / Public)
 * Tracks FAQ deflection / helpfulness in FaqStats sheet for analytics.
 */
function handleRecordFaqFeedback_(data) {
  ensureFaqStatsSheet_();
  var query = data.query ? String(data.query).trim().slice(0, 500) : '';
  var faqId = data.faq_id ? String(data.faq_id).trim().slice(0, 40) : '';
  var category = data.category ? String(data.category).trim().slice(0, 40) : '';
  var language = data.language ? String(data.language).trim().slice(0, 20) : 'en';
  var helped = data.helped === true || String(data.helped).toLowerCase() === 'true';

  var statRow = {
    stat_id: 'FST-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    faq_id: faqId,
    query: query,
    helped: helped,
    category: category,
    language: language,
    created_at: new Date().toISOString()
  };

  appendRow(CONFIG.SHEETS.FAQ_STATS, statRow);
  return { recorded: true, stat: statRow };
}

/**
 * Action: getStudentQuickInfo (Student / Public)
 * Powers instant Quick Buttons ("Download bonafide", "Exam dates", "Fee deadline")
 * by pulling live upcoming dates from CalendarEvents and matching FAQs.
 */
function handleGetStudentQuickInfo_() {
  var events = getCalendarEventsCached_();
  var upcomingEvents = [];
  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    var endDiff = daysUntil(ev.end_date || ev.start_date);
    if (endDiff >= 0) {
      upcomingEvents.push({
        event_id: ev.event_id,
        title: ev.title,
        category: ev.category,
        event_type: ev.event_type,
        start_date: ev.start_date,
        end_date: ev.end_date,
        days_until: Math.max(0, daysUntil(ev.start_date)),
        blocks_exam_or_hall_ticket: ev.blocks_exam_or_hall_ticket,
        description: ev.description
      });
    }
  }
  upcomingEvents.sort(function (a, b) {
    return a.days_until - b.days_until;
  });

  var nextFeeEvent = getNextEvent('fee_issue');
  var examEvents = upcomingEvents.filter(function (e) {
    return e.category === 'exam_issue';
  });
  var docEvents = upcomingEvents.filter(function (e) {
    return e.category === 'document_issue';
  });

  var bonafideFaqs = searchFaq('bonafide certificate download', 'en');

  return {
    today: formatYmd_(getToday()),
    quick_cards: {
      bonafide: {
        title: 'Download Bonafide Certificate',
        instructions:
          (bonafideFaqs[0] && bonafideFaqs[0].answer) ||
          'Standard Bonafide Certificates are issued by the Academic Office within 2 to 3 working days after request submission.',
        upcoming_events: docEvents.slice(0, 2)
      },
      exam_dates: {
        title: 'Upcoming Exam & Hall Ticket Dates',
        events: examEvents
      },
      fee_deadline: {
        title: 'Next Fee Deadline',
        event: nextFeeEvent
      }
    }
  };
}

/* ---------------- Admin FAQ CRUD ---------------- */

function generateFaqId_() {
  var rows = readTable(CONFIG.SHEETS.FAQS);
  var maxNum = 0;
  for (var i = 0; i < rows.length; i++) {
    var m = String(rows[i].faq_id || '').match(/^FAQ-(\d+)$/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  var next = String(maxNum + 1);
  while (next.length < 3) next = '0' + next;
  return 'FAQ-' + next;
}

function validateFaqPayload_(data) {
  var category = requireOneOf_(
    requireString_(data, 'category', { minLength: 2, maxLength: 40 }),
    CONFIG.CATEGORIES,
    'category'
  );
  var question = requireString_(data, 'question', { minLength: 5, maxLength: 400 });
  var answer = requireString_(data, 'answer', { minLength: 5, maxLength: 2000 });
  var keywords = data.keywords ? String(data.keywords).trim().slice(0, 300) : '';
  var language = data.language ? String(data.language).trim().toLowerCase().slice(0, 10) : 'en';
  var active =
    data.active === undefined
      ? true
      : data.active === true || String(data.active).toLowerCase() === 'true';

  return {
    category: category,
    language: language || 'en',
    question: question,
    answer: answer,
    keywords: keywords,
    active: active
  };
}

function handleListFaqs_(token) {
  requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  ensureColumn_(CONFIG.SHEETS.FAQS, 'language');
  return { faqs: getFaqsCached_() };
}

function handleCreateFaq_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  ensureColumn_(CONFIG.SHEETS.FAQS, 'language');
  var validated = validateFaqPayload_(data);
  var faq = {
    faq_id: generateFaqId_(),
    category: validated.category,
    language: validated.language,
    question: validated.question,
    answer: validated.answer,
    keywords: validated.keywords,
    active: validated.active
  };
  appendRow(CONFIG.SHEETS.FAQS, faq);
  invalidateFaqCache_();
  return { faq: faq };
}

function handleUpdateFaq_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  ensureColumn_(CONFIG.SHEETS.FAQS, 'language');
  var faqId = requireString_(data, 'faq_id', { minLength: 2, maxLength: 40 });
  var validated = validateFaqPayload_(data);
  var updated = updateRow(CONFIG.SHEETS.FAQS, 'faq_id', faqId, validated);
  if (!updated) {
    throw new Error('FAQ not found: ' + faqId);
  }
  invalidateFaqCache_();
  return { faq_id: faqId, updated: true };
}

function handleDeleteFaq_(token, data) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  var faqId = requireString_(data, 'faq_id', { minLength: 2, maxLength: 40 });
  var deleted = deleteRowById(CONFIG.SHEETS.FAQS, 'faq_id', faqId);
  if (!deleted) {
    throw new Error('FAQ not found: ' + faqId);
  }
  invalidateFaqCache_();
  return { faq_id: faqId, deleted: true };
}
