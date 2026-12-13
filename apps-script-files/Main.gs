/**
 * Main.gs
 * Single Web App entry point (doGet health check + doPost action router)
 * with central error handling and input validation helpers.
 */

/**
 * Action registry mapping action names to handler functions.
 * Protected handlers call requireRole(token, roles) internally.
 */
var API_ROUTES = {
  'health': function (token, data) {
    return buildHealthPayload_();
  },
  'auth.login': function (token, data) {
    return handleAuthLogin_(data);
  },
  'auth.logout': function (token, data) {
    return handleAuthLogout_(token);
  },
  'auth.me': function (token, data) {
    return handleAuthMe_(token);
  },
  'admin.ping': function (token, data) {
    return handleAdminPing_(token);
  },
  'studentSession': function (token, data) {
    return handleStudentSession_(data);
  },
  'student.myTickets': function (token, data) {
    return handleGetMyTickets_(token, data);
  },
  'createTicket': function (token, data) {
    return handleCreateTicket_(token, data);
  },
  'getMyTickets': function (token, data) {
    return handleGetMyTickets_(token, data);
  },
  'getTicket': function (token, data) {
    return handleGetTicket_(token, data);
  },
  'getStaffQueue': function (token, data) {
    return handleGetStaffQueue_(token, data);
  },
  'replyToTicket': function (token, data) {
    return handleReplyToTicket_(token, data);
  },
  'addMessage': function (token, data) {
    return handleAddMessage_(token, data);
  },
  'updateStatus': function (token, data) {
    return handleUpdateStatus_(token, data);
  },
  'reassignTicket': function (token, data) {
    return handleReassignTicket_(token, data);
  },
  'getNotifications': function (token, data) {
    return handleGetNotifications_(token);
  },
  'markNotificationsRead': function (token, data) {
    return handleMarkNotificationsRead_(token, data);
  },
  'getSystemStatus': function (token, data) {
    return handleGetSystemStatus_();
  },
  'setSimulateDate': function (token, data) {
    return handleSetSimulateDate_(token, data);
  },
  'listCalendarEvents': function (token, data) {
    return handleListCalendarEvents_(token);
  },
  'createCalendarEvent': function (token, data) {
    return handleCreateCalendarEvent_(token, data);
  },
  'updateCalendarEvent': function (token, data) {
    return handleUpdateCalendarEvent_(token, data);
  },
  'deleteCalendarEvent': function (token, data) {
    return handleDeleteCalendarEvent_(token, data);
  },
  'importCalendarCsv': function (token, data) {
    return handleImportCalendarCsv_(token, data);
  },
  'recalculateUrgency': function (token, data) {
    requireRole(token, [CONFIG.ROLES.ADMIN]);
    return recalculateAllOpenTickets();
  },
  'listRippleRules': function (token, data) {
    return handleListRippleRules_(token);
  },
  'createRippleRule': function (token, data) {
    return handleCreateRippleRule_(token, data);
  },
  'updateRippleRule': function (token, data) {
    return handleUpdateRippleRule_(token, data);
  },
  'toggleRippleRule': function (token, data) {
    return handleToggleRippleRule_(token, data);
  },
  'previewRippleWarning': function (token, data) {
    return handlePreviewRippleWarning_(token, data);
  },
  'listIncidents': function (token, data) {
    return handleListIncidents_(token);
  },
  'resolveIncident': function (token, data) {
    return handleResolveIncident_(token, data);
  },
  'detectOutbreaks': function (token, data) {
    requireRole(token, [CONFIG.ROLES.ADMIN]);
    return detectOutbreaks();
  },
  'runOutbreakDemo': function (token, data) {
    return handleRunOutbreakDemo_(token, data);
  },
  'resetOutbreakDemo': function (token, data) {
    return handleResetOutbreakDemo_(token);
  },
  'searchFaq': function (token, data) {
    return handleSearchFaq_(data);
  },
  'recordFaqFeedback': function (token, data) {
    return handleRecordFaqFeedback_(data);
  },
  'getStudentQuickInfo': function (token, data) {
    return handleGetStudentQuickInfo_();
  },
  'listFaqs': function (token, data) {
    return handleListFaqs_(token);
  },
  'createFaq': function (token, data) {
    return handleCreateFaq_(token, data);
  },
  'updateFaq': function (token, data) {
    return handleUpdateFaq_(token, data);
  },
  'deleteFaq': function (token, data) {
    return handleDeleteFaq_(token, data);
  },
  'submitFeedback': function (token, data) {
    return handleSubmitFeedback_(token, data);
  },
  'getLowRatedTickets': function (token, data) {
    return handleGetLowRatedTickets_(token);
  },
  'getAnalytics': function (token, data) {
    return handleGetAnalytics_(token);
  },
  'listStaff': function (token, data) {
    return handleListStaff_(token);
  },
  'createStaff': function (token, data) {
    return handleCreateStaff_(token, data);
  },
  'toggleStaffActive': function (token, data) {
    return handleToggleStaffActive_(token, data);
  },
  'resetStaffPassword': function (token, data) {
    return handleResetStaffPassword_(token, data);
  },
  'listDepartments': function (token, data) {
    return handleListDepartments_(token);
  },
  'createDepartment': function (token, data) {
    return handleCreateDepartment_(token, data);
  },
  'updateDepartment': function (token, data) {
    return handleUpdateDepartment_(token, data);
  },
  'getSettings': function (token, data) {
    return handleGetSettings_(token);
  },
  'updateSettings': function (token, data) {
    return handleUpdateSettings_(token, data);
  }
};

/**
 * Health check endpoint (GET).
 *
 * @param {Object} e Apps Script GET event
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function doGet(e) {
  try {
    return jsonResponse_(true, buildHealthPayload_(), null);
  } catch (err) {
    return jsonResponse_(false, null, formatError_(err));
  }
}

/**
 * Single POST router accepting JSON { action, token, data }.
 * React sends Content-Type: text/plain to avoid CORS preflight.
 *
 * @param {Object} e Apps Script POST event
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  try {
    var payload = parsePostBody_(e);
    var action = requireString_(payload, 'action', { minLength: 1, maxLength: 80 });
    var token = payload.token ? String(payload.token).trim() : '';
    var data = payload.data === undefined || payload.data === null ? {} : requireObject_(payload.data, 'data');

    var handler = API_ROUTES[action];
    if (!handler) {
      throw new Error('Unknown action: ' + action);
    }

    var result = handler(token, data);
    return jsonResponse_(true, result, null);
  } catch (err) {
    return jsonResponse_(false, null, formatError_(err));
  }
}

/**
 * Builds health check payload using getToday() helper.
 *
 * @return {Object}
 */
function buildHealthPayload_() {
  var today = getToday();
  var tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  var simDate = getSimulateDateString();
  return {
    status: 'healthy',
    service: 'student-triage-routing',
    today: Utilities.formatDate(today, tz, 'yyyy-MM-dd'),
    simulate_date: simDate,
    is_simulated: Boolean(simDate),
    timestamp: new Date().toISOString()
  };
}

/**
 * Parses and validates the incoming POST body JSON.
 *
 * @param {Object} e
 * @return {Object}
 */
function parsePostBody_(e) {
  if (!e || !e.postData || typeof e.postData.contents !== 'string' || !e.postData.contents.trim()) {
    throw new Error('Request body is required and must be valid JSON.');
  }
  var parsed;
  try {
    parsed = JSON.parse(e.postData.contents);
  } catch (err) {
    throw new Error('Invalid JSON in request body.');
  }
  return requireObject_(parsed, 'body');
}

/**
 * Returns a JSON TextOutput formatted as { ok, data, error }.
 *
 * @param {boolean} ok
 * @param {*} data
 * @param {string|null} error
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function jsonResponse_(ok, data, error) {
  var body = {
    ok: Boolean(ok),
    data: ok ? (data === undefined ? null : data) : null,
    error: ok ? null : String(error || 'Unexpected error')
  };
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Normalizes thrown errors into clean user-facing messages.
 *
 * @param {*} err
 * @return {string}
 */
function formatError_(err) {
  if (!err) {
    return 'Unknown error occurred.';
  }
  if (typeof err === 'string') {
    return err;
  }
  return err.message || 'Unexpected server error.';
}

/* ---------------- Input Validation Helpers ---------------- */

/**
 * Ensures value is a non-null plain object.
 *
 * @param {*} value
 * @param {string} fieldName
 * @return {Object}
 */
function requireObject_(value, fieldName) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Field "' + fieldName + '" must be a JSON object.');
  }
  return value;
}

/**
 * Extracts and validates a required string field from obj.
 *
 * @param {Object} obj
 * @param {string} field
 * @param {Object=} options { minLength, maxLength }
 * @return {string} Trimmed string
 */
function requireString_(obj, field, options) {
  var opts = options || {};
  if (!obj || !obj.hasOwnProperty(field) || obj[field] === null || obj[field] === undefined) {
    throw new Error('Missing required field: "' + field + '".');
  }
  var val = String(obj[field]).trim();
  var minLen = opts.minLength !== undefined ? opts.minLength : 1;
  var maxLen = opts.maxLength !== undefined ? opts.maxLength : 5000;

  if (val.length < minLen) {
    throw new Error('Field "' + field + '" must not be empty.');
  }
  if (val.length > maxLen) {
    throw new Error('Field "' + field + '" exceeds maximum length of ' + maxLen + '.');
  }
  return val;
}

/**
 * Validates and normalizes a required email field.
 *
 * @param {Object} obj
 * @param {string} field
 * @return {string} Lowercased trimmed email
 */
function requireEmail_(obj, field) {
  var email = requireString_(obj, field, { minLength: 3, maxLength: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Field "' + field + '" must be a valid email address.');
  }
  return email;
}

/**
 * Ensures value belongs to an allowed list.
 *
 * @param {*} value
 * @param {Array<*>} allowed
 * @param {string} fieldName
 * @return {*}
 */
function requireOneOf_(value, allowed, fieldName) {
  if (allowed.indexOf(value) === -1) {
    throw new Error('Invalid "' + fieldName + '". Allowed values: ' + allowed.join(', ') + '.');
  }
  return value;
}
