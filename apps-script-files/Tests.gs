/**
 * Tests.gs
 * Classification & routing test suite covering English, Hindi-English mixed text,
 * Odia/Telugu transliterations, and AI-off keyword fallback.
 * Run runClassificationTests() from the Apps Script Editor to verify routing.
 */

/**
 * Runs 10 classification test cases (with AI-off fallback and live classify() check).
 * Logs detailed results and returns a summary object.
 *
 * @return {Object} { passed, failed, total, results }
 */
function runClassificationTests() {
  var cases = [
    {
      name: 'English tuition fee debit',
      text: 'My semester tuition fee payment was debited from bank but portal still shows unpaid.',
      expectedCategory: 'fee_issue',
      expectedDept: 'DEPT-ACCOUNTS',
      useAi: false
    },
    {
      name: 'Hindi-English mixed fee payment (Hinglish)',
      text: 'Mera semester fees ka paisa bank se kat gaya hai par rasid nahi mila.',
      expectedCategory: 'fee_issue',
      expectedDept: 'DEPT-ACCOUNTS',
      useAi: false
    },
    {
      name: 'Hindi-English mixed attendance shortage',
      text: 'Sir mera medical leave tha phir bhi classes me haziri absent lag gaya hai.',
      expectedCategory: 'attendance_issue',
      expectedDept: 'DEPT-ACADEMIC',
      useAi: false
    },
    {
      name: 'English exam hall ticket issue',
      text: 'I cannot download my end semester exam hall ticket even though exams start next week.',
      expectedCategory: 'exam_issue',
      expectedDept: 'DEPT-EXAM',
      useAi: false
    },
    {
      name: 'Telugu transliteration hostel dues',
      text: 'Naa hostel dabbulu mariyu mess bill portal lo tappuga chupistondi.',
      expectedCategory: 'hostel_fee_issue',
      expectedDept: 'DEPT-HOSTEL',
      useAi: false
    },
    {
      name: 'Odia transliteration portal login',
      text: 'Mora student portal kholuni au password reset otp asuni.',
      expectedCategory: 'portal_issue',
      expectedDept: 'DEPT-IT',
      useAi: false
    },
    {
      name: 'English bonafide document request',
      text: 'I urgently need a bonafide certificate and transfer certificate verification for scholarship.',
      expectedCategory: 'document_issue',
      expectedDept: 'DEPT-ACADEMIC',
      useAi: false
    },
    {
      name: 'Hindi-English mixed academic elective change',
      text: 'Mujhe apna elective vishay aur course registration badalna hai before deadline.',
      expectedCategory: 'academic_issue',
      expectedDept: 'DEPT-ACADEMIC',
      useAi: false
    },
    {
      name: 'Odia transliteration tuition fee deduction',
      text: 'Mora semester tanka kati jaichi kintu receipt download heuni.',
      expectedCategory: 'fee_issue',
      expectedDept: 'DEPT-ACCOUNTS',
      useAi: false
    },
    {
      name: 'AI-off fallback via default classify() when no API key is configured',
      text: 'Pariksha ka pravesh patra download nahi ho raha hai.',
      expectedCategory: 'exam_issue',
      expectedDept: 'DEPT-EXAM',
      useAi: true
    }
  ];

  var passed = 0;
  var failed = 0;
  var results = [];

  for (var i = 0; i < cases.length; i++) {
    var tc = cases[i];
    var out = classify(tc.text, { useAi: tc.useAi });
    var ok = out.category === tc.expectedCategory && out.department_id === tc.expectedDept;

    if (ok) {
      passed++;
    } else {
      failed++;
    }

    var record = {
      name: tc.name,
      ok: ok,
      expectedCategory: tc.expectedCategory,
      actualCategory: out.category,
      expectedDept: tc.expectedDept,
      actualDept: out.department_id,
      language: out.language,
      source: out.source
    };
    results.push(record);
    Logger.log((ok ? 'PASS' : 'FAIL') + ' | ' + tc.name + ' -> ' + JSON.stringify(record));
  }

  var summary = {
    passed: passed,
    failed: failed,
    total: cases.length,
    results: results
  };
  Logger.log('Classification test summary: ' + passed + '/' + cases.length + ' passed.');
  return summary;
}

/**
 * Runs 6 urgency scoring test cases covering every scoring branch
 * (1 day +50, 7 days +20, 30 days +5, blocks exam/hall ticket +30, waiting >24h +10)
 * and all urgency level boundaries (Critical 80+, High 50-79, Medium 20-49, Low <20).
 *
 * @return {Object} { passed, failed, total, results }
 */
function runUrgencyTests() {
  var now = new Date('2026-12-12T12:00:00Z');
  var recentCreated = new Date('2026-12-12T10:00:00Z').toISOString(); // 2h ago (<= 24h)
  var oldCreated = new Date('2026-12-10T10:00:00Z').toISOString();    // 50h ago (> 24h)

  var cases = [
    {
      name: '1-day deadline (+50) + blocks exam (+30) => 80 Critical',
      ticket: { category: 'fee_issue', status: 'Received', created_at: recentCreated },
      options: {
        nowDate: now,
        nextEvent: { title: 'Fee Deadline', days_until: 1, blocks_exam_or_hall_ticket: true }
      },
      expectedScore: 80,
      expectedLevel: 'Critical'
    },
    {
      name: '7-day deadline (+20) + blocks exam (+30) => 50 High',
      ticket: { category: 'exam_issue', status: 'Assigned', created_at: recentCreated },
      options: {
        nowDate: now,
        nextEvent: { title: 'Hall Ticket Release', days_until: 7, blocks_exam_or_hall_ticket: true }
      },
      expectedScore: 50,
      expectedLevel: 'High'
    },
    {
      name: '30-day deadline (+5) + blocks exam (+30) => 35 Medium',
      ticket: { category: 'fee_issue', status: 'Received', created_at: recentCreated },
      options: {
        nowDate: now,
        nextEvent: { title: 'Fee Deadline', days_until: 15, blocks_exam_or_hall_ticket: true }
      },
      expectedScore: 35,
      expectedLevel: 'Medium'
    },
    {
      name: 'No upcoming deadline + recent ticket => 0 Low',
      ticket: { category: 'portal_issue', status: 'Received', created_at: recentCreated },
      options: {
        nowDate: now,
        nextEvent: null
      },
      expectedScore: 0,
      expectedLevel: 'Low'
    },
    {
      name: '30-day deadline (+5) + waiting >24h (+10) => 15 Low (<20 boundary)',
      ticket: { category: 'document_issue', status: 'In Progress', created_at: oldCreated },
      options: {
        nowDate: now,
        nextEvent: { title: 'Scholarship Deadline', days_until: 20, blocks_exam_or_hall_ticket: false }
      },
      expectedScore: 15,
      expectedLevel: 'Low'
    },
    {
      name: '7-day deadline (+20) + non-blocking + waiting >24h (+10) => 30 Medium, and level boundaries',
      ticket: { category: 'academic_issue', status: 'Received', created_at: oldCreated },
      options: {
        nowDate: now,
        nextEvent: { title: 'Registration Cutoff', days_until: 5, blocks_exam_or_hall_ticket: false }
      },
      expectedScore: 30,
      expectedLevel: 'Medium',
      checkBoundaries: true
    }
  ];

  var passed = 0;
  var failed = 0;
  var results = [];

  for (var i = 0; i < cases.length; i++) {
    var tc = cases[i];
    var out = calculateUrgency(tc.ticket, tc.options);
    var ok = out.urgency_score === tc.expectedScore && out.urgency_level === tc.expectedLevel;

    if (ok && tc.checkBoundaries) {
      ok =
        getUrgencyLevelForScore_(0) === 'Low' &&
        getUrgencyLevelForScore_(19) === 'Low' &&
        getUrgencyLevelForScore_(20) === 'Medium' &&
        getUrgencyLevelForScore_(49) === 'Medium' &&
        getUrgencyLevelForScore_(50) === 'High' &&
        getUrgencyLevelForScore_(79) === 'High' &&
        getUrgencyLevelForScore_(80) === 'Critical';
    }

    if (ok) {
      passed++;
    } else {
      failed++;
    }

    var record = {
      name: tc.name,
      ok: ok,
      expectedScore: tc.expectedScore,
      actualScore: out.urgency_score,
      expectedLevel: tc.expectedLevel,
      actualLevel: out.urgency_level,
      reason: out.urgency_reason
    };
    results.push(record);
    Logger.log((ok ? 'PASS' : 'FAIL') + ' | ' + tc.name + ' -> ' + JSON.stringify(record));
  }

  var summary = {
    passed: passed,
    failed: failed,
    total: cases.length,
    results: results
  };
  Logger.log('Urgency test summary: ' + passed + '/' + cases.length + ' passed.');
  return summary;
}

/**
 * Runs 5 ripple warning tests covering:
 * - active rule + upcoming event ("may be at risk" wording + date)
 * - multiple rules per category sorted most urgent first
 * - missing rule -> empty warning
 * - no upcoming event -> empty warning
 * - disabled rule -> empty warning
 *
 * @return {Object} { passed, failed, total, results }
 */
function runRippleTests() {
  var todayStr = formatYmd_(getToday());
  var todayDate = parseCalendarDate_(todayStr);
  var plus2 = formatDateOffset_(todayDate, 2);
  var plus9 = formatDateOffset_(todayDate, 9);
  var minus2 = formatDateOffset_(todayDate, -2);

  var sampleEvents = [
    {
      event_id: 'CAL-R1',
      title: 'Tuition Fee Deadline',
      category: 'fee_issue',
      event_type: 'fee_deadline',
      start_date: plus2,
      end_date: plus2
    },
    {
      event_id: 'CAL-R2',
      title: 'Exam Form Closure',
      category: 'exam_issue',
      event_type: 'exam_date',
      start_date: plus9,
      end_date: plus9
    },
    {
      event_id: 'CAL-PAST',
      title: 'Past Document Deadline',
      category: 'document_issue',
      event_type: 'scholarship_deadline',
      start_date: minus2,
      end_date: minus2
    }
  ];

  var sampleRules = [
    {
      rule_id: 'RIP-T1',
      category: 'fee_issue',
      linked_event_category: 'exam_issue',
      days_before_threshold: 14,
      warning_text: 'Before {date} ({event}), exam seating may be at risk.',
      active: true
    },
    {
      rule_id: 'RIP-T2',
      category: 'fee_issue',
      linked_event_category: 'fee_issue',
      days_before_threshold: 14,
      warning_text: 'Your fee issue was sent to {department}. If not fixed before {date}, your hall ticket may be at risk.',
      active: true
    },
    {
      rule_id: 'RIP-T3',
      category: 'document_issue',
      linked_event_category: 'document_issue',
      days_before_threshold: 14,
      warning_text: 'Before {date}, scholarship verification may be at risk.',
      active: true
    },
    {
      rule_id: 'RIP-T4',
      category: 'portal_issue',
      linked_event_category: 'fee_issue',
      days_before_threshold: 14,
      warning_text: 'Before {date}, portal submission may be at risk.',
      active: false
    }
  ];

  var results = [];
  var passed = 0;
  var failed = 0;

  function record(name, ok, detail) {
    if (ok) passed++;
    else failed++;
    var entry = { name: name, ok: ok, detail: detail };
    results.push(entry);
    Logger.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + ' -> ' + JSON.stringify(entry));
  }

  // 1 & 2. Multiple active rules for fee_issue: both shown, +2d (Accounts/hall ticket) before +9d (Exam Form)
  var feeWarning = buildWarning(
    { category: 'fee_issue', department: 'Accounts' },
    { rules: sampleRules, events: sampleEvents, departmentName: 'Accounts' }
  );
  var lines = feeWarning.split('\n');
  record(
    'Active rule with upcoming event uses "may be at risk" and date',
    lines.length === 2 &&
      /may be at risk/i.test(feeWarning) &&
      feeWarning.indexOf(plus2) !== -1 &&
      feeWarning.indexOf('Accounts') !== -1,
    feeWarning
  );
  record(
    'Multiple rules per category ordered most urgent first (+2d before +9d)',
    lines.length === 2 && lines[0].indexOf(plus2) !== -1 && lines[1].indexOf(plus9) !== -1,
    lines
  );

  // 3. No rule for category -> empty warning
  var noRuleWarning = buildWarning(
    { category: 'academic_issue', department: 'Academic Office' },
    { rules: sampleRules, events: sampleEvents, departmentName: 'Academic Office' }
  );
  record('Without a rule returns empty warning', noRuleWarning === '', noRuleWarning);

  // 4. Rule exists but no upcoming event (only past event) -> empty warning
  var noEventWarning = buildWarning(
    { category: 'document_issue', department: 'Academic Office' },
    { rules: sampleRules, events: sampleEvents, departmentName: 'Academic Office' }
  );
  record('Without an upcoming event returns empty warning', noEventWarning === '', noEventWarning);

  // 5. Disabled rule -> empty warning
  var disabledWarning = buildWarning(
    { category: 'portal_issue', department: 'IT' },
    { rules: sampleRules, events: sampleEvents, departmentName: 'IT' }
  );
  record('Disabled rule returns empty warning', disabledWarning === '', disabledWarning);

  var summary = { passed: passed, failed: failed, total: results.length, results: results };
  Logger.log('Ripple test summary: ' + passed + '/' + results.length + ' passed.');
  return summary;
}

/**
 * Runs 5 outbreak detection tests covering:
 * - below threshold (14 tickets < 15 -> 0 incidents)
 * - above threshold (16 portal/payment gateway tickets -> 1 IT incident)
 * - different categories do not merge
 * - no duplicate incidents when re-run, and new matching ticket auto-links
 *
 * @return {Object} { passed, failed, total, results }
 */
function runOutbreakTests() {
  var nowMs = new Date('2026-12-12T12:00:00Z').getTime();
  var results = [];
  var passed = 0;
  var failed = 0;

  function record(name, ok, detail) {
    if (ok) passed++;
    else failed++;
    var entry = { name: name, ok: ok, detail: detail };
    results.push(entry);
    Logger.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + ' -> ' + JSON.stringify(entry));
  }

  function makeTickets(count, category, deptId, text, offsetMs) {
    var list = [];
    for (var i = 0; i < count; i++) {
      list.push({
        ticket_id: 'TKT-' + category.slice(0, 3).toUpperCase() + '-' + i,
        category: category,
        department_id: deptId,
        english_text: text,
        status: 'Received',
        incident_id: '',
        created_at: new Date(nowMs - (offsetMs || 0) - i * 1000).toISOString()
      });
    }
    return list;
  }

  // 1. Below threshold (14 tickets < 15) => 0 incidents
  var belowTickets = makeTickets(
    14,
    'portal_issue',
    'DEPT-IT',
    'Student portal login keeps showing error 500 timeout'
  );
  var belowRes = runOutbreakClustering_(belowTickets, [], {
    threshold: 15,
    windowMinutes: 60,
    nowMs: nowMs
  });
  record(
    'Below threshold (14 < 15) creates 0 incidents',
    belowRes.totalNewIncidents === 0 && belowRes.totalAutoLinked === 0,
    belowRes
  );

  // 2. Above threshold (16 tickets >= 15) => 1 incident routed to IT
  var aboveTickets = makeTickets(
    16,
    'fee_issue',
    'DEPT-ACCOUNTS',
    'Payment gateway error 500 timeout on student portal when paying fee'
  );
  var aboveRes = runOutbreakClustering_(aboveTickets, [], {
    threshold: 15,
    windowMinutes: 60,
    nowMs: nowMs
  });
  record(
    'Above threshold (16 >= 15) creates 1 incident routed to IT and links all 16',
    aboveRes.totalNewIncidents === 1 &&
      aboveRes.totalAutoLinked === 16 &&
      aboveRes.newIncidents[0].department_id === 'DEPT-IT' &&
      aboveRes.newIncidents[0].ticket_count === 16,
    {
      incidents: aboveRes.newIncidents,
      linked: aboveRes.totalAutoLinked
    }
  );

  // 3. Different categories do not merge (10 portal_issue + 10 fee_issue with same text)
  var diffA = makeTickets(10, 'portal_issue', 'DEPT-IT', 'Portal payment gateway timeout 500');
  var diffB = makeTickets(10, 'fee_issue', 'DEPT-ACCOUNTS', 'Portal payment gateway timeout 500');
  var diffRes = runOutbreakClustering_(diffA.concat(diffB), [], {
    threshold: 15,
    windowMinutes: 60,
    nowMs: nowMs
  });
  record(
    'Different categories do not merge across clusters (10 + 10 < 15 each)',
    diffRes.totalNewIncidents === 0 && diffRes.totalAutoLinked === 0,
    diffRes
  );

  // 4. Re-running clustering on already-linked tickets creates no duplicate incidents
  var openIncidents = aboveRes.newIncidents.slice();
  var rerunRes = runOutbreakClustering_(aboveTickets, openIncidents, {
    threshold: 15,
    windowMinutes: 60,
    nowMs: nowMs
  });
  record(
    'No duplicate incidents when re-run on already-linked tickets',
    rerunRes.totalNewIncidents === 0 && rerunRes.totalAutoLinked === 0,
    rerunRes
  );

  // 5. New matching ticket auto-links to existing open incident instead of creating a duplicate
  var extraTicket = {
    ticket_id: 'TKT-NEW-999',
    category: 'fee_issue',
    department_id: 'DEPT-ACCOUNTS',
    english_text: 'Payment gateway error 500 timeout on portal',
    status: 'Received',
    incident_id: '',
    created_at: new Date(nowMs).toISOString()
  };
  var allWithExtra = aboveTickets.concat([extraTicket]);
  var autoLinkRes = runOutbreakClustering_(allWithExtra, openIncidents, {
    threshold: 15,
    windowMinutes: 60,
    nowMs: nowMs
  });
  record(
    'New matching ticket auto-links to existing open incident',
    autoLinkRes.totalNewIncidents === 0 &&
      autoLinkRes.totalAutoLinked === 1 &&
      extraTicket.incident_id === openIncidents[0].incident_id &&
      extraTicket.department_id === 'DEPT-IT',
    {
      incident_id: extraTicket.incident_id,
      department_id: extraTicket.department_id,
      updated: autoLinkRes.updatedIncidents
    }
  );

  var summary = { passed: passed, failed: failed, total: results.length, results: results };
  Logger.log('Outbreak test summary: ' + passed + '/' + results.length + ' passed.');
  return summary;
}

/**
 * Runs 4 FAQ search tests covering:
 * - top 3 keyword scoring over question, answer, keywords, and category
 * - inactive FAQs excluded
 * - language preference tie-breaker
 * - unmatched query returns empty array
 *
 * @return {Object} { passed, failed, total, results }
 */
function runFaqTests() {
  var sampleFaqs = [
    {
      faq_id: 'FAQ-T1',
      category: 'fee_issue',
      language: 'en',
      question: 'My online fee payment was debited but portal shows unpaid.',
      answer: 'Keep your UTR reference ready; reconciliation takes 24-48 hours.',
      keywords: 'fee,payment,debited,unpaid,utr',
      active: true
    },
    {
      faq_id: 'FAQ-T2',
      category: 'fee_issue',
      language: 'hi',
      question: 'How to download semester fee receipt?',
      answer: 'Open Student Portal Finance section to download receipt.',
      keywords: 'fee,receipt,download',
      active: true
    },
    {
      faq_id: 'FAQ-T3',
      category: 'fee_issue',
      language: 'en',
      question: 'Late fee fine waiver procedure',
      answer: 'Contact Accounts with your payment proof.',
      keywords: 'fee,late fine,accounts',
      active: true
    },
    {
      faq_id: 'FAQ-T4',
      category: 'fee_issue',
      language: 'en',
      question: 'Fee refund timeline for excess payment',
      answer: 'Refunds are processed back to source account.',
      keywords: 'fee,refund,payment',
      active: true
    },
    {
      faq_id: 'FAQ-T5',
      category: 'document_issue',
      language: 'en',
      question: 'How to get a Bonafide Certificate?',
      answer: 'Academic Office issues bonafide certificates within 2 working days.',
      keywords: 'bonafide,certificate,document',
      active: false
    }
  ];

  var results = [];
  var passed = 0;
  var failed = 0;

  function record(name, ok, detail) {
    if (ok) passed++;
    else failed++;
    var entry = { name: name, ok: ok, detail: detail };
    results.push(entry);
    Logger.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + ' -> ' + JSON.stringify(entry));
  }

  var feeMatches = searchFaq('fee payment debited unpaid', 'en', sampleFaqs);
  record(
    'Returns top 3 matches sorted by keyword score',
    feeMatches.length === 3 && feeMatches[0].faq_id === 'FAQ-T1',
    feeMatches.map(function (m) { return m.faq_id + ':' + m.score; })
  );

  var inactiveMatches = searchFaq('bonafide certificate', 'en', sampleFaqs);
  record(
    'Excludes inactive FAQs',
    inactiveMatches.length === 0,
    inactiveMatches
  );

  var hiMatches = searchFaq('fee receipt download', 'hi', sampleFaqs);
  record(
    'Prioritizes matching language on tie-breaker',
    hiMatches.length > 0 && hiMatches[0].faq_id === 'FAQ-T2',
    hiMatches.map(function (m) { return m.faq_id + '(' + m.language + '):' + m.score; })
  );

  var emptyMatches = searchFaq('astronomy telescope lab', 'en', sampleFaqs);
  record(
    'Unrelated query returns empty array',
    emptyMatches.length === 0,
    emptyMatches
  );

  var summary = { passed: passed, failed: failed, total: results.length, results: results };
  Logger.log('FAQ test summary: ' + passed + '/' + results.length + ' passed.');
  return summary;
}

/**
 * Runs 3 feedback system tests covering:
 * - rating validation & reopen rule (1-2 stars reopen, 3-5 stars stay Resolved)
 * - average rating per department & low-rated ticket list aggregation
 *
 * @return {Object} { passed, failed, total, results }
 */
function runFeedbackTests() {
  var results = [];
  var passed = 0;
  var failed = 0;

  function record(name, ok, detail) {
    if (ok) passed++;
    else failed++;
    var entry = { name: name, ok: ok, detail: detail };
    results.push(entry);
    Logger.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + ' -> ' + JSON.stringify(entry));
  }

  var r1 = evaluateFeedbackOutcome_(1);
  var r2 = evaluateFeedbackOutcome_(2);
  var r5 = evaluateFeedbackOutcome_(5);
  var rBad = evaluateFeedbackOutcome_(6);
  record(
    'Reopen rule: 1-2 stars reopen, 5 stars stay closed, invalid rejected',
    r1.valid && r1.shouldReopen && r2.valid && r2.shouldReopen && r5.valid && !r5.shouldReopen && !rBad.valid,
    { r1: r1, r2: r2, r5: r5, rBad: rBad }
  );

  var analytics = computeFeedbackAnalytics_(
    [
      { feedback_id: 'FBK-1', ticket_id: 'TKT-000001', rating: 5, comment: 'Fast fix', created_at: '2026-12-12T10:00:00Z' },
      { feedback_id: 'FBK-2', ticket_id: 'TKT-000002', rating: 1, comment: 'Still blocked', created_at: '2026-12-12T11:00:00Z' },
      { feedback_id: 'FBK-3', ticket_id: 'TKT-000003', rating: 4, comment: 'Good', created_at: '2026-12-12T09:00:00Z' }
    ],
    [
      { ticket_id: 'TKT-000001', department_id: 'DEPT-ACCOUNTS', category: 'fee_issue', status: 'Resolved', roll_no: 'R1', summary: 'Fee receipt' },
      { ticket_id: 'TKT-000002', department_id: 'DEPT-ACCOUNTS', category: 'fee_issue', status: 'In Progress', roll_no: 'R2', summary: 'Fee unpaid' },
      { ticket_id: 'TKT-000003', department_id: 'DEPT-IT', category: 'portal_issue', status: 'Resolved', roll_no: 'R3', summary: 'Login fix' }
    ],
    [
      { department_id: 'DEPT-ACCOUNTS', name: 'Accounts' },
      { department_id: 'DEPT-IT', name: 'IT' }
    ]
  );

  var accountsStats = analytics.department_ratings.filter(function (d) { return d.department_id === 'DEPT-ACCOUNTS'; })[0];
  var itStats = analytics.department_ratings.filter(function (d) { return d.department_id === 'DEPT-IT'; })[0];
  record(
    'Computes average rating per department and low-rated ticket list',
    accountsStats && accountsStats.average_rating === 3 &&
      accountsStats.low_rating_count === 1 &&
      itStats && itStats.average_rating === 4 &&
      analytics.low_rated_tickets.length === 1 &&
      analytics.low_rated_tickets[0].ticket_id === 'TKT-000002',
    analytics
  );

  var summary = { passed: passed, failed: failed, total: results.length, results: results };
  Logger.log('Feedback test summary: ' + passed + '/' + results.length + ' passed.');
  return summary;
}

/**
 * Runs 6 multilingual tests covering:
 * - Hindi, Odia, Telugu Unicode and mixed-language classification with AI off
 * - normalizeTargetLanguage_ mapping
 * - translateText + localizeMessagesForStudent_ fallback with LanguageApp.translate
 *
 * @return {Object} { passed, failed, total, results }
 */
function runMultilingualTests() {
  var results = [];
  var passed = 0;
  var failed = 0;

  function record(name, ok, detail) {
    if (ok) passed++;
    else failed++;
    var entry = { name: name, ok: ok, detail: detail };
    results.push(entry);
    Logger.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + ' -> ' + JSON.stringify(entry));
  }

  var cases = [
    {
      name: 'Hindi Unicode fee issue (AI off)',
      text: 'मेरा सेमेस्टर फीस का पैसा बैंक से कट गया है लेकिन रसीद नहीं मिली',
      expectedLang: 'hi',
      expectedCategory: 'fee_issue',
      expectedDept: 'DEPT-ACCOUNTS'
    },
    {
      name: 'Odia Unicode exam hall ticket issue (AI off)',
      text: 'ମୋର ପରୀକ୍ଷା ହଲ୍ ଟିକେଟ୍ ଡାଉନଲୋଡ୍ ହେଉନାହିଁ',
      expectedLang: 'or',
      expectedCategory: 'exam_issue',
      expectedDept: 'DEPT-EXAM'
    },
    {
      name: 'Telugu Unicode hostel fee issue (AI off)',
      text: 'నా హాస్టల్ ఫీజు బ్యాలెన్స్ తప్పుగా చూపిస్తోంది',
      expectedLang: 'te',
      expectedCategory: 'hostel_fee_issue',
      expectedDept: 'DEPT-HOSTEL'
    },
    {
      name: 'Mixed Hindi-English attendance shortage (AI off)',
      text: 'Sir mera medical leave approved tha phir bhi haziri absent lag gaya',
      expectedLang: 'hi-en',
      expectedCategory: 'attendance_issue',
      expectedDept: 'DEPT-ACADEMIC'
    }
  ];

  for (var i = 0; i < cases.length; i++) {
    var tc = cases[i];
    var out = classify(tc.text, { useAi: false });
    record(
      tc.name,
      out.category === tc.expectedCategory &&
        out.department_id === tc.expectedDept &&
        out.language === tc.expectedLang,
      out
    );
  }

  record(
    'Normalizes mixed/regional language codes to canonical codes',
    normalizeTargetLanguage_('hi-en') === 'hi' &&
      normalizeTargetLanguage_('or-en') === 'or' &&
      normalizeTargetLanguage_('te-en') === 'te' &&
      normalizeTargetLanguage_('en') === 'en',
    {
      hi: normalizeTargetLanguage_('hi-en'),
      or: normalizeTargetLanguage_('or-en'),
      te: normalizeTargetLanguage_('te-en')
    }
  );

  var msgs = localizeMessagesForStudent_(
    [
      {
        message_id: 'M1',
        sender_role: 'STUDENT',
        sender_id: '2024CS015',
        body: 'मेरा फीस का पैसा कट गया',
        created_at: '2026-12-12T10:00:00Z'
      },
      {
        message_id: 'M2',
        sender_role: 'STAFF',
        sender_id: 'accounts@college.edu',
        body: 'Please share your UTR reference number.',
        created_at: '2026-12-12T10:05:00Z'
      },
      {
        message_id: 'M3',
        sender_role: 'SYSTEM',
        sender_id: 'accounts@college.edu',
        body: '[STATUS] Received -> In Progress',
        created_at: '2026-12-12T10:06:00Z'
      }
    ],
    'hi'
  );
  record(
    'Localizes staff & system messages while preserving original_body and leaving student message untouched',
    msgs.length === 3 &&
      msgs[0].body === 'मेरा फीस का पैसा कट गया' &&
      msgs[1].original_body === 'Please share your UTR reference number.' &&
      msgs[2].original_body === '[STATUS] Received -> In Progress',
    msgs
  );

  var summary = { passed: passed, failed: failed, total: results.length, results: results };
  Logger.log('Multilingual test summary: ' + passed + '/' + results.length + ' passed.');
  return summary;
}

/**
 * Tests Task 12 analytics aggregation (computeAnalytics_) and dynamic
 * scoring weight overrides in calculateUrgency().
 *
 * @return {Object} Summary { passed, failed, total, results }.
 */
function runAnalyticsTests() {
  var results = [];
  var passed = 0;
  var failed = 0;

  function record(name, ok, details) {
    results.push({ name: name, ok: !!ok, details: details });
    if (ok) {
      passed++;
    } else {
      failed++;
    }
  }

  // Case 1: Full analytics computation across synthetic datasets
  var analytics = computeAnalytics_({
    departments: [
      { department_id: 'ACCOUNTS', name: 'Accounts' },
      { department_id: 'IT', name: 'IT' },
    ],
    tickets: [
      {
        ticket_id: 'TKT-000001',
        category: 'fee_issue',
        department_id: 'ACCOUNTS',
        urgency_level: 'Critical',
        status: 'Resolved',
        created_at: '2026-04-01T10:00:00Z',
        updated_at: '2026-04-01T14:00:00Z', // 4 hours
      },
      {
        ticket_id: 'TKT-000002',
        category: 'fee_issue',
        department_id: 'ACCOUNTS',
        urgency_level: 'High',
        status: 'In Progress',
        created_at: '2026-04-02T10:00:00Z',
        updated_at: '2026-04-02T12:00:00Z',
      },
      {
        ticket_id: 'TKT-000003',
        category: 'portal_issue',
        department_id: 'IT',
        urgency_level: 'Medium',
        status: 'Resolved',
        created_at: '2026-04-01T00:00:00Z',
        updated_at: '2026-04-01T02:00:00Z', // 2 hours (avg = 3h)
      },
    ],
    incidents: [
      { incident_id: 'INC-1', status: 'Open' },
      { incident_id: 'INC-2', status: 'Resolved' },
    ],
    faqStats: [
      { helped: true },
      { helped: 'true' },
      { helped: false },
      { helped: 'false' },
    ],
    feedback: [
      { ticket_id: 'TKT-000001', rating: 5 },
      { ticket_id: 'TKT-000002', rating: 3 },
      { ticket_id: 'TKT-000003', rating: 4 },
    ],
  });

  var catCounts = {};
  for (var ci = 0; ci < analytics.tickets_per_category.length; ci++) {
    catCounts[analytics.tickets_per_category[ci].category] =
      analytics.tickets_per_category[ci].count;
  }

  record(
    'Computes open vs resolved and average resolution hours accurately',
    analytics.total_tickets === 3 &&
      analytics.open_vs_resolved.open === 1 &&
      analytics.open_vs_resolved.resolved === 2 &&
      analytics.average_resolution_hours === 3,
    analytics.open_vs_resolved
  );

  record(
    'Aggregates tickets per category, department, and urgency distribution',
    catCounts.fee_issue === 2 &&
      catCounts.portal_issue === 1 &&
      analytics.urgency_distribution.Critical === 1 &&
      analytics.urgency_distribution.High === 1 &&
      analytics.urgency_distribution.Medium === 1 &&
      analytics.tickets_per_department.length === 2 &&
      analytics.tickets_per_department[0].total === 2,
    {
      categories: catCounts,
      depts: analytics.tickets_per_department,
      urgency: analytics.urgency_distribution,
    }
  );

  var deptFeedbackMap = {};
  for (var fi = 0; fi < analytics.feedback_per_department.length; fi++) {
    deptFeedbackMap[analytics.feedback_per_department[fi].department_id] =
      analytics.feedback_per_department[fi];
  }

  record(
    'Computes incidents counts, FAQ deflection rate, and department feedback ratings',
    analytics.incidents_count.total === 2 &&
      analytics.incidents_count.open === 1 &&
      analytics.incidents_count.resolved === 1 &&
      analytics.faq_deflection.total_interactions === 4 &&
      analytics.faq_deflection.deflected_yes === 2 &&
      analytics.faq_deflection.deflection_rate_percent === 50 &&
      analytics.overall_average_rating === 4 &&
      deptFeedbackMap.ACCOUNTS &&
      deptFeedbackMap.ACCOUNTS.average_rating === 4 &&
      deptFeedbackMap.IT &&
      deptFeedbackMap.IT.average_rating === 4,
    {
      incidents: analytics.incidents_count,
      faq: analytics.faq_deflection,
      feedback: analytics.feedback_per_department,
    }
  );

  // Case 2: Empty dataset handling (no NaN / division by zero)
  var emptyAnalytics = computeAnalytics_({
    departments: [],
    tickets: [],
    incidents: [],
    faqStats: [],
    feedback: [],
  });
  record(
    'Handles empty sheets gracefully without NaN values',
    emptyAnalytics.total_tickets === 0 &&
      emptyAnalytics.average_resolution_hours === 0 &&
      emptyAnalytics.faq_deflection.deflection_rate_percent === 0 &&
      emptyAnalytics.overall_average_rating === 0,
    emptyAnalytics
  );

  // Case 3: Custom scoring weights override changes calculated urgency without code edits
  var nowDate = new Date('2026-04-10T10:00:00Z');
  var sampleTicket = {
    category: 'fee_issue',
    created_at: '2026-04-10T09:00:00Z',
  };
  var nearEvent = {
    name: 'Fee Deadline',
    date: '2026-04-11',
    days_until: 1,
    category: 'fee_deadline',
    blocks_exam_or_hall_ticket: true,
  };
  var defaultScore = calculateUrgency(sampleTicket, {
    nextEvent: nearEvent,
    nowDate: nowDate,
  });
  var customScore = calculateUrgency(sampleTicket, {
    nextEvent: nearEvent,
    nowDate: nowDate,
    weights: {
      DEADLINE_1_DAY: 60,
      DEADLINE_7_DAYS: 25,
      DEADLINE_30_DAYS: 10,
      BLOCKS_EXAM_OR_HALL_TICKET: 35,
      WAITING_OVER_24H: 15,
    },
  });
  record(
    'Custom scoring weights override default urgency score dynamically',
    defaultScore.urgency_score === 80 && customScore.urgency_score === 95,
    { defaultScore: defaultScore.urgency_score, customScore: customScore.urgency_score }
  );

  var summary = { passed: passed, failed: failed, total: results.length, results: results };
  Logger.log('Analytics test summary: ' + passed + '/' + results.length + ' passed.');
  return summary;
}
