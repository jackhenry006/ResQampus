/**
 * Analytics.gs
 * Computes live helpdesk KPIs from Google Sheets: average resolution time,
 * tickets per category, tickets per department, urgency distribution,
 * open vs resolved counts, incidents count, FAQ deflection rate, and
 * average feedback rating per department.
 */

/**
 * Pure analytics computation over pre-loaded tables (also callable from unit tests).
 *
 * @param {Object} datasets { tickets, departments, incidents, faqStats, feedback }
 * @return {Object}
 */
function computeAnalytics_(datasets) {
  var tickets = (datasets && datasets.tickets) || [];
  var departments = (datasets && datasets.departments) || [];
  var incidents = (datasets && datasets.incidents) || [];
  var faqStats = (datasets && datasets.faqStats) || [];
  var feedbackRows = (datasets && datasets.feedback) || [];

  var categoryMap = {};
  for (var c = 0; c < CONFIG.CATEGORIES.length; c++) {
    categoryMap[CONFIG.CATEGORIES[c]] = 0;
  }

  var deptMap = {};
  for (var d = 0; d < departments.length; d++) {
    var dept = departments[d];
    deptMap[String(dept.department_id)] = {
      department_id: String(dept.department_id),
      department: String(dept.name || dept.department_id),
      total: 0,
      open: 0,
      resolved: 0
    };
  }

  var urgencyDist = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  var openCount = 0;
  var resolvedCount = 0;
  var resolutionHoursSum = 0;
  var resolutionMeasuredCount = 0;

  for (var i = 0; i < tickets.length; i++) {
    var t = tickets[i];
    if (!t.ticket_id) continue;

    var cat = String(t.category || 'other').trim();
    if (!categoryMap.hasOwnProperty(cat)) categoryMap[cat] = 0;
    categoryMap[cat] += 1;

    var dId = String(t.department_id || 'UNKNOWN').trim();
    if (!deptMap[dId]) {
      deptMap[dId] = { department_id: dId, department: dId, total: 0, open: 0, resolved: 0 };
    }
    deptMap[dId].total += 1;

    var status = String(t.status || 'Received').trim();
    if (status === 'Resolved') {
      resolvedCount += 1;
      deptMap[dId].resolved += 1;

      var createdMs = new Date(t.created_at).getTime();
      var updatedMs = new Date(t.updated_at || t.created_at).getTime();
      if (!isNaN(createdMs) && !isNaN(updatedMs) && updatedMs >= createdMs) {
        resolutionHoursSum += (updatedMs - createdMs) / 3600000;
        resolutionMeasuredCount += 1;
      }
    } else {
      openCount += 1;
      deptMap[dId].open += 1;
    }

    var lvl = String(t.urgency_level || 'Low').trim();
    if (!urgencyDist.hasOwnProperty(lvl)) urgencyDist[lvl] = 0;
    urgencyDist[lvl] += 1;
  }

  var ticketsPerCategory = [];
  var catKeys = Object.keys(categoryMap);
  for (var ck = 0; ck < catKeys.length; ck++) {
    ticketsPerCategory.push({ category: catKeys[ck], count: categoryMap[catKeys[ck]] });
  }

  var ticketsPerDepartment = [];
  var dKeys = Object.keys(deptMap);
  for (var dk = 0; dk < dKeys.length; dk++) {
    ticketsPerDepartment.push(deptMap[dKeys[dk]]);
  }

  // Incidents count
  var openIncidents = 0;
  var resolvedIncidents = 0;
  for (var ii = 0; ii < incidents.length; ii++) {
    if (!incidents[ii].incident_id) continue;
    if (String(incidents[ii].status || '').trim() === 'Resolved') {
      resolvedIncidents += 1;
    } else {
      openIncidents += 1;
    }
  }

  // FAQ deflection rate from FaqStats
  var faqHelpedYes = 0;
  var faqHelpedNo = 0;
  for (var f = 0; f < faqStats.length; f++) {
    var fs = faqStats[f];
    if (!fs.stat_id && fs.helped === undefined) continue;
    var helped = fs.helped === true || String(fs.helped).toLowerCase() === 'true';
    if (helped) faqHelpedYes += 1;
    else faqHelpedNo += 1;
  }
  var faqTotal = faqHelpedYes + faqHelpedNo;
  var faqDeflectionRate = faqTotal > 0 ? Number(((faqHelpedYes / faqTotal) * 100).toFixed(1)) : 0;

  // Average feedback score per department
  var feedbackStats = computeFeedbackAnalytics_(feedbackRows, tickets, departments);

  return {
    total_tickets: openCount + resolvedCount,
    open_vs_resolved: {
      open: openCount,
      resolved: resolvedCount,
      total: openCount + resolvedCount
    },
    average_resolution_hours:
      resolutionMeasuredCount > 0
        ? Number((resolutionHoursSum / resolutionMeasuredCount).toFixed(2))
        : 0,
    tickets_per_category: ticketsPerCategory,
    tickets_per_department: ticketsPerDepartment,
    urgency_distribution: urgencyDist,
    incidents_count: {
      total: openIncidents + resolvedIncidents,
      open: openIncidents,
      resolved: resolvedIncidents
    },
    faq_deflection: {
      total_interactions: faqTotal,
      deflected_yes: faqHelpedYes,
      not_helped_no: faqHelpedNo,
      deflection_rate_percent: faqDeflectionRate
    },
    feedback_per_department: feedbackStats.department_ratings,
    overall_average_rating: feedbackStats.overall_average_rating,
    total_feedback: feedbackStats.total_feedback
  };
}

/**
 * Returns live analytics computed from Google Sheets.
 *
 * @return {Object}
 */
function getAnalytics() {
  var faqStats = [];
  try {
    faqStats = readTable(CONFIG.SHEETS.FAQ_STATS);
  } catch (e) {
    faqStats = [];
  }

  return computeAnalytics_({
    tickets: readTable(CONFIG.SHEETS.TICKETS),
    departments: readTable(CONFIG.SHEETS.DEPARTMENTS),
    incidents: readTable(CONFIG.SHEETS.INCIDENTS),
    faqStats: faqStats,
    feedback: readTable(CONFIG.SHEETS.FEEDBACK)
  });
}

/**
 * Action: getAnalytics (ADMIN, STAFF)
 */
function handleGetAnalytics_(token) {
  requireRole(token, [CONFIG.ROLES.ADMIN, CONFIG.ROLES.STAFF]);
  return getAnalytics();
}
