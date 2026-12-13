/**
 * OutbreakDetector.gs
 * Keyword-fingerprint outbreak detection, clustering within a sliding time window,
 * Incident creation & auto-linking, and batch "Resolve all" support.
 * Uses LockService and batch Sheet reads/writes to prevent duplicate incidents.
 */

var STOP_WORDS_ = {
  a: 1, an: 1, the: 1, is: 1, am: 1, are: 1, was: 1, were: 1, be: 1, been: 1,
  being: 1, to: 1, of: 1, in: 1, on: 1, at: 1, for: 1, by: 1, with: 1, from: 1,
  and: 1, or: 1, but: 1, not: 1, no: 1, if: 1, so: 1, as: 1, it: 1, its: 1,
  this: 1, that: 1, these: 1, those: 1, my: 1, our: 1, your: 1, i: 1, me: 1, we: 1,
  you: 1, they: 1, he: 1, she: 1, have: 1, has: 1, had: 1, do: 1, does: 1, did: 1,
  can: 1, could: 1, will: 1, would: 1, should: 1, may: 1, might: 1, cannot: 1,
  cant: 1, unable: 1, able: 1, still: 1, even: 1, though: 1, very: 1, much: 1,
  more: 1, please: 1, help: 1, sir: 1, madam: 1, hello: 1, hi: 1, today: 1,
  yesterday: 1, now: 1, just: 1, keep: 1, keeps: 1, get: 1, getting: 1, got: 1,
  give: 1, giving: 1, show: 1, shows: 1, showing: 1, page: 1, when: 1, try: 1,
  trying: 1, tried: 1, issue: 1, problem: 1
};

/**
 * Applies lightweight suffix stemming to a lowercase alphanumeric word.
 *
 * @param {string} word
 * @return {string}
 */
function lightStem_(word) {
  if (word.length <= 4) return word;
  if (word.length > 5 && word.slice(-3) === 'ies') return word.slice(0, -3) + 'y';
  if (word.length > 5 && word.slice(-3) === 'ing') return word.slice(0, -3);
  if (word.length > 4 && word.slice(-2) === 'ed') return word.slice(0, -2);
  if (word.length > 4 && word.slice(-2) === 'es') return word.slice(0, -2);
  if (word.length > 4 && word.slice(-1) === 's' && word.slice(-2) !== 'ss') {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * Generates a normalized, sorted keyword fingerprint from English text:
 * lowercase, punctuation stripped, stop words removed, lightly stemmed.
 *
 * @param {string} englishText
 * @return {string} Comma-separated normalized tokens
 */
function createFingerprint(englishText) {
  var raw = String(englishText || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/);

  var seen = {};
  var tokens = [];
  for (var i = 0; i < raw.length; i++) {
    var w = raw[i].trim();
    if (w.length < 2 || STOP_WORDS_[w]) {
      continue;
    }
    var stemmed = lightStem_(w);
    if (stemmed.length < 2 || STOP_WORDS_[stemmed] || seen[stemmed]) {
      continue;
    }
    seen[stemmed] = true;
    tokens.push(stemmed);
  }

  tokens.sort();
  return tokens.join(',');
}

/**
 * Computes Jaccard keyword overlap (0.0 to 1.0) between two fingerprints.
 *
 * @param {string} fpA
 * @param {string} fpB
 * @return {number}
 */
function calculateKeywordOverlap(fpA, fpB) {
  var listA = String(fpA || '').split(',').filter(Boolean);
  var listB = String(fpB || '').split(',').filter(Boolean);
  if (listA.length === 0 || listB.length === 0) {
    return 0;
  }

  var setA = {};
  for (var i = 0; i < listA.length; i++) {
    setA[listA[i]] = true;
  }

  var intersection = 0;
  var unionMap = {};
  for (var a = 0; a < listA.length; a++) {
    unionMap[listA[a]] = true;
  }
  for (var b = 0; b < listB.length; b++) {
    var tok = listB[b];
    if (setA[tok]) {
      intersection++;
    }
    unionMap[tok] = true;
  }

  var unionCount = Object.keys(unionMap).length;
  return unionCount === 0 ? 0 : intersection / unionCount;
}

/**
 * Returns true if two tickets share the exact same category and exceed SIMILARITY_THRESHOLD.
 *
 * @param {string} catA
 * @param {string} fpA
 * @param {string} catB
 * @param {string} fpB
 * @return {boolean}
 */
function isSimilarTicket_(catA, fpA, catB, fpB) {
  if (String(catA || '').trim() !== String(catB || '').trim()) {
    return false;
  }
  var threshold = (CONFIG.OUTBREAK_DEFAULTS && CONFIG.OUTBREAK_DEFAULTS.SIMILARITY_THRESHOLD) || 0.35;
  return calculateKeywordOverlap(fpA, fpB) >= threshold;
}

/**
 * Reads outbreak_threshold and outbreak_window_minutes from Settings (with Config defaults).
 *
 * @return {{ threshold: number, windowMinutes: number }}
 */
function getOutbreakSettings_() {
  var threshold = CONFIG.OUTBREAK_DEFAULTS.THRESHOLD || 15;
  var windowMinutes = CONFIG.OUTBREAK_DEFAULTS.WINDOW_MINUTES || 60;

  try {
    var rows = readTable(CONFIG.SHEETS.SETTINGS);
    for (var i = 0; i < rows.length; i++) {
      var k = String(rows[i].key || '').trim();
      var v = Number(rows[i].value);
      if (k === 'outbreak_threshold' && !isNaN(v) && v >= 2) {
        threshold = Math.floor(v);
      } else if (k === 'outbreak_window_minutes' && !isNaN(v) && v >= 5) {
        windowMinutes = Math.floor(v);
      }
    }
  } catch (err) {
    // Use Config defaults if Settings sheet unavailable
  }

  return { threshold: threshold, windowMinutes: windowMinutes };
}

/**
 * Routes an outbreak incident to the right department.
 * Portal and payment gateway outages route to IT (DEPT-IT).
 *
 * @param {string} category
 * @param {string} fingerprint
 * @return {{ department_id: string, department: string }}
 */
function routeIncidentDepartment_(category, fingerprint) {
  var fpLower = String(fingerprint || '').toLowerCase();
  if (
    category === 'portal_issue' ||
    /\b(portal|gateway|login|server|wifi|lms|moodle|500|502|503|timeout)\b/.test(fpLower)
  ) {
    return { department_id: 'DEPT-IT', department: 'IT' };
  }
  var mapped = mapCategoryToDepartment(category);
  return { department_id: mapped.department_id, department: mapped.department };
}

/**
 * Builds a concise incident title from category and top fingerprint keywords.
 *
 * @param {string} category
 * @param {string} fingerprint
 * @return {string}
 */
function buildIncidentTitle_(category, fingerprint) {
  var words = String(fingerprint || '').split(',').filter(Boolean).slice(0, 4);
  var catLabel = String(category || 'other').replace(/_/g, ' ');
  return words.length > 0
    ? 'Outbreak (' + catLabel + '): ' + words.join(' / ')
    : 'Outbreak (' + catLabel + ')';
}

/**
 * Generates next INC-0001 ID from existing Incidents rows.
 *
 * @param {Array<Object>} existingIncidents
 * @return {string}
 */
function nextIncidentId_(existingIncidents) {
  var maxNum = 0;
  for (var i = 0; i < existingIncidents.length; i++) {
    var m = String(existingIncidents[i].incident_id || '').match(/^INC-(\d+)$/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  var next = String(maxNum + 1);
  while (next.length < 4) next = '0' + next;
  return 'INC-' + next;
}

/**
 * Core outbreak detection logic operating on in-memory ticket/incident arrays.
 * Extracted cleanly so both sheet-backed detectOutbreaks() and unit tests in Tests.gs share it.
 *
 * @param {Array<Object>} tickets
 * @param {Array<Object>} incidents
 * @param {Object=} options { threshold, windowMinutes, nowMs }
 * @return {Object} { newIncidents, updatedIncidents, linkedTicketIndices, totalNewIncidents, totalAutoLinked }
 */
function runOutbreakClustering_(tickets, incidents, options) {
  var opts = options || {};
  var threshold = Number(opts.threshold) || CONFIG.OUTBREAK_DEFAULTS.THRESHOLD || 15;
  var windowMinutes = Number(opts.windowMinutes) || CONFIG.OUTBREAK_DEFAULTS.WINDOW_MINUTES || 60;
  var nowMs = opts.nowMs !== undefined ? opts.nowMs : Date.now();
  var windowStartMs = nowMs - windowMinutes * 60 * 1000;

  // Build representative fingerprints for existing open incidents from linked tickets
  var openIncidentMap = {};
  var openIncidents = [];
  for (var i = 0; i < incidents.length; i++) {
    var inc = incidents[i];
    if (String(inc.status || '').trim() !== 'Resolved') {
      var incCopy = {
        incident_id: inc.incident_id,
        category: inc.category,
        department_id: inc.department_id,
        title: inc.title,
        status: inc.status || 'Open',
        ticket_count: Number(inc.ticket_count) || 0,
        first_seen_at: inc.first_seen_at,
        last_seen_at: inc.last_seen_at,
        resolved_at: inc.resolved_at || '',
        _fp: inc.fingerprint || '',
        _dirty: false
      };
      openIncidentMap[incCopy.incident_id] = incCopy;
      openIncidents.push(incCopy);
    }
  }

  for (var t = 0; t < tickets.length; t++) {
    var tk = tickets[t];
    var fp = tk.fingerprint || createFingerprint(tk.english_text || tk.text);
    tk._fp = fp;
    if (tk.incident_id && openIncidentMap[tk.incident_id] && !openIncidentMap[tk.incident_id]._fp) {
      openIncidentMap[tk.incident_id]._fp = fp;
    }
  }

  var linkedTicketIndices = [];
  var unlinkedWindowCandidates = [];

  // Step 1: Auto-link unlinked open tickets matching an existing open incident
  for (var idx = 0; idx < tickets.length; idx++) {
    var ticket = tickets[idx];
    if (!ticket.ticket_id || String(ticket.status || '') === 'Resolved') {
      continue;
    }
    if (ticket.incident_id) {
      continue;
    }

    var matchedInc = null;
    for (var j = 0; j < openIncidents.length; j++) {
      var openInc = openIncidents[j];
      if (isSimilarTicket_(ticket.category, ticket._fp, openInc.category, openInc._fp)) {
        matchedInc = openInc;
        break;
      }
    }

    if (matchedInc) {
      ticket.incident_id = matchedInc.incident_id;
      ticket.department_id = matchedInc.department_id;
      matchedInc.ticket_count++;
      matchedInc.last_seen_at = ticket.created_at || new Date(nowMs).toISOString();
      matchedInc._dirty = true;
      linkedTicketIndices.push(idx);
      continue;
    }

    // Step 2: Collect unlinked tickets inside sliding time window for new cluster detection
    var createdMs = new Date(ticket.created_at).getTime();
    if (!isNaN(createdMs) && createdMs >= windowStartMs && createdMs <= nowMs + 60000) {
      unlinkedWindowCandidates.push(idx);
    }
  }

  // Greedy clustering by category + keyword overlap
  var clusters = [];
  for (var c = 0; c < unlinkedWindowCandidates.length; c++) {
    var candIdx = unlinkedWindowCandidates[c];
    var cand = tickets[candIdx];
    var placed = false;

    for (var cl = 0; cl < clusters.length; cl++) {
      if (isSimilarTicket_(cand.category, cand._fp, clusters[cl].category, clusters[cl].fp)) {
        clusters[cl].indices.push(candIdx);
        placed = true;
        break;
      }
    }

    if (!placed) {
      clusters.push({
        category: cand.category,
        fp: cand._fp,
        indices: [candIdx]
      });
    }
  }

  var newIncidents = [];
  var allKnownIncidents = incidents.slice();

  for (var k = 0; k < clusters.length; k++) {
    var cluster = clusters[k];
    if (cluster.indices.length < threshold) {
      continue;
    }

    // Guard against duplicate incident if one already matches
    var existingMatch = null;
    for (var oi = 0; oi < openIncidents.length; oi++) {
      if (isSimilarTicket_(cluster.category, cluster.fp, openIncidents[oi].category, openIncidents[oi]._fp)) {
        existingMatch = openIncidents[oi];
        break;
      }
    }

    var targetInc = existingMatch;
    if (!targetInc) {
      var newId = nextIncidentId_(allKnownIncidents);
      var routed = routeIncidentDepartment_(cluster.category, cluster.fp);
      var firstCreated = tickets[cluster.indices[0]].created_at || new Date(nowMs).toISOString();
      var lastCreated =
        tickets[cluster.indices[cluster.indices.length - 1]].created_at ||
        new Date(nowMs).toISOString();

      targetInc = {
        incident_id: newId,
        category: cluster.category,
        department_id: routed.department_id,
        title: buildIncidentTitle_(cluster.category, cluster.fp),
        status: 'Open',
        ticket_count: 0,
        first_seen_at: firstCreated,
        last_seen_at: lastCreated,
        resolved_at: '',
        _fp: cluster.fp,
        _isNew: true
      };
      newIncidents.push(targetInc);
      openIncidents.push(targetInc);
      allKnownIncidents.push(targetInc);
    }

    for (var m = 0; m < cluster.indices.length; m++) {
      var tIdx = cluster.indices[m];
      tickets[tIdx].incident_id = targetInc.incident_id;
      tickets[tIdx].department_id = targetInc.department_id;
      targetInc.ticket_count++;
      targetInc._dirty = true;
      linkedTicketIndices.push(tIdx);
    }
  }

  var updatedIncidents = [];
  for (var u = 0; u < openIncidents.length; u++) {
    if (!openIncidents[u]._isNew && openIncidents[u]._dirty) {
      updatedIncidents.push(openIncidents[u]);
    }
  }

  return {
    newIncidents: newIncidents,
    updatedIncidents: updatedIncidents,
    linkedTicketIndices: linkedTicketIndices,
    totalNewIncidents: newIncidents.length,
    totalAutoLinked: linkedTicketIndices.length
  };
}

/**
 * Sheet-backed outbreak detector protected by LockService.
 * Runs on ticket creation and every 10 minutes via time-driven trigger.
 *
 * @return {Object} Summary of detected/updated incidents
 */
function detectOutbreaks() {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var settings = getOutbreakSettings_();
    var ticketSheet = getSheet(CONFIG.SHEETS.TICKETS);
    var incSheet = getSheet(CONFIG.SHEETS.INCIDENTS);

    var tLastRow = ticketSheet.getLastRow();
    var tLastCol = ticketSheet.getLastColumn();
    if (tLastRow <= 1 || tLastCol === 0) {
      return { new_incidents: 0, linked_tickets: 0 };
    }

    var tValues = ticketSheet.getRange(1, 1, tLastRow, tLastCol).getValues();
    var tHeaders = tValues[0];
    var tCol = {};
    for (var c = 0; c < tHeaders.length; c++) {
      tCol[String(tHeaders[c]).trim()] = c;
    }

    var tickets = [];
    for (var r = 1; r < tValues.length; r++) {
      var row = tValues[r];
      if (!row[tCol.ticket_id]) continue;
      tickets.push({
        _sheetRow: r,
        ticket_id: row[tCol.ticket_id],
        text: row[tCol.text],
        english_text: row[tCol.english_text],
        category: row[tCol.category],
        department_id: row[tCol.department_id],
        status: row[tCol.status],
        incident_id: String(row[tCol.incident_id] || '').trim(),
        fingerprint: String(row[tCol.fingerprint] || '').trim(),
        created_at: row[tCol.created_at]
      });
    }

    var existingIncidents = readTable(CONFIG.SHEETS.INCIDENTS);
    var result = runOutbreakClustering_(tickets, existingIncidents, {
      threshold: settings.threshold,
      windowMinutes: settings.windowMinutes,
      nowMs: getEffectiveNow_().getTime()
    });

    // Write linked ticket updates in a single batch
    if (result.linkedTicketIndices.length > 0) {
      var nowIso = new Date().toISOString();
      for (var i = 0; i < result.linkedTicketIndices.length; i++) {
        var tk = tickets[result.linkedTicketIndices[i]];
        var rowIdx = tk._sheetRow;
        tValues[rowIdx][tCol.incident_id] = tk.incident_id;
        tValues[rowIdx][tCol.department_id] = tk.department_id;
        tValues[rowIdx][tCol.updated_at] = nowIso;
      }
      ticketSheet.getRange(2, 1, tValues.length - 1, tLastCol).setValues(tValues.slice(1));
    }

    // Batch-update existing incidents that gained auto-linked tickets
    if (result.updatedIncidents.length > 0) {
      var iLastRow = incSheet.getLastRow();
      var iLastCol = incSheet.getLastColumn();
      if (iLastRow > 1 && iLastCol > 0) {
        var iValues = incSheet.getRange(1, 1, iLastRow, iLastCol).getValues();
        var iHeaders = iValues[0];
        var iCol = {};
        for (var ic = 0; ic < iHeaders.length; ic++) {
          iCol[String(iHeaders[ic]).trim()] = ic;
        }
        var updMap = {};
        for (var ui = 0; ui < result.updatedIncidents.length; ui++) {
          updMap[result.updatedIncidents[ui].incident_id] = result.updatedIncidents[ui];
        }
        for (var ir = 1; ir < iValues.length; ir++) {
          var id = String(iValues[ir][iCol.incident_id] || '');
          if (updMap[id]) {
            iValues[ir][iCol.ticket_count] = updMap[id].ticket_count;
            iValues[ir][iCol.last_seen_at] = updMap[id].last_seen_at;
          }
        }
        incSheet.getRange(2, 1, iValues.length - 1, iLastCol).setValues(iValues.slice(1));
      }
    }

    // Batch-append newly detected incidents and staff notifications
    if (result.newIncidents.length > 0) {
      var newIncRows = [];
      var notifRows = [];
      var createdIso = new Date().toISOString();
      for (var ni = 0; ni < result.newIncidents.length; ni++) {
        var inc = result.newIncidents[ni];
        newIncRows.push({
          incident_id: inc.incident_id,
          category: inc.category,
          department_id: inc.department_id,
          title: inc.title,
          status: inc.status,
          ticket_count: inc.ticket_count,
          first_seen_at: inc.first_seen_at,
          last_seen_at: inc.last_seen_at,
          resolved_at: ''
        });
        notifRows.push({
          notification_id: 'NTF-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
          recipient_role: 'STAFF',
          recipient_id: inc.department_id,
          ticket_id: inc.incident_id,
          type: 'outbreak_incident',
          title: 'Outbreak detected: ' + inc.incident_id + ' (' + inc.ticket_count + ' tickets)',
          body: inc.title,
          is_read: false,
          created_at: createdIso
        });
      }
      appendRows(CONFIG.SHEETS.INCIDENTS, newIncRows);
      appendRows(CONFIG.SHEETS.NOTIFICATIONS, notifRows);
    }

    return {
      new_incidents: result.totalNewIncidents,
      linked_tickets: result.totalAutoLinked
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Finds an existing open Incident matching a ticket's category + fingerprint
 * (used during createTicket to immediately auto-link and inform the student).
 *
 * @param {string} category
 * @param {string} fingerprint
 * @return {Object|null} { incident_id, department_id, department, title }
 */
function findMatchingOpenIncident_(category, fingerprint) {
  var incidents = readTable(CONFIG.SHEETS.INCIDENTS);
  var openIds = {};
  var openCount = 0;
  for (var i = 0; i < incidents.length; i++) {
    if (String(incidents[i].status || '').trim() !== 'Resolved') {
      openIds[incidents[i].incident_id] = incidents[i];
      openCount++;
    }
  }
  if (openCount === 0) return null;

  var tickets = readTable(CONFIG.SHEETS.TICKETS);
  var incRepFp = {};
  for (var t = 0; t < tickets.length; t++) {
    var incId = String(tickets[t].incident_id || '').trim();
    if (incId && openIds[incId] && !incRepFp[incId]) {
      incRepFp[incId] = tickets[t].fingerprint || createFingerprint(tickets[t].english_text || tickets[t].text);
    }
  }

  var deptMap = getDepartmentLookupMap_();
  var openList = Object.keys(openIds);
  for (var k = 0; k < openList.length; k++) {
    var id = openList[k];
    var inc = openIds[id];
    var repFp = incRepFp[id] || '';
    if (isSimilarTicket_(category, fingerprint, inc.category, repFp)) {
      var deptName = (deptMap[inc.department_id] && deptMap[inc.department_id].name) || inc.department_id;
      return {
        incident_id: inc.incident_id,
        department_id: inc.department_id,
        department: deptName,
        title: inc.title
      };
    }
  }
  return null;
}

/**
 * Builds the student-facing known outbreak message.
 *
 * @param {string} departmentName
 * @return {string}
 */
function formatKnownIncidentMessage_(departmentName) {
  return 'We already know about this. Our ' + (departmentName || 'support') + ' team is working on it.';
}

/* ---------------- Staff Incidents API Handlers ---------------- */

/**
 * Action: listIncidents (STAFF, ADMIN)
 * Returns incident cards with ticket count, highest urgency, and sample messages.
 */
function handleListIncidents_(token) {
  var session = requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  var incidents = readTable(CONFIG.SHEETS.INCIDENTS);
  var tickets = readTable(CONFIG.SHEETS.TICKETS);
  var deptMap = getDepartmentLookupMap_();

  var ticketsByInc = {};
  for (var t = 0; t < tickets.length; t++) {
    var incId = String(tickets[t].incident_id || '').trim();
    if (!incId) continue;
    if (!ticketsByInc[incId]) ticketsByInc[incId] = [];
    ticketsByInc[incId].push(tickets[t]);
  }

  var cards = [];
  for (var i = 0; i < incidents.length; i++) {
    var inc = incidents[i];
    if (
      session.role !== CONFIG.ROLES.ADMIN &&
      String(session.department_id || '').trim() !== 'ALL' &&
      String(inc.department_id) !== session.department_id
    ) {
      continue;
    }

    var linked = ticketsByInc[inc.incident_id] || [];
    var maxScore = 0;
    var maxLevel = 'Low';
    var samples = [];
    for (var l = 0; l < linked.length; l++) {
      var sc = Number(linked[l].urgency_score) || 0;
      if (sc >= maxScore) {
        maxScore = sc;
        maxLevel = linked[l].urgency_level || getUrgencyLevelForScore_(sc);
      }
      if (samples.length < 3) {
        samples.push({
          ticket_id: linked[l].ticket_id,
          roll_no: linked[l].roll_no,
          text: linked[l].summary || linked[l].english_text || linked[l].text
        });
      }
    }

    var dept = deptMap[String(inc.department_id)] || { name: inc.department_id };
    cards.push({
      incident_id: inc.incident_id,
      title: inc.title,
      category: inc.category,
      department_id: inc.department_id,
      department: dept.name,
      status: inc.status || 'Open',
      ticket_count: linked.length || Number(inc.ticket_count) || 0,
      urgency_score: maxScore,
      urgency_level: maxLevel,
      sample_messages: samples,
      first_seen_at: inc.first_seen_at,
      last_seen_at: inc.last_seen_at,
      resolved_at: inc.resolved_at || ''
    });
  }

  cards.sort(function (a, b) {
    if (a.status !== 'Resolved' && b.status === 'Resolved') return -1;
    if (a.status === 'Resolved' && b.status !== 'Resolved') return 1;
    return (b.urgency_score - a.urgency_score) || (b.ticket_count - a.ticket_count);
  });

  return { incidents: cards };
}

/**
 * Action: resolveIncident (STAFF, ADMIN) — "Resolve all"
 * Resolves the incident and every linked ticket in batch writes, appends a resolution
 * message to each linked ticket thread, and creates student notifications.
 *
 * @param {string} token
 * @param {Object} data { incident_id, message? }
 * @return {Object}
 */
function handleResolveIncident_(token, data) {
  var session = requireRole(token, [CONFIG.ROLES.STAFF, CONFIG.ROLES.ADMIN]);
  var incidentId = requireString_(data, 'incident_id', { minLength: 4, maxLength: 40 }).toUpperCase();
  var resolutionMsg = data.message
    ? String(data.message).trim().slice(0, 1000)
    : 'This mass issue has been resolved by our team. Please check again and reply if your issue persists.';

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var incRows = readTable(CONFIG.SHEETS.INCIDENTS);
    var targetInc = null;
    for (var i = 0; i < incRows.length; i++) {
      if (String(incRows[i].incident_id || '').trim().toUpperCase() === incidentId) {
        targetInc = incRows[i];
        break;
      }
    }
    if (!targetInc) {
      throw new Error('Incident not found: ' + incidentId);
    }
    if (
      session.role !== CONFIG.ROLES.ADMIN &&
      String(session.department_id || '').trim() !== 'ALL' &&
      String(targetInc.department_id) !== String(session.department_id)
    ) {
      throw new Error('Forbidden: incident belongs to another department.');
    }

    var nowIso = new Date().toISOString();
    updateRow(CONFIG.SHEETS.INCIDENTS, 'incident_id', targetInc.incident_id, {
      status: 'Resolved',
      resolved_at: nowIso
    });

    // Batch-update all linked tickets to Resolved
    var ticketSheet = getSheet(CONFIG.SHEETS.TICKETS);
    var lastRow = ticketSheet.getLastRow();
    var lastCol = ticketSheet.getLastColumn();
    var messagesToAdd = [];
    var notificationsToAdd = [];
    var resolvedTicketsCount = 0;

    if (lastRow > 1 && lastCol > 0) {
      var values = ticketSheet.getRange(1, 1, lastRow, lastCol).getValues();
      var headers = values[0];
      var col = {};
      for (var c = 0; c < headers.length; c++) {
        col[String(headers[c]).trim()] = c;
      }

      var changed = false;
      for (var r = 1; r < values.length; r++) {
        var row = values[r];
        if (String(row[col.incident_id] || '').trim().toUpperCase() !== incidentId) {
          continue;
        }
        var oldStatus = String(row[col.status] || 'Received').trim();
        var ticketId = String(row[col.ticket_id] || '');
        var rollNo = String(row[col.roll_no] || '');
        var regNo = String(row[col.registration_no] || '');

        if (oldStatus !== 'Resolved') {
          values[r][col.status] = 'Resolved';
          values[r][col.updated_at] = nowIso;
          changed = true;
        }
        resolvedTicketsCount++;

        messagesToAdd.push({
          message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
          ticket_id: ticketId,
          sender_role: session.role,
          sender_id: session.email,
          body: resolutionMsg,
          created_at: nowIso
        });
        messagesToAdd.push({
          message_id: 'MSG-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
          ticket_id: ticketId,
          sender_role: 'SYSTEM',
          sender_id: session.email,
          body: '[STATUS] ' + oldStatus + ' -> Resolved (Incident ' + incidentId + ' resolved)',
          created_at: nowIso
        });

        notificationsToAdd.push({
          notification_id: 'NTF-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
          recipient_role: 'STUDENT',
          recipient_id: buildStudentRecipientId_(rollNo, regNo),
          ticket_id: ticketId,
          type: 'incident_resolved',
          title: ticketId + ' resolved (' + incidentId + ')',
          body: resolutionMsg.slice(0, 140),
          is_read: false,
          created_at: nowIso
        });
      }

      if (changed) {
        ticketSheet.getRange(2, 1, values.length - 1, lastCol).setValues(values.slice(1));
      }
    }

    if (messagesToAdd.length > 0) {
      appendRows(CONFIG.SHEETS.MESSAGES, messagesToAdd);
    }
    if (notificationsToAdd.length > 0) {
      appendRows(CONFIG.SHEETS.NOTIFICATIONS, notificationsToAdd);
    }

    return {
      incident_id: targetInc.incident_id,
      status: 'Resolved',
      resolved_tickets: resolvedTicketsCount
    };
  } finally {
    lock.releaseLock();
  }
}
