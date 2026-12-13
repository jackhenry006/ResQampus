/**
 * Classifier.gs
 * Classifies and translates student problem text using an LLM via UrlFetchApp
 * with a strict JSON-only prompt, falling back cleanly to multilingual keyword rules
 * (English + Hindi/Odia/Telugu transliteration) and LanguageApp.translate().
 */

var DEFAULT_CATEGORY_DEPT_MAP_ = {
  fee_issue: 'DEPT-ACCOUNTS',
  exam_issue: 'DEPT-EXAM',
  hostel_fee_issue: 'DEPT-HOSTEL',
  portal_issue: 'DEPT-IT',
  attendance_issue: 'DEPT-ACADEMIC',
  document_issue: 'DEPT-ACADEMIC',
  academic_issue: 'DEPT-ACADEMIC',
  other: 'DEPT-ACADEMIC'
};

var DEFAULT_DEPT_INFO_ = {
  'DEPT-ACCOUNTS': { department_id: 'DEPT-ACCOUNTS', name: 'Accounts', sla_hours: 24 },
  'DEPT-EXAM': { department_id: 'DEPT-EXAM', name: 'Exam Cell', sla_hours: 24 },
  'DEPT-HOSTEL': { department_id: 'DEPT-HOSTEL', name: 'Hostel', sla_hours: 48 },
  'DEPT-IT': { department_id: 'DEPT-IT', name: 'IT', sla_hours: 12 },
  'DEPT-ACADEMIC': { department_id: 'DEPT-ACADEMIC', name: 'Academic Office', sla_hours: 48 }
};

/**
 * Multilingual keyword rules for fallback classification.
 * Covers English plus Hindi, Odia, and Telugu transliterations.
 */
var CATEGORY_KEYWORDS_ = {
  hostel_fee_issue: [
    // English
    'hostel fee', 'hostel dues', 'mess fee', 'mess bill', 'hostel room', 'room allotment',
    'warden', 'hostel', 'dormitory', 'dorm', 'mess', 'boarding',
    // Hindi (Unicode + transliteration)
    'छात्रावास', 'हॉस्टल', 'मेस', 'कमरा',
    'chhatrawas', 'hostel fees', 'hostel paisa', 'kamra', 'khana bill', 'mess khana',
    // Odia (Unicode + transliteration)
    'ଛାତ୍ରାବାସ', 'ହଷ୍ଟେଲ', 'ମେସ୍',
    'chhatrabasa', 'hostel tanka', 'hostel ghara', 'mess tanka',
    // Telugu (Unicode + transliteration)
    'హాస్టల్', 'వసతి', 'మెస్',
    'vasati', 'hostel dabbulu', 'mess dabbulu', 'hostel gadi'
  ],
  fee_issue: [
    // English
    'tuition fee', 'semester fee', 'fee payment', 'fee receipt', 'payment failed',
    'debited', 'utr', 'transaction id', 'unpaid', 'refund', 'challan', 'late fine',
    'scholarship amount', 'fee', 'fees', 'payment', 'receipt',
    // Hindi (Unicode + transliteration)
    'फीस', 'शुल्क', 'रसीद', 'पैसा', 'पैसे', 'भुगतान', 'बकाया',
    'paisa kat', 'paise kat', 'fees jama', 'rasid', 'raseed', 'shulk', 'bhugtan', 'paisa', 'paise',
    // Odia (Unicode + transliteration)
    'ଫିସ୍', 'ଟଙ୍କା', 'ରସିଦ', 'ବକେୟା',
    'tanka kati', 'taka kati', 'tanka', 'dakhila', 'fee baki', 'paisal',
    // Telugu (Unicode + transliteration)
    'ఫీజు', 'డబ్బులు', 'రసీదు', 'బకాయి',
    'dabbulu', 'fee kattu', 'kat ayyindi', 'rasidu', 'pay chesanu', 'chalan'
  ],
  exam_issue: [
    // English
    'hall ticket', 'admit card', 'exam', 'examination', 'marksheet', 'marks',
    'revaluation', 're-evaluation', 'rechecking', 'recounting', 'backlog',
    'supplementary', 'grade card', 'exam form', 'seating',
    // Hindi (Unicode + transliteration)
    'परीक्षा', 'हॉल टिकट', 'प्रवेश पत्र', 'अंक',
    'pariksha', 'pravesh patra', 'ank', 'number kam', 'fail ho gaya', 'exam kab',
    // Odia (Unicode + transliteration)
    'ପରୀକ୍ଷା', 'ହଲ୍ ଟିକେଟ୍', 'ଆଡମିଟ୍ କାର୍ଡ', 'ମାର୍କ',
    'parikshya', 'ankapatra', 'nambara', 'admit card',
    // Telugu (Unicode + transliteration)
    'పరీక్ష', 'హాల్ టికెట్', 'మార్కులు',
    'pariksha', 'markulu', 'hall ticket raledu', 'recounting'
  ],
  attendance_issue: [
    // English
    'attendance', 'absent', 'shortage', 'medical leave', 'duty leave',
    'biometric', 'present', 'percentage low', 'detained',
    // Hindi (Unicode + transliteration)
    'उपस्थिति', 'हाजिरी', 'अनुपस्थित', 'छुट्टी',
    'haziri', 'haaziri', 'upasthiti', 'absent lag', 'chhutti', 'bimar', 'hazri',
    // Odia (Unicode + transliteration)
    'ଉପସ୍ଥାନ', 'ଅନୁପସ୍ଥିତ', 'ଛୁଟି',
    'upasthiti', 'gairhajira', 'chhuti', 'attendance kam',
    // Telugu (Unicode + transliteration)
    'హాజరు', 'గైర్హాజరు', 'సెలవు',
    'hajiru', 'absent vesaru', 'selavu', 'attendance thakkuva'
  ],
  document_issue: [
    // English
    'bonafide', 'certificate', 'transfer certificate', 'tc', 'migration',
    'transcript', 'noc', 'id card', 'character certificate', 'degree certificate',
    'document', 'verification',
    // Hindi (Unicode + transliteration)
    'बोनाफाइड', 'प्रमाण पत्र', 'दस्तावेज',
    'praman patra', 'kagaz', 'dastavez', 'parichay patra', 'bonafide chahiye',
    // Odia (Unicode + transliteration)
    'ବୋନାଫାଇଡ୍', 'ପ୍ରମାଣପତ୍ର', 'କାଗଜପତ୍ର',
    'pramana patra', 'kagaja', 'certificate darkar',
    // Telugu (Unicode + transliteration)
    'బోనఫైడ్', 'సర్టిఫికెట్', 'ధృవపత్రం',
    'patram', 'dhruvapatram', 'certificate kavali'
  ],
  portal_issue: [
    // English
    'portal', 'login', 'password', 'otp', 'wifi', 'wi-fi', 'lms', 'moodle',
    'college email', 'locked out', 'cannot login', 'website', 'server error', 'reset password',
    // Hindi (Unicode + transliteration)
    'पोर्टल', 'लॉगिन', 'पासवर्ड', 'ओटीपी', 'वाईफाई',
    'portal nahi khul', 'khul nahi raha', 'login nahi', 'password bhul', 'band hai', 'net nahi',
    // Odia (Unicode + transliteration)
    'ପୋର୍ଟାଲ୍', 'ଲଗଇନ୍', 'ପାସୱାର୍ଡ',
    'portal kholuni', 'kholuni', 'passward', 'login heuni', 'internet chaluni',
    // Telugu (Unicode + transliteration)
    'పోర్టల్', 'లాగిన్', 'పాస్వర్డ్', 'పాస్‌వర్డ్',
    'open avvatledu', 'login avvatledu', 'password marchipoya', 'portal pani cheyatledu'
  ],
  academic_issue: [
    // English
    'course registration', 'elective', 'syllabus', 'timetable', 'faculty',
    'advisor', 'credit', 'section change', 'add subject', 'drop subject', 'course',
    // Hindi (Unicode + transliteration)
    'पाठ्यक्रम', 'विषय', 'समय सारणी',
    'vishay', 'kaksha', 'padhai', 'samay sarani', 'adhyapak', 'subject badalna',
    // Odia (Unicode + transliteration)
    'ପାଠ୍ୟକ୍ରମ', 'ବିଷୟ', 'ଶ୍ରେଣୀ',
    'bishaya', 'shreni', 'patha', 'subject change',
    // Telugu (Unicode + transliteration)
    'కోర్సు', 'సబ్జెక్ట్', 'తరగతి',
    'taragati', 'subject marchali', 'registration kaledu'
  ]
};

/**
 * Loads Departments from CacheService or Google Sheet, falling back to defaults.
 *
 * @return {Array<Object>}
 */
function getDepartmentsCached_() {
  try {
    var cache = CacheService.getScriptCache();
    var cached = cache.get('DEPARTMENTS_LIST');
    if (cached) {
      return JSON.parse(cached);
    }
    var rows = readTable(CONFIG.SHEETS.DEPARTMENTS);
    if (rows && rows.length > 0) {
      cache.put('DEPARTMENTS_LIST', JSON.stringify(rows), CONFIG.CACHE_TTL_SECONDS || 300);
      return rows;
    }
  } catch (err) {
    // Fall back to default department table when Sheet is unavailable in isolated tests
  }

  var fallback = [];
  var ids = Object.keys(DEFAULT_DEPT_INFO_);
  for (var i = 0; i < ids.length; i++) {
    fallback.push(DEFAULT_DEPT_INFO_[ids[i]]);
  }
  return fallback;
}

/**
 * Maps a validated category name to a department record { department_id, department, sla_hours }.
 *
 * @param {string} category
 * @return {Object}
 */
function mapCategoryToDepartment(category) {
  var cleanCat = CONFIG.CATEGORIES.indexOf(category) !== -1 ? category : 'other';
  var departments = getDepartmentsCached_();

  for (var i = 0; i < departments.length; i++) {
    var dept = departments[i];
    if (dept.active === false || String(dept.active).toLowerCase() === 'false') {
      continue;
    }
    var cats = String(dept.categories || '')
      .split(',')
      .map(function (c) { return c.trim(); });
    if (cats.indexOf(cleanCat) !== -1) {
      return {
        department_id: String(dept.department_id),
        department: String(dept.name),
        sla_hours: Number(dept.sla_hours) || 48
      };
    }
  }

  var fallbackDeptId = DEFAULT_CATEGORY_DEPT_MAP_[cleanCat] || 'DEPT-ACADEMIC';
  for (var j = 0; j < departments.length; j++) {
    if (String(departments[j].department_id) === fallbackDeptId) {
      return {
        department_id: String(departments[j].department_id),
        department: String(departments[j].name),
        sla_hours: Number(departments[j].sla_hours) || 48
      };
    }
  }

  var def = DEFAULT_DEPT_INFO_[fallbackDeptId];
  return {
    department_id: def.department_id,
    department: def.name,
    sla_hours: def.sla_hours
  };
}

/**
 * Classifies and translates a student problem description.
 * Always returns a valid object and never throws on AI failure.
 *
 * @param {string} text Student problem text
 * @param {Object=} options Optional { useAi: boolean }
 * @return {Object} { language, english_text, category, department, department_id, sla_hours, summary, confidence, source }
 */
function classify(text, options) {
  var cleanText = String(text || '').trim();
  if (!cleanText) {
    throw new Error('Problem text is required for classification.');
  }

  var opts = options || {};
  var allowAi = opts.useAi !== false;

  if (allowAi) {
    try {
      var aiResult = classifyWithLlm_(cleanText);
      if (aiResult) {
        var aiDept = mapCategoryToDepartment(aiResult.category);
        return {
          language: aiResult.language,
          english_text: aiResult.english_text,
          category: aiResult.category,
          department: aiDept.department,
          department_id: aiDept.department_id,
          sla_hours: aiDept.sla_hours,
          summary: aiResult.summary,
          confidence: aiResult.confidence,
          source: 'ai'
        };
      }
    } catch (err) {
      // Never crash if AI fails; fall through to keyword + LanguageApp fallback
    }
  }

  return classifyWithFallback_(cleanText);
}

/**
 * Loads recent staff routing corrections (cached) as few-shot hints for the LLM prompt.
 *
 * @return {string}
 */
function getCorrectionExamplesPromptHints_() {
  try {
    var cache = CacheService.getScriptCache();
    var cached = cache.get('CORRECTION_EXAMPLES_HINTS');
    var examples;
    if (cached) {
      examples = JSON.parse(cached);
    } else {
      var rows = readTable(CONFIG.SHEETS.CORRECTION_EXAMPLES);
      examples = rows.slice(Math.max(0, rows.length - 5));
      cache.put('CORRECTION_EXAMPLES_HINTS', JSON.stringify(examples), CONFIG.CACHE_TTL_SECONDS || 300);
    }
    if (!examples || examples.length === 0) {
      return '';
    }
    var lines = ['\nPast staff routing corrections (use as examples):'];
    for (var i = 0; i < examples.length; i++) {
      var ex = examples[i];
      if (ex.text && ex.corrected_category) {
        lines.push('- "' + String(ex.text).slice(0, 140).replace(/"/g, "'") + '" => category: ' + ex.corrected_category);
      }
    }
    return lines.length > 1 ? lines.join('\n') : '';
  } catch (err) {
    return '';
  }
}

/**
 * Calls configured LLM API via UrlFetchApp with a strict JSON-only prompt.
 * Returns null if no API key is configured.
 *
 * @param {string} text
 * @return {Object|null}
 */
function classifyWithLlm_(text) {
  var props = PropertiesService.getScriptProperties();
  var apiKey = String(props.getProperty('LLM_API_KEY') || '').trim();
  if (!apiKey) {
    return null;
  }

  var provider = String(props.getProperty('LLM_PROVIDER') || '').trim().toLowerCase();
  if (!provider) {
    provider = apiKey.indexOf('AIza') === 0 ? 'gemini' : 'openai';
  }

  var systemInstruction =
    'You are a college student helpdesk triage classifier. ' +
    'Return ONLY a single valid JSON object (no markdown, no explanation) with keys: ' +
    '"language" (ISO code or language name, e.g. "en", "hi", "hi-en", "or", "te"), ' +
    '"english_text" (accurate English translation of the student message), ' +
    '"category" (must be exactly one of: ' + CONFIG.CATEGORIES.join(', ') + '), ' +
    '"summary" (concise 1-sentence English summary under 140 chars), ' +
    '"confidence" (number between 0.0 and 1.0).' +
    getCorrectionExamplesPromptHints_();

  var rawTextResponse = '';
  if (provider === 'gemini') {
    var geminiModel = String(props.getProperty('LLM_MODEL') || 'gemini-2.5-flash').trim();
    var geminiUrl = String(
      props.getProperty('LLM_API_URL') ||
      'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(geminiModel) +
        ':generateContent?key=' +
        encodeURIComponent(apiKey)
    );

    var geminiPayload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: systemInstruction + '\n\nStudent message:\n' + text }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    };

    var geminiResp = UrlFetchApp.fetch(geminiUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(geminiPayload),
      muteHttpExceptions: true
    });

    if (geminiResp.getResponseCode() < 200 || geminiResp.getResponseCode() >= 300) {
      throw new Error('LLM HTTP ' + geminiResp.getResponseCode());
    }

    var geminiJson = JSON.parse(geminiResp.getContentText());
    rawTextResponse =
      geminiJson &&
      geminiJson.candidates &&
      geminiJson.candidates[0] &&
      geminiJson.candidates[0].content &&
      geminiJson.candidates[0].content.parts &&
      geminiJson.candidates[0].content.parts[0] &&
      geminiJson.candidates[0].content.parts[0].text;
  } else {
    var openaiModel = String(props.getProperty('LLM_MODEL') || 'gpt-4o-mini').trim();
    var openaiUrl = String(
      props.getProperty('LLM_API_URL') || 'https://api.openai.com/v1/chat/completions'
    );

    var openaiPayload = {
      model: openaiModel,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: text }
      ]
    };

    var openaiResp = UrlFetchApp.fetch(openaiUrl, {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + apiKey
      },
      payload: JSON.stringify(openaiPayload),
      muteHttpExceptions: true
    });

    if (openaiResp.getResponseCode() < 200 || openaiResp.getResponseCode() >= 300) {
      throw new Error('LLM HTTP ' + openaiResp.getResponseCode());
    }

    var openaiJson = JSON.parse(openaiResp.getContentText());
    rawTextResponse =
      openaiJson &&
      openaiJson.choices &&
      openaiJson.choices[0] &&
      openaiJson.choices[0].message &&
      openaiJson.choices[0].message.content;
  }

  return parseLlmJsonSafely_(rawTextResponse, text);
}

/**
 * Safely parses and validates the LLM JSON string.
 *
 * @param {string} rawText
 * @param {string} originalText
 * @return {Object}
 */
function parseLlmJsonSafely_(rawText, originalText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Empty LLM response.');
  }

  var cleaned = rawText
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();

  var startIdx = cleaned.indexOf('{');
  var endIdx = cleaned.lastIndexOf('}');
  if (startIdx !== -1 && endIdx > startIdx) {
    cleaned = cleaned.slice(startIdx, endIdx + 1);
  }

  var parsed = JSON.parse(cleaned);
  var category = String(parsed.category || '').trim();
  if (CONFIG.CATEGORIES.indexOf(category) === -1) {
    throw new Error('LLM returned unsupported category: ' + category);
  }

  var conf = Number(parsed.confidence);
  if (isNaN(conf)) {
    conf = 0.75;
  }
  conf = Math.max(0, Math.min(1, conf));

  var englishText = String(parsed.english_text || originalText).trim();
  var summary = String(parsed.summary || englishText).trim();
  if (summary.length > 160) {
    summary = summary.slice(0, 157) + '...';
  }

  return {
    language: String(parsed.language || 'en').trim().slice(0, 20),
    english_text: englishText,
    category: category,
    summary: summary,
    confidence: conf
  };
}

/**
 * Keyword-rule + LanguageApp.translate() fallback classifier.
 *
 * @param {string} text
 * @return {Object}
 */
function classifyWithFallback_(text) {
  var translated = translateToEnglishFallback_(text);
  var combinedLower = (text + ' ' + translated.english_text).toLowerCase();

  var categories = Object.keys(CATEGORY_KEYWORDS_);
  var scores = {};
  var bestCategory = 'other';
  var bestScore = 0;

  for (var i = 0; i < categories.length; i++) {
    var cat = categories[i];
    var keywords = CATEGORY_KEYWORDS_[cat];
    var score = 0;

    for (var k = 0; k < keywords.length; k++) {
      var kw = keywords[k];
      var matched = false;
      if (kw.indexOf(' ') !== -1) {
        matched = combinedLower.indexOf(kw) !== -1;
      } else if (/[^\x00-\x7F]/.test(kw)) {
        // Require word boundary at start (and both sides for short <=4 char Indic words like "मेस")
        var escapedUni = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        var boundaryEnd = kw.length <= 4 ? '(?:$|[\\s,।.!?()\\[\\]/"\'-])' : '';
        matched = new RegExp('(?:^|[\\s,।.!?()\\[\\]/"\'-])' + escapedUni + boundaryEnd).test(combinedLower);
      } else {
        // Word-boundary check prevents short tokens like "tc" or "ank" matching inside longer words
        var escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        matched = new RegExp('(?:^|[^a-z0-9])' + escaped + '(?:$|[^a-z0-9])').test(combinedLower);
      }
      if (matched) {
        score += kw.indexOf(' ') !== -1 ? 3 : (/[^\x00-\x7F]/.test(kw) ? 2 : 1);
      }
    }

    scores[cat] = score;
  }

  // Disambiguate: hostel/mess contexts should win over generic fee_issue
  if (
    scores.hostel_fee_issue > 0 &&
    (/\b(hostel|mess|chhatrawas|chhatrabasa|vasati)\b/.test(combinedLower) ||
      /(?:^|[\s,।.!?()\[\]/"'-])(छात्रावास|हॉस्टल|मेस|ଛାତ୍ରାବାସ|ହଷ୍ଟେଲ|హాస్టల్|వసతి)(?:$|[\s,।.!?()\[\]/"'-])/.test(combinedLower))
  ) {
    scores.hostel_fee_issue += 4;
  }

  for (var j = 0; j < categories.length; j++) {
    var c = categories[j];
    if (scores[c] > bestScore) {
      bestScore = scores[c];
      bestCategory = c;
    }
  }

  var deptInfo = mapCategoryToDepartment(bestCategory);
  var summary = translated.english_text;
  if (summary.length > 140) {
    summary = summary.slice(0, 137) + '...';
  }

  var confidence = bestScore === 0 ? 0.3 : Math.min(0.85, 0.45 + bestScore * 0.1);

  return {
    language: translated.language,
    english_text: translated.english_text,
    category: bestCategory,
    department: deptInfo.department,
    department_id: deptInfo.department_id,
    sla_hours: deptInfo.sla_hours,
    summary: summary,
    confidence: Number(confidence.toFixed(2)),
    source: 'keyword_fallback'
  };
}

/**
 * Translates non-English text to English via LanguageApp.translate() when available,
 * and detects basic script/transliteration language hints safely.
 *
 * @param {string} text
 * @return {{ language: string, english_text: string }}
 */
function translateToEnglishFallback_(text) {
  var detectedLang = detectLanguageHint_(text);
  var englishText = text;

  try {
    if (typeof LanguageApp !== 'undefined' && LanguageApp && typeof LanguageApp.translate === 'function') {
      if (detectedLang !== 'en') {
        var translated = LanguageApp.translate(text, '', 'en');
        if (translated && String(translated).trim()) {
          englishText = String(translated).trim();
        }
      }
    }
  } catch (err) {
    // Keep original text if LanguageApp quota is exceeded or unavailable
    englishText = text;
  }

  return {
    language: detectedLang,
    english_text: englishText
  };
}

/**
 * Lightweight language hint detector for English, Devanagari, Odia, Telugu,
 * and common Hinglish/transliterated tokens.
 *
 * @param {string} text
 * @return {string}
 */
function detectLanguageHint_(text) {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0B00-\u0B7F]/.test(text)) return 'or';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';

  var lower = text.toLowerCase();
  if (/\b(mera|meri|nahi|raha|gaya|paisa|paise|haziri|pariksha|chahiye|kya|hai)\b/.test(lower)) {
    return 'hi-en';
  }
  if (/\b(tanka|kati|jaichi|heuni|kholuni|darkar|chhatrabasa)\b/.test(lower)) {
    return 'or-en';
  }
  if (/\b(dabbulu|raledu|avvatledu|chesanu|kavale|kavali|vesaru|pariksha)\b/.test(lower)) {
    return 'te-en';
  }
  return 'en';
}
