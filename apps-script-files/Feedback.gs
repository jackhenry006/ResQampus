/**
 * Feedback.gs
 * Student resolution feedback (1-5 stars, one per ticket), automatic reopen +
 * Staff/Admin alerting on low ratings (1 or 2 stars), and department rating stats.
 */

/**
 * Finds existing feedback for a ticket_id, or returns null.
 *
 * @param {string} ticketId
 * @return {Object|null}
 */
function getFeedbackForTicket_(ticketId) {
  var normalized = String(ticketId || '').trim().toUpperCase();
  if (!normalized) return null;

  var rows = readTable(CONFIG.SHEETS.FEEDBACK);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].ticket_id || '').trim().toUpperCase() === normalized) {
      return {
        feedback_id: rows[i].feedback_id,
        ticket_id: rows[i].ticket_id,
        rating: Number(rows[i].rating) || 0,
        comment: String(rows[i].comment || ''),
        helpful: rows[i].helpful === true || String(rows[i].helpful).toLowerCase() === 'true',
        created_at: rows[i].created_at
      };
    }
  }
  return null;
}

/**
 * Pure helper determining feedback outcome (reopen on rating 1 or 2).
 *
 * @param {number} rating 1..5
 * @return {{ valid: boolean, shouldReopen: boolean, helpful: boolean }}
 */
function evaluateFeedbackOutcome_(rating) {
  var num = Number(rating);
  if (!isFinite(num) || Math.floor(num) !== num || num < 1 || num > 5) {
    return { valid: false, shouldReopen: false, helpful: false };
  }
  return {
    valid: true,
    shouldReopen: num <= 2,
    helpful: num >= 3
  };
}

/**
 * Action: submitFeedback (Student)
 * Saves 1-5 star rating and optional comment to Feedback (one per ticket).
 * Ratings 1 or 2 automatically reopen the ticket to "In Progress", add a system
 * message, notify department staff, and flag the ticket for Admin.
 *
 * @param {string} token Student session token
 * @param {Object} data { ticket_id, rating, comment? }
 * @return {Object} { feedback, reopened, status }
 */
function handleSubmitFeedback_(token, data) {
  var studentSession = requireStudentSession(token);
  var ticketId = requireString_(data, 'ticket_id', { minLength: 4, maxLength: 40 }).toUpperCase();
  var ratingNum = Number(data && data.rating);
  var outcome = evaluateFeedbackOutcome_(ratingNum);
  if (!outcome.valid) {
    throw new Error('Rating must be a whole number between 1 and 5.');
  }

  var comment = data && data.comment ? String(data.comment).trim().slice(0, 1000) : '';

  var ticket = findTicketById_(ticketId);
  if (!assertStudentOwnsTicket(studentSession, ticket)) {
    throw new Error('Forbidden: you can only rate tickets matching your roll number and registration number.');
  }
  if (String(ticket.status || '').trim() !== 'Resolved') {
    throw new Error('Feedback can only be submitted once the ticket status is Resolved.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var feedbackRecord;
  try {
    if (getFeedbackForTicket_(ticket.ticket_id)) {
      throw new Error('Feedback has already been submitted for ticket ' + ticket.ticket_id + '.');
    }

    var nowIso = new Date().toISOString();
    feedbackRecord = {
      feedback_id: 'FBK-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
      ticket_id: ticket.ticket_id,
      rating: ratingNum,
      comment: comment,
      helpful: outcome.helpful,
      created_at: nowIso
    };
    appendRow(CONFIG.SHEETS.FEEDBACK, feedbackRecord);
  } finally {
    lock.releaseLock();
  }

  var nextStatus = 'Resolved';
  if (outcome.shouldReopen) {
    nextStatus = 'In Progress';
    var nowReopenIso = new Date().toISOString();
    var urgency = calculateUrgency({
      category: ticket.category,
      status: nextStatus,
      created_at: ticket.created_at
    });
    var deptMap = getDepartmentLookupMap_();
    var deptName = (deptMap[ticket.department_id] && deptMap[ticket.department_id].name) || ticket.department_id;

    ensureColumn_(CONFIG.SHEETS.TICKETS, 'urgency_reason');
    updateRow(CONFIG.SHEETS.TICKETS, 'ticket_id', ticket.ticket_id, {
      status: nextStatus,
      urgency_score: urgency.urgency_score,
      urgency_level: urgency.urgency_level,
      urgency_reason: urgency.urgency_reason,
      updated_at: nowReopenIso
    });

    appendRow(CONFIG.SHEETS.MESSAGES, {
      message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
      ticket_id: ticket.ticket_id,
      sender_role: 'SYSTEM',
      sender_id: studentSession.roll_no,
      body:
        '[STATUS] Resolved -> In Progress (Reopened after ' +
        ratingNum +
        '-star student feedback' +
        (comment ? ': ' + comment : '') +
        ')',
      created_at: nowReopenIso
    });

    appendRows(CONFIG.SHEETS.NOTIFICATIONS, [
      {
        notification_id: 'NTF-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
        recipient_role: 'STAFF',
        recipient_id: ticket.department_id,
        ticket_id: ticket.ticket_id,
        type: 'low_rating_reopen',
        title: 'Reopened (' + ratingNum + '★ feedback): ' + ticket.ticket_id,
        body: comment || 'Student rated resolution ' + ratingNum + '/5. Ticket reopened to In Progress.',
        is_read: false,
        created_at: nowReopenIso
      },
      {
        notification_id: 'NTF-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
        recipient_role: 'ADMIN',
        recipient_id: 'ALL',
        ticket_id: ticket.ticket_id,
        type: 'low_rating_flag',
        title: 'Low-rating flag (' + ratingNum + '★): ' + ticket.ticket_id,
        body: deptName + (comment ? ' — ' + comment : ' — Student rated resolution ' + ratingNum + '/5.'),
        is_read: false,
        created_at: nowReopenIso
      }
    ]);
  }

  return {
    feedback: feedbackRecord,
    reopened: outcome.shouldReopen,
    status: nextStatus
  };
}

/**
 * Pure aggregation helper computing average rating per department and low-rated items.
 * Used by both getLowRatedTickets / analytics and unit tests.
 *
 * @param {Array<Object>} feedbackRows
 * @param {Array<Object>} ticketRows
 * @param {Array<Object>} departments
 * @return {{ department_ratings: Array<Object>, low_rated_tickets: Array<Object>, overall_average_rating: number, total_feedback: number }}
 */
function computeFeedbackAnalytics_(feedbackRows, ticketRows, departments) {
  var ticketMap = {};
  for (var t = 0; t < ticketRows.length; t++) {
    ticketMap[String(ticketRows[t].ticket_id || '').trim().toUpperCase()] = ticketRows[t];
  }

  var deptStats = {};
  for (var d = 0; d < departments.length; d++) {
    var dept = departments[d];
    deptStats[String(dept.department_id)] = {
      department_id: String(dept.department_id),
      department: String(dept.name || dept.department_id),
      rating_sum: 0,
      rating_count: 0,
      low_rating_count: 0,
      average_rating: 0
    };
  }

  var lowRated = [];
  var totalSum = 0;
  var totalCount = 0;

  for (var f = 0; f < feedbackRows.length; f++) {
    var fb = feedbackRows[f];
    var rating = Number(fb.rating) || 0;
    if (rating < 1 || rating > 5) continue;

    var tk = ticketMap[String(fb.ticket_id || '').trim().toUpperCase()] || {};
    var deptId = String(tk.department_id || 'UNKNOWN');

    if (!deptStats[deptId]) {
      deptStats[deptId] = {
        department_id: deptId,
        department: deptId,
        rating_sum: 0,
        rating_count: 0,
        low_rating_count: 0,
        average_rating: 0
      };
    }

    deptStats[deptId].rating_sum += rating;
    deptStats[deptId].rating_count += 1;
    if (rating <= 2) {
      deptStats[deptId].low_rating_count += 1;
      lowRated.push({
        feedback_id: fb.feedback_id,
        ticket_id: fb.ticket_id,
        rating: rating,
        comment: String(fb.comment || ''),
        created_at: fb.created_at,
        department_id: deptId,
        department: deptStats[deptId].department,
        category: tk.category || '',
        status: tk.status || '',
        roll_no: tk.roll_no || '',
        summary: tk.summary || tk.english_text || tk.text || ''
      });
    }

    totalSum += rating;
    totalCount += 1;
  }

  var departmentRatings = [];
  var keys = Object.keys(deptStats);
  for (var k = 0; k < keys.length; k++) {
    var item = deptStats[keys[k]];
    item.average_rating =
      item.rating_count > 0 ? Number((item.rating_sum / item.rating_count).toFixed(2)) : 0;
    delete item.rating_sum;
    departmentRatings.push(item);
  }

  lowRated.sort(function (a, b) {
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  return {
    department_ratings: departmentRatings,
    low_rated_tickets: lowRated,
    overall_average_rating: totalCount > 0 ? Number((totalSum / totalCount).toFixed(2)) : 0,
    total_feedback: totalCount
  };
}

/**
 * Helper prepared for analytics (Task 12) and Admin console: returns average rating per department.
 *
 * @return {Object}
 */
function getDepartmentRatingStats() {
  var feedbackRows = readTable(CONFIG.SHEETS.FEEDBACK);
  var ticketRows = readTable(CONFIG.SHEETS.TICKETS);
  var departments = getDepartmentsCached_();
  return computeFeedbackAnalytics_(feedbackRows, ticketRows, departments);
}

/**
 * Action: getLowRatedTickets (ADMIN)
 * Returns low-rated (1-2 star) tickets plus average rating per department.
 */
function handleGetLowRatedTickets_(token) {
  requireRole(token, [CONFIG.ROLES.ADMIN]);
  return getDepartmentRatingStats();
}
