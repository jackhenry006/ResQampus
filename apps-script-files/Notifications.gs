/**
 * Notifications.gs
 * In-app notification helpers for students and staff/admin, using batch sheet I/O.
 */

/**
 * Builds the canonical student recipient ID from roll_no + registration_no.
 *
 * @param {string} rollNo
 * @param {string} registrationNo
 * @return {string}
 */
function buildStudentRecipientId_(rollNo, registrationNo) {
  return String(rollNo || '').trim().toUpperCase() + '::' + String(registrationNo || '').trim().toUpperCase();
}

/**
 * Appends a notification row to the Notifications sheet.
 *
 * @param {Object} params { recipient_role, recipient_id, ticket_id, type, title, body }
 * @return {Object}
 */
function createNotification_(params) {
  var row = {
    notification_id: 'NTF-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    recipient_role: String(params.recipient_role || 'STUDENT'),
    recipient_id: String(params.recipient_id || ''),
    ticket_id: String(params.ticket_id || ''),
    type: String(params.type || 'info'),
    title: String(params.title || ''),
    body: String(params.body || ''),
    is_read: false,
    created_at: new Date().toISOString()
  };
  return appendRow(CONFIG.SHEETS.NOTIFICATIONS, row);
}

/**
 * Checks whether a notification row belongs to the resolved viewer session.
 *
 * @param {Object} ntf
 * @param {Object} viewer
 * @return {boolean}
 */
function notificationMatchesViewer_(ntf, viewer) {
  var recRole = String(ntf.recipient_role || '').trim().toUpperCase();
  var recId = String(ntf.recipient_id || '').trim().toUpperCase();

  if (viewer.role === 'STUDENT') {
    var expectedStudentId = buildStudentRecipientId_(viewer.roll_no, viewer.registration_no);
    return recRole === 'STUDENT' && recId === expectedStudentId;
  }

  if (viewer.role === CONFIG.ROLES.ADMIN) {
    return recRole === 'STAFF' || recRole === 'ADMIN';
  }

  // STAFF sees notifications targeted at their department or ALL (or all staff alerts when assigned to ALL)
  var viewerDept = String(viewer.department_id || '').trim().toUpperCase();
  return recRole === 'STAFF' && (viewerDept === 'ALL' || recId === viewerDept || recId === 'ALL');
}

/**
 * Action: getNotifications
 * Returns recent notifications (newest first) and unread count for the active student or staff token.
 *
 * @param {string} token
 * @return {Object} { notifications, unread_count }
 */
function handleGetNotifications_(token) {
  var viewer = resolveViewerSession_(token);
  var rows = readTable(CONFIG.SHEETS.NOTIFICATIONS);
  var matched = [];
  var unreadCount = 0;

  for (var i = 0; i < rows.length; i++) {
    if (notificationMatchesViewer_(rows[i], viewer)) {
      var isRead = rows[i].is_read === true || String(rows[i].is_read).toLowerCase() === 'true';
      if (!isRead) {
        unreadCount++;
      }
      matched.push({
        notification_id: rows[i].notification_id,
        ticket_id: rows[i].ticket_id,
        type: rows[i].type,
        title: rows[i].title,
        body: rows[i].body,
        is_read: isRead,
        created_at: rows[i].created_at
      });
    }
  }

  matched.sort(function (a, b) {
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  return {
    notifications: matched.slice(0, 30),
    unread_count: unreadCount
  };
}

/**
 * Action: markNotificationsRead
 * Batch-marks matching notifications (all or specific notification_ids) as read.
 *
 * @param {string} token
 * @param {Object=} data { notification_ids?: Array<string> }
 * @return {Object} { marked_count }
 */
function handleMarkNotificationsRead_(token, data) {
  var viewer = resolveViewerSession_(token);
  var filterIds = null;
  if (data && Array.isArray(data.notification_ids) && data.notification_ids.length > 0) {
    filterIds = {};
    for (var f = 0; f < data.notification_ids.length; f++) {
      filterIds[String(data.notification_ids[f]).trim()] = true;
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet(CONFIG.SHEETS.NOTIFICATIONS);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow <= 1 || lastCol === 0) {
      return { marked_count: 0 };
    }

    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0];
    var colIdx = {};
    for (var c = 0; c < headers.length; c++) {
      colIdx[String(headers[c]).trim()] = c;
    }

    var changed = false;
    var markedCount = 0;

    for (var r = 1; r < values.length; r++) {
      var row = values[r];
      var ntfObj = {
        notification_id: row[colIdx.notification_id],
        recipient_role: row[colIdx.recipient_role],
        recipient_id: row[colIdx.recipient_id],
        is_read: row[colIdx.is_read]
      };

      if (!notificationMatchesViewer_(ntfObj, viewer)) {
        continue;
      }
      if (filterIds && !filterIds[String(ntfObj.notification_id)]) {
        continue;
      }
      var alreadyRead = ntfObj.is_read === true || String(ntfObj.is_read).toLowerCase() === 'true';
      if (!alreadyRead) {
        values[r][colIdx.is_read] = true;
        changed = true;
        markedCount++;
      }
    }

    if (changed) {
      sheet.getRange(2, 1, values.length - 1, lastCol).setValues(values.slice(1));
    }

    return { marked_count: markedCount };
  } finally {
    lock.releaseLock();
  }
}
