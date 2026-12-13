/**
 * Translate.gs
 * Translates staff replies, ripple warnings, status updates, and incident notices
 * into the student's language (AI via UrlFetchApp first, LanguageApp.translate fallback),
 * with CacheService caching to minimize quota usage during 8s polling.
 */

var LANGUAGE_NAMES_ = {
  en: 'English',
  hi: 'Hindi',
  or: 'Odia',
  te: 'Telugu'
};

/**
 * Normalizes detected/selected language variants (e.g. 'hi-en', 'or-en', 'te-en')
 * into canonical ISO codes ('en', 'hi', 'or', 'te').
 *
 * @param {string} lang
 * @return {string}
 */
function normalizeTargetLanguage_(lang) {
  var raw = String(lang || 'en').trim().toLowerCase();
  if (raw.indexOf('hi') === 0 || raw === 'hindi') return 'hi';
  if (raw.indexOf('or') === 0 || raw === 'odia' || raw === 'oriya') return 'or';
  if (raw.indexOf('te') === 0 || raw === 'telugu') return 'te';
  return 'en';
}

/**
 * Computes a short cache key for a translated snippet.
 *
 * @param {string} targetLang
 * @param {string} text
 * @return {string}
 */
function buildTranslateCacheKey_(targetLang, text) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    targetLang + ':' + text,
    Utilities.Charset.UTF_8
  );
  return 'TR_' + targetLang + '_' + bytesToHex_(bytes).slice(0, 24);
}

/**
 * Translates text into targetLang using LLM first (when LLM_API_KEY is set),
 * falling back to LanguageApp.translate(). Caches results in CacheService.
 *
 * @param {string} text
 * @param {string} targetLang 'en' | 'hi' | 'or' | 'te'
 * @param {string=} sourceLang Optional source language code (default '')
 * @return {{ translated_text: string, original_text: string, target_language: string, source: string }}
 */
function translateText(text, targetLang, sourceLang) {
  var original = String(text || '');
  var clean = original.trim();
  var target = normalizeTargetLanguage_(targetLang);

  if (!clean || (target === 'en' && normalizeTargetLanguage_(sourceLang || 'en') === 'en' && !/[^\x00-\x7F]/.test(clean))) {
    return {
      translated_text: original,
      original_text: original,
      target_language: target,
      source: 'identity'
    };
  }

  var cacheKey = '';
  try {
    cacheKey = buildTranslateCacheKey_(target, clean);
    var cached = CacheService.getScriptCache().get(cacheKey);
    if (cached) {
      return {
        translated_text: cached,
        original_text: original,
        target_language: target,
        source: 'cache'
      };
    }
  } catch (e) {}

  var translated = '';
  var source = 'original';

  // 1. Try LLM translation if LLM_API_KEY is configured
  try {
    var llmOut = translateWithLlm_(clean, target);
    if (llmOut) {
      translated = llmOut;
      source = 'ai';
    }
  } catch (err) {
    translated = '';
  }

  // 2. Fallback to LanguageApp.translate()
  if (!translated) {
    try {
      if (typeof LanguageApp !== 'undefined' && LanguageApp && typeof LanguageApp.translate === 'function') {
        var res = LanguageApp.translate(clean, sourceLang || '', target);
        if (res && String(res).trim()) {
          translated = String(res).trim();
          source = 'language_app';
        }
      }
    } catch (err2) {
      translated = '';
    }
  }

  if (!translated) {
    translated = original;
    source = 'fallback_original';
  } else if (cacheKey) {
    try {
      CacheService.getScriptCache().put(cacheKey, translated, CONFIG.CACHE_TTL_SECONDS || 300);
    } catch (e2) {}
  }

  return {
    translated_text: translated,
    original_text: original,
    target_language: target,
    source: source
  };
}

/**
 * Calls configured LLM API via UrlFetchApp to translate helpdesk text.
 * Returns empty string if no LLM_API_KEY is configured.
 *
 * @param {string} text
 * @param {string} targetLang
 * @return {string}
 */
function translateWithLlm_(text, targetLang) {
  var props = PropertiesService.getScriptProperties();
  var apiKey = String(props.getProperty('LLM_API_KEY') || '').trim();
  if (!apiKey) {
    return '';
  }

  var targetName = LANGUAGE_NAMES_[targetLang] || 'English';
  var provider = String(props.getProperty('LLM_PROVIDER') || '').trim().toLowerCase();
  if (!provider) {
    provider = apiKey.indexOf('AIza') === 0 ? 'gemini' : 'openai';
  }

  var prompt =
    'Translate the following college helpdesk message into natural, polite ' +
    targetName +
    '. Preserve ticket IDs (like TKT-000123), dates, numbers, and department names. ' +
    'Return ONLY the translated text with no quotes or extra commentary.\n\n' +
    text;

  var outText = '';
  if (provider === 'gemini') {
    var geminiModel = String(props.getProperty('LLM_MODEL') || 'gemini-2.5-flash').trim();
    var geminiUrl = String(
      props.getProperty('LLM_API_URL') ||
      'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(geminiModel) +
        ':generateContent?key=' +
        encodeURIComponent(apiKey)
    );
    var gResp = UrlFetchApp.fetch(geminiUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.1 }
      }),
      muteHttpExceptions: true
    });
    if (gResp.getResponseCode() < 200 || gResp.getResponseCode() >= 300) {
      throw new Error('LLM translate HTTP ' + gResp.getResponseCode());
    }
    var gJson = JSON.parse(gResp.getContentText());
    outText =
      gJson &&
      gJson.candidates &&
      gJson.candidates[0] &&
      gJson.candidates[0].content &&
      gJson.candidates[0].content.parts &&
      gJson.candidates[0].content.parts[0] &&
      gJson.candidates[0].content.parts[0].text;
  } else {
    var openaiModel = String(props.getProperty('LLM_MODEL') || 'gpt-4o-mini').trim();
    var openaiUrl = String(
      props.getProperty('LLM_API_URL') || 'https://api.openai.com/v1/chat/completions'
    );
    var oResp = UrlFetchApp.fetch(openaiUrl, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + apiKey },
      payload: JSON.stringify({
        model: openaiModel,
        temperature: 0.1,
        messages: [{ role: 'user', content: prompt }]
      }),
      muteHttpExceptions: true
    });
    if (oResp.getResponseCode() < 200 || oResp.getResponseCode() >= 300) {
      throw new Error('LLM translate HTTP ' + oResp.getResponseCode());
    }
    var oJson = JSON.parse(oResp.getContentText());
    outText =
      oJson &&
      oJson.choices &&
      oJson.choices[0] &&
      oJson.choices[0].message &&
      oJson.choices[0].message.content;
  }

  return String(outText || '').trim();
}
