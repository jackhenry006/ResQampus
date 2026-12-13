/**
 * Tickets.gs
 * Ticket creation, classification-driven routing, student-scoped listing,
 * and single-ticket detail retrieval with initial message thread.
 */

/**
 * Formats SLA hours into a student-friendly expected response time label.
 *
 * @param {number} slaHours
 * @return {string}
 */
function formatExpectedResponseTime_(slaHours) {
  var hrs = Number(slaHours) || 48;
  if (hrs <= 1) {
    return 'Within 1 hour';
  }
  if (hrs < 24) {
    return 'Within ' + hrs + ' hours';
  }
  if (hrs === 24) {
    return 'Within 24 hours';
  }
  var days = Math.round(hrs / 24);
  return 'Within ' + hrs + ' hours (' + days + ' working days)';
}

/**
 * Builds a deterministic lightweight fingerprint for future outbreak clustering.
 *
 * @param {string} category
 * @param {string} englishText
 * @return {string}
 */
function buildTicketFingerprint_(category, englishText) {
  var normalized = String(englishText || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(function (w) { return w.length > 3; })
    .slice(0, 6)
    .sort()
    .join('-');
  return String(category || 'other') + ':' + (normalized || 'general');
}

/**
 * Builds a department_id -> { name, sla_hours } lookup from cached Departments.
 *
 * @return {Object}
 */
function getDepartmentLookupMap_() {
  var departments = getDepartmentsCached_();
  var map = {};
  for (var i = 0; i < departments.length; i++) {
    var d = departments[i];
    map[String(d.department_id)] = {
      name: String(d.name || d.department_id),
      sla_hours: Number(d.sla_hours) || 48
    };
  }
  return map;
}

/**
 * Enriches a raw ticket row with department name and expected_response_time.
 *
 * @param {Object} ticket
 * @param {Object} deptMap
 * @return {Object}
 */
function enrichTicket_(ticket, deptMap) {
  var dept = deptMap[String(ticket.department_id)] || { name: ticket.department_id, sla_hours: 48 };
  var copy = {};
  var keys = Object.keys(ticket);
  for (var i = 0; i < keys.length; i++) {
    copy[keys[i]] = ticket[keys[i]];
  }
  copy.department = dept.name;

  var level = String(copy.urgency_level || 'Medium');
  var levelMap = CONFIG.EXPECTED_RESPONSE_BY_LEVEL || {};
  copy.expected_response_time = levelMap[level] || formatExpectedResponseTime_(dept.sla_hours);

  try {
    var nextEv = getNextEvent(copy.category);
    copy.deadline_countdown = formatDeadlineCountdown_(nextEv);
  } catch (e) {
    copy.deadline_countdown = '';
  }

  if (copy.incident_id && String(copy.status || '') !== 'Resolved') {
    copy.known_outbreak_notice = formatKnownIncidentMessage_(copy.department);
  } else {
    copy.known_outbreak_notice = '';
  }

  return copy;
}

/**
 * Action: createTicket
 * Expects student token and data = { text }.
 * roll_no and registration_no come strictly from the verified student token.
 *
 * @param {string} token Student session token
 * @param {Object} data { text }
 * @return {Object} Confirmation { ticket_id, department, department_id, category, summary, expected_response_time, status, urgency_level, ripple_warning }
 */
function handleCreateTicket_(token, data) {
  var studentSession = requireStudentSession(token);
  var text = requireString_(data, 'text', { minLength: 5, maxLength: 2000 });

  ensureColumn_(CONFIG.SHEETS.TICKETS, 'urgency_reason');

  var classified = classify(text);
  var preferredLang = data && data.preferred_language ? normalizeTargetLanguage_(data.preferred_language) : 'en';
  var storedLanguage =
    classified.language && normalizeTargetLanguage_(classified.language) !== 'en'
      ? classified.language
      : preferredLang;
  var targetLang = normalizeTargetLanguage_(storedLanguage);

  var ticketId = generateTicketId();
  var nowIso = new Date().toISOString();

  var fp = createFingerprint(classified.english_text);
  var openIncident = findMatchingOpenIncident_(classified.category, fp);

  var assignedDeptId = openIncident ? openIncident.department_id : classified.department_id;
  var assignedDeptName = openIncident ? openIncident.department : classified.department;

  // Compute calendar-aware urgency score, level, and reason
  var urgency = calculateUrgency({
    category: classified.category,
    status: 'Received',
    created_at: nowIso
  });

  // Compute category + calendar ripple warning ("may be at risk")
  var rippleWarning = buildWarning({
    category: classified.category,
    department_id: assignedDeptId,
    department: assignedDeptName
  });

  var ticketRecord = {
    ticket_id: ticketId,
    roll_no: studentSession.roll_no,
    registration_no: studentSession.registration_no,
    text: text,
    original_language: storedLanguage,
    english_text: classified.english_text,
    category: classified.category,
    department_id: assignedDeptId,
    urgency_score: urgency.urgency_score,
    urgency_level: urgency.urgency_level,
    urgency_reason: urgency.urgency_reason,
    status: 'Received',
    incident_id: openIncident ? openIncident.incident_id : '',
    ripple_warning: rippleWarning,
    fingerprint: fp,
    summary: classified.summary,
    created_at: nowIso,
    updated_at: nowIso
  };

  appendRow(CONFIG.SHEETS.TICKETS, ticketRecord);

  var firstMessage = {
    message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    ticket_id: ticketId,
    sender_role: 'STUDENT',
    sender_id: studentSession.roll_no,
    body: text,
    created_at: nowIso
  };
  appendRow(CONFIG.SHEETS.MESSAGES, firstMessage);

  // Update open incident count or detect if this ticket just crossed the outbreak threshold
  if (openIncident) {
    try {
      var incRows = readTable(CONFIG.SHEETS.INCIDENTS);
      for (var ii = 0; ii < incRows.length; ii++) {
        if (String(incRows[ii].incident_id) === openIncident.incident_id) {
          updateRow(CONFIG.SHEETS.INCIDENTS, 'incident_id', openIncident.incident_id, {
            ticket_count: (Number(incRows[ii].ticket_count) || 0) + 1,
            last_seen_at: nowIso
          });
          break;
        }
      }
    } catch (e) {}
  } else {
    detectOutbreaks();
  }

  // Re-check if detectOutbreaks() just linked this ticket to a newly created incident
  var finalTicket = ticketRecord;
  try {
    finalTicket = findTicketById_(ticketId);
  } catch (e2) {}

  var finalIncidentId = String(finalTicket.incident_id || '').trim();
  var finalDeptMap = getDepartmentLookupMap_();
  var finalDeptId = String(finalTicket.department_id || assignedDeptId);
  var finalDeptName = (finalDeptMap[finalDeptId] && finalDeptMap[finalDeptId].name) || assignedDeptName;
  var knownOutbreakNotice = finalIncidentId ? formatKnownIncidentMessage_(finalDeptName) : '';

  // Localize system notices for student confirmation if student language is non-English
  var localizedRipple = rippleWarning;
  var localizedOutbreak = knownOutbreakNotice;
  if (targetLang !== 'en') {
    if (rippleWarning) {
      localizedRipple = translateText(rippleWarning, targetLang, 'en').translated_text;
    }
    if (knownOutbreakNotice) {
      localizedOutbreak = translateText(knownOutbreakNotice, targetLang, 'en').translated_text;
    }
  }

  // Notify the routed department of the incoming ticket
  createNotification_({
    recipient_role: 'STAFF',
    recipient_id: finalDeptId,
    ticket_id: ticketId,
    type: 'new_ticket',
    title: 'New ' + urgency.urgency_level + ' ticket ' + ticketId,
    body: classified.summary || text.slice(0, 120)
  });

  return {
    ticket_id: ticketId,
    department: finalDeptName,
    department_id: finalDeptId,
    category: classified.category,
    summary: classified.summary,
    original_language: storedLanguage,
    target_language: targetLang,
    expected_response_time: urgency.expected_response_time,
    status: 'Received',
    urgency_score: urgency.urgency_score,
    urgency_level: urgency.urgency_level,
    urgency_reason: urgency.urgency_reason,
    deadline_countdown: urgency.deadline_countdown,
    ripple_warning: localizedRipple,
    original_ripple_warning: rippleWarning,
    incident_id: finalIncidentId,
    known_outbreak_notice: localizedOutbreak,
    original_known_outbreak_notice: knownOutbreakNotice,
    classification_source: classified.source
  };
}

/**
 * Localizes ripple_warning and known_outbreak_notice on an enriched ticket for student view.
 *
 * @param {Object} enriched
 * @param {string} targetLang
 * @return {Object}
 */
function localizeTicketForStudent_(enriched, targetLang) {
  var lang = normalizeTargetLanguage_(targetLang);
  enriched.target_language = lang;
  enriched.original_ripple_warning = enriched.ripple_warning || '';
  enriched.original_known_outbreak_notice = enriched.known_outbreak_notice || '';

  if (lang === 'en') {
    return enriched;
  }

  if (enriched.ripple_warning) {
    enriched.ripple_warning = translateText(enriched.ripple_warning, lang, 'en').translated_text;
  }
  if (enriched.known_outbreak_notice) {
    enriched.known_outbreak_notice = translateText(enriched.known_outbreak_notice, lang, 'en').translated_text;
  }
  return enriched;
}

/**
 * Translates non-student messages (staff replies & system status updates) into targetLang
 * while preserving original_body for the student's "Show original" toggle.
 *
 * @param {Array<Object>} messages
 * @param {string} targetLang
 * @return {Array<Object>}
 */
function localizeMessagesForStudent_(messages, targetLang) {
  var lang = normalizeTargetLanguage_(targetLang);
  if (lang === 'en') {
    return messages;
  }

  var out = [];
  for (var i = 0; i < messages.length; i++) {
    var m = messages[i];
    var copy = {
      message_id: m.message_id,
      ticket_id: m.ticket_id,
      sender_role: m.sender_role,
      sender_id: m.sender_id,
      body: m.body,
      original_body: m.body,
      is_translated: false,
      translated_language: lang,
      created_at: m.created_at
    };

    if (String(m.sender_role || '').toUpperCase() !== 'STUDENT' && m.body) {
      var textToTranslate = String(m.body);
      // Make [STATUS] A -> B friendlier before translating
      var stMatch = textToTranslate.match(/^\[STATUS\]\s+(.+?)\s+->\s+([^(:]+?)(?:\s*\((.+)\))?$/);
      if (stMatch) {
        textToTranslate =
          'Status updated from ' +
          stMatch[1].trim() +
          ' to ' +
          stMatch[2].trim() +
          (stMatch[3] ? ' (' + stMatch[3].trim() + ')' : '');
      }
      var res = translateText(textToTranslate, lang, 'en');
      copy.body = res.translated_text;
      copy.is_translated = res.translated_text !== m.body;
    }

    out.push(copy);
  }
  return out;
}

/**
 * Action: getMyTickets (and student.myTickets alias)
 * Returns only tickets matching the student token's roll_no + registration_no.
 *
 * @param {string} token Student session token
 * @param {Object=} data { language? }
 * @return {Object} { student, tickets }
 */
function handleGetMyTickets_(token, data) {
  var studentSession = requireStudentSession(token);
  var allTickets = readTable(CONFIG.SHEETS.TICKETS);
  var deptMap = getDepartmentLookupMap_();
  var scopedTickets = [];
  var overrideLang = data && data.language ? normalizeTargetLanguage_(data.language) : '';

  for (var i = 0; i < allTickets.length; i++) {
    if (assertStudentOwnsTicket(studentSession, allTickets[i])) {
      var enriched = enrichTicket_(allTickets[i], deptMap);
      var targetLang =
        overrideLang && overrideLang !== 'en'
          ? overrideLang
          : normalizeTargetLanguage_(enriched.original_language);
      scopedTickets.push(localizeTicketForStudent_(enriched, targetLang));
    }
  }

  scopedTickets.sort(function (a, b) {
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  return {
    student: {
      roll_no: studentSession.roll_no,
      registration_no: studentSession.registration_no
    },
    tickets: scopedTickets
  };
}

/**
 * Resolves either a Staff/Admin session or a Student session from token.
 *
 * @param {string} token
 * @return {Object}
 */
function resolveViewerSession_(token) {
  if (!token || !String(token).trim()) {
    throw new Error('Unauthorized: authentication token is required.');
  }
  var clean = String(token).trim();

  // Signed student tokens contain a dot separator; staff tokens are 64-char hex
  if (clean.indexOf('.') !== -1) {
    return requireStudentSession(clean);
  }
  return requireRole(clean, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
}

/**
 * Action: getTicket
 * Returns a single ticket and its message thread.
 * Students may only view tickets matching their own roll_no + registration_no.
 *
 * @param {string} token Student or Staff/Admin token
 * @param {Object} data { ticket_id }
 * @return {Object} { ticket, messages }
 */
function handleGetTicket_(token, data) {
  var viewer = resolveViewerSession_(token);
  var ticketId = requireString_(data, 'ticket_id', { minLength: 4, maxLength: 40 }).toUpperCase();

  var allTickets = readTable(CONFIG.SHEETS.TICKETS);
  var matchedTicket = null;
  for (var i = 0; i < allTickets.length; i++) {
    if (String(allTickets[i].ticket_id || '').trim().toUpperCase() === ticketId) {
      matchedTicket = allTickets[i];
      break;
    }
  }

  if (!matchedTicket) {
    throw new Error('Ticket not found: ' + ticketId);
  }

  if (viewer.role === 'STUDENT' && !assertStudentOwnsTicket(viewer, matchedTicket)) {
    throw new Error('Forbidden: you can only view tickets matching your roll number and registration number.');
  }
  if (viewer.role === CONFIG.ROLES.STAFF) {
    assertStaffCanAccessTicket_(viewer, matchedTicket);
  }

  var deptMap = getDepartmentLookupMap_();
  var allMessages = readTable(CONFIG.SHEETS.MESSAGES);
  var ticketMessages = [];

  for (var m = 0; m < allMessages.length; m++) {
    if (String(allMessages[m].ticket_id || '').trim().toUpperCase() === ticketId) {
      ticketMessages.push(allMessages[m]);
    }
  }

  ticketMessages.sort(function (a, b) {
    return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
  });

  var enrichedTicket = enrichTicket_(matchedTicket, deptMap);
  var statusHistory = buildStatusHistory_(matchedTicket, ticketMessages);
  var outMessages = ticketMessages;

  if (viewer.role === 'STUDENT') {
    var overrideLang = data && data.language ? normalizeTargetLanguage_(data.language) : '';
    var ticketLang = normalizeTargetLanguage_(enrichedTicket.original_language);
    var targetLang = overrideLang && overrideLang !== 'en' ? overrideLang : ticketLang;
    enrichedTicket = localizeTicketForStudent_(enrichedTicket, targetLang);
    outMessages = localizeMessagesForStudent_(ticketMessages, targetLang);
  }

  return {
    ticket: enrichedTicket,
    messages: outMessages,
    status_history: statusHistory,
    departments: getDepartmentsCached_(),
    feedback: typeof getFeedbackForTicket_ === 'function' ? getFeedbackForTicket_(ticketId) : null
  };
}

/**
 * Finds a single ticket row by ticket_id (case-insensitive).
 *
 * @param {string} ticketId
 * @return {Object}
 */
function findTicketById_(ticketId) {
  var normalizedId = String(ticketId || '').trim().toUpperCase();
  var allTickets = readTable(CONFIG.SHEETS.TICKETS);
  for (var i = 0; i < allTickets.length; i++) {
    if (String(allTickets[i].ticket_id || '').trim().toUpperCase() === normalizedId) {
      return allTickets[i];
    }
  }
  throw new Error('Ticket not found: ' + normalizedId);
}

/**
 * Ensures STAFF users only act on tickets assigned to their own department.
 * ADMIN users can access all departments.
 *
 * @param {Object} session
 * @param {Object} ticket
 */
function assertStaffCanAccessTicket_(session, ticket) {
  if (session.role === CONFIG.ROLES.ADMIN || String(session.department_id || '').trim() === 'ALL') {
    return;
  }
  if (String(ticket.department_id || '').trim() !== String(session.department_id || '').trim()) {
    throw new Error('Forbidden: ticket is assigned to another department.');
  }
}

/**
 * Builds chronological status transition history from ticket creation and [STATUS] messages.
 *
 * @param {Object} ticket
 * @param {Array<Object>} ticketMessages
 * @return {Array<Object>}
 */
function buildStatusHistory_(ticket, ticketMessages) {
  var history = [
    {
      status: 'Received',
      timestamp: ticket.created_at,
      actor: ticket.roll_no,
      note: 'Ticket submitted'
    }
  ];

  for (var i = 0; i < ticketMessages.length; i++) {
    var msg = ticketMessages[i];
    if (String(msg.sender_role || '').toUpperCase() !== 'SYSTEM') {
      continue;
    }
    var body = String(msg.body || '');
    var statusMatch = body.match(/^\[STATUS\]\s+(.+?)\s+->\s+([^(:]+?)(?:\s*\((.+)\))?$/);
    if (statusMatch) {
      history.push({
        status: statusMatch[2].trim(),
        from_status: statusMatch[1].trim(),
        timestamp: msg.created_at,
        actor: msg.sender_id,
        note: statusMatch[3] ? statusMatch[3].trim() : ''
      });
    }
  }

  return history;
}

/**
 * Action: getStaffQueue
 * Lists tickets for the staff member's department (or all departments for ADMIN),
 * sorted by urgency_score descending (highest first).
 *
 * @param {string} token Staff/Admin token
 * @param {Object=} data { status, category, department_id, search }
 * @return {Object}
 */
function handleGetStaffQueue_(token, data) {
  var session = requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  var filters = data || {};
  var statusFilter = filters.status ? String(filters.status).trim() : 'open';
  var categoryFilter = filters.category ? String(filters.category).trim() : '';
  var deptFilter = filters.department_id ? String(filters.department_id).trim() : '';
  var search = filters.search ? String(filters.search).trim().toLowerCase() : '';

  var allTickets = readTable(CONFIG.SHEETS.TICKETS);
  var deptMap = getDepartmentLookupMap_();
  var filtered = [];

  for (var i = 0; i < allTickets.length; i++) {
    var t = allTickets[i];
    var ticketDept = String(t.department_id || '').trim();

    var canViewAllDepts = session.role === CONFIG.ROLES.ADMIN || String(session.department_id || '').trim() === 'ALL';
    if (!canViewAllDepts && ticketDept !== session.department_id) {
      continue;
    }
    if (canViewAllDepts && deptFilter && ticketDept !== deptFilter) {
      continue;
    }

    var ticketStatus = String(t.status || 'Received').trim();
    if (statusFilter === 'open') {
      if (ticketStatus === 'Resolved') {
        continue;
      }
    } else if (statusFilter && statusFilter !== 'all') {
      if (ticketStatus !== statusFilter) {
        continue;
      }
    }

    if (categoryFilter && String(t.category || '').trim() !== categoryFilter) {
      continue;
    }

    if (search) {
      var haystack = [
        t.ticket_id,
        t.roll_no,
        t.registration_no,
        t.summary,
        t.english_text,
        t.text,
        t.category
      ]
        .join(' ')
        .toLowerCase();
      if (haystack.indexOf(search) === -1) {
        continue;
      }
    }

    filtered.push(enrichTicket_(t, deptMap));
  }

  filtered.sort(function (a, b) {
    var scoreDiff = (Number(b.urgency_score) || 0) - (Number(a.urgency_score) || 0);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
  });

  return {
    tickets: filtered,
    departments: getDepartmentsCached_(),
    viewer: {
      email: session.email,
      role: session.role,
      department_id: session.department_id
    }
  };
}

/**
 * Action: replyToTicket (Staff/Admin)
 * Adds a staff reply to Messages and notifies the student.
 *
 * @param {string} token Staff/Admin token
 * @param {Object} data { ticket_id, body }
 * @return {Object}
 */
function handleReplyToTicket_(token, data) {
  var session = requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  var ticketId = requireString_(data, 'ticket_id', { minLength: 4, maxLength: 40 }).toUpperCase();
  var body = requireString_(data, 'body', { minLength: 1, maxLength: 2000 });

  var ticket = findTicketById_(ticketId);
  assertStaffCanAccessTicket_(session, ticket);

  var nowIso = new Date().toISOString();
  var message = {
    message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    ticket_id: ticket.ticket_id,
    sender_role: session.role,
    sender_id: session.email,
    body: body,
    created_at: nowIso
  };
  appendRow(CONFIG.SHEETS.MESSAGES, message);
  updateRow(CONFIG.SHEETS.TICKETS, 'ticket_id', ticket.ticket_id, { updated_at: nowIso });

  var notification = createNotification_({
    recipient_role: 'STUDENT',
    recipient_id: buildStudentRecipientId_(ticket.roll_no, ticket.registration_no),
    ticket_id: ticket.ticket_id,
    type: 'staff_reply',
    title: 'New reply on ' + ticket.ticket_id,
    body: body.slice(0, 140)
  });

  return {
    message: message,
    notification: notification
  };
}

/**
 * Action: addMessage (Student)
 * Adds a student reply to Messages (scoped by roll_no + registration_no) and notifies staff.
 *
 * @param {string} token Student token
 * @param {Object} data { ticket_id, body }
 * @return {Object}
 */
function handleAddMessage_(token, data) {
  var studentSession = requireStudentSession(token);
  var ticketId = requireString_(data, 'ticket_id', { minLength: 4, maxLength: 40 }).toUpperCase();
  var body = requireString_(data, 'body', { minLength: 1, maxLength: 2000 });

  var ticket = findTicketById_(ticketId);
  if (!assertStudentOwnsTicket(studentSession, ticket)) {
    throw new Error('Forbidden: you can only reply to tickets matching your roll number and registration number.');
  }

  var nowIso = new Date().toISOString();
  var message = {
    message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    ticket_id: ticket.ticket_id,
    sender_role: 'STUDENT',
    sender_id: studentSession.roll_no,
    body: body,
    created_at: nowIso
  };
  appendRow(CONFIG.SHEETS.MESSAGES, message);
  updateRow(CONFIG.SHEETS.TICKETS, 'ticket_id', ticket.ticket_id, { updated_at: nowIso });

  createNotification_({
    recipient_role: 'STAFF',
    recipient_id: ticket.department_id,
    ticket_id: ticket.ticket_id,
    type: 'student_reply',
    title: 'Student replied on ' + ticket.ticket_id,
    body: body.slice(0, 140)
  });

  return { message: message };
}

/**
 * Action: updateStatus (Staff/Admin)
 * Updates ticket status (Received, Assigned, In Progress, Resolved), appends a status history
 * entry in Messages, and sends an in-app notification to the student.
 *
 * @param {string} token Staff/Admin token
 * @param {Object} data { ticket_id, status, note? }
 * @return {Object}
 */
function handleUpdateStatus_(token, data) {
  var session = requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  var ticketId = requireString_(data, 'ticket_id', { minLength: 4, maxLength: 40 }).toUpperCase();
  var newStatus = requireOneOf_(
    requireString_(data, 'status', { minLength: 3, maxLength: 30 }),
    CONFIG.TICKET_STATUSES,
    'status'
  );
  var note = data.note ? String(data.note).trim().slice(0, 300) : '';

  var ticket = findTicketById_(ticketId);
  assertStaffCanAccessTicket_(session, ticket);

  var oldStatus = String(ticket.status || 'Received').trim();
  var nowIso = new Date().toISOString();
  var urgency = calculateUrgency({
    category: ticket.category,
    status: newStatus,
    created_at: ticket.created_at
  });

  ensureColumn_(CONFIG.SHEETS.TICKETS, 'urgency_reason');
  updateRow(CONFIG.SHEETS.TICKETS, 'ticket_id', ticket.ticket_id, {
    status: newStatus,
    urgency_score: urgency.urgency_score,
    urgency_level: urgency.urgency_level,
    urgency_reason: urgency.urgency_reason,
    updated_at: nowIso
  });

  var historyText = '[STATUS] ' + oldStatus + ' -> ' + newStatus + (note ? ' (' + note + ')' : '');
  appendRow(CONFIG.SHEETS.MESSAGES, {
    message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    ticket_id: ticket.ticket_id,
    sender_role: 'SYSTEM',
    sender_id: session.email,
    body: historyText,
    created_at: nowIso
  });

  createNotification_({
    recipient_role: 'STUDENT',
    recipient_id: buildStudentRecipientId_(ticket.roll_no, ticket.registration_no),
    ticket_id: ticket.ticket_id,
    type: 'status_change',
    title: ticket.ticket_id + ' is now ' + newStatus,
    body: 'Status updated from ' + oldStatus + ' to ' + newStatus + (note ? ': ' + note : '')
  });

  return {
    ticket_id: ticket.ticket_id,
    old_status: oldStatus,
    status: newStatus,
    updated_at: nowIso
  };
}

/**
 * Action: reassignTicket (Staff/Admin)
 * Moves a ticket to a new department, records the correction in CorrectionExamples
 * (used as few-shot hints by Classifier.gs), logs a system message, and notifies parties.
 *
 * @param {string} token Staff/Admin token
 * @param {Object} data { ticket_id, department_id, category? }
 * @return {Object}
 */
function handleReassignTicket_(token, data) {
  var session = requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  var ticketId = requireString_(data, 'ticket_id', { minLength: 4, maxLength: 40 }).toUpperCase();
  var newDeptId = requireString_(data, 'department_id', { minLength: 2, maxLength: 40 });

  var ticket = findTicketById_(ticketId);
  assertStaffCanAccessTicket_(session, ticket);

  var departments = getDepartmentsCached_();
  var targetDept = null;
  for (var d = 0; d < departments.length; d++) {
    if (String(departments[d].department_id) === newDeptId) {
      targetDept = departments[d];
      break;
    }
  }
  if (!targetDept) {
    throw new Error('Unknown department_id: ' + newDeptId);
  }

  var correctedCategory = ticket.category;
  if (data.category) {
    correctedCategory = requireOneOf_(String(data.category).trim(), CONFIG.CATEGORIES, 'category');
  } else {
    var deptCats = String(targetDept.categories || '').split(',').map(function (c) { return c.trim(); }).filter(Boolean);
    if (deptCats.length > 0 && deptCats.indexOf(ticket.category) === -1) {
      correctedCategory = deptCats[0];
    }
  }

  var nowIso = new Date().toISOString();
  var oldDeptId = String(ticket.department_id || '').trim();
  var nextStatus = String(ticket.status || 'Received') === 'Received' ? 'Assigned' : ticket.status;

  // Save correction example for future classifier few-shot hints
  appendRow(CONFIG.SHEETS.CORRECTION_EXAMPLES, {
    example_id: 'COR-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    ticket_id: ticket.ticket_id,
    text: ticket.english_text || ticket.text,
    predicted_category: ticket.category,
    corrected_category: correctedCategory,
    predicted_department_id: oldDeptId,
    corrected_department_id: newDeptId,
    corrected_by: session.email,
    created_at: nowIso
  });

  try {
    CacheService.getScriptCache().remove('CORRECTION_EXAMPLES_HINTS');
  } catch (e) {
    // Best-effort cache invalidation
  }

  var urgency = calculateUrgency({
    category: correctedCategory,
    status: nextStatus,
    created_at: ticket.created_at
  });
  var rippleWarning = buildWarning({
    category: correctedCategory,
    department_id: newDeptId,
    department: targetDept.name
  });

  ensureColumn_(CONFIG.SHEETS.TICKETS, 'urgency_reason');
  updateRow(CONFIG.SHEETS.TICKETS, 'ticket_id', ticket.ticket_id, {
    department_id: newDeptId,
    category: correctedCategory,
    status: nextStatus,
    urgency_score: urgency.urgency_score,
    urgency_level: urgency.urgency_level,
    urgency_reason: urgency.urgency_reason,
    ripple_warning: rippleWarning,
    updated_at: nowIso
  });

  appendRow(CONFIG.SHEETS.MESSAGES, {
    message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    ticket_id: ticket.ticket_id,
    sender_role: 'SYSTEM',
    sender_id: session.email,
    body: '[REASSIGN] ' + oldDeptId + ' -> ' + newDeptId + ' (category: ' + correctedCategory + ')',
    created_at: nowIso
  });

  if (nextStatus !== ticket.status) {
    appendRow(CONFIG.SHEETS.MESSAGES, {
      message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
      ticket_id: ticket.ticket_id,
      sender_role: 'SYSTEM',
      sender_id: session.email,
      body: '[STATUS] ' + ticket.status + ' -> ' + nextStatus + ' (Reassigned to ' + targetDept.name + ')',
      created_at: nowIso
    });
  }

  createNotification_({
    recipient_role: 'STUDENT',
    recipient_id: buildStudentRecipientId_(ticket.roll_no, ticket.registration_no),
    ticket_id: ticket.ticket_id,
    type: 'reassigned',
    title: ticket.ticket_id + ' routed to ' + targetDept.name,
    body: 'Your ticket was reassigned to ' + targetDept.name + '.'
  });

  createNotification_({
    recipient_role: 'STAFF',
    recipient_id: newDeptId,
    ticket_id: ticket.ticket_id,
    type: 'reassigned',
    title: 'Reassigned ticket ' + ticket.ticket_id,
    body: 'Ticket transferred from ' + oldDeptId + ' to ' + targetDept.name + '.'
  });

  return {
    ticket_id: ticket.ticket_id,
    department_id: newDeptId,
    department: targetDept.name,
    category: correctedCategory,
    status: nextStatus,
    updated_at: nowIso
  };
}
