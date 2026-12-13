/**
 * Setup.gs
 * Idempotent database schema initializer and demo data seeder.
 * Creates all 13 required tabs with header rows (never creates a Students tab).
 */

var TABLE_SCHEMAS = {
  Tickets: [
    'ticket_id',
    'roll_no',
    'registration_no',
    'text',
    'original_language',
    'english_text',
    'category',
    'department_id',
    'urgency_score',
    'urgency_level',
    'urgency_reason',
    'status',
    'incident_id',
    'ripple_warning',
    'fingerprint',
    'summary',
    'created_at',
    'updated_at'
  ],
  Departments: [
    'department_id',
    'name',
    'description',
    'categories',
    'sla_hours',
    'active'
  ],
  Staff: [
    'email',
    'password_hash',
    'salt',
    'role',
    'department_id',
    'active'
  ],
  Sessions: [
    'token',
    'email',
    'role',
    'department_id',
    'expires_at',
    'created_at'
  ],
  CalendarEvents: [
    'event_id',
    'title',
    'event_type',
    'category',
    'start_date',
    'end_date',
    'blocks_exam_or_hall_ticket',
    'description'
  ],
  RippleRules: [
    'rule_id',
    'category',
    'linked_event_category',
    'event_type',
    'days_before_threshold',
    'warning_text',
    'active'
  ],
  Incidents: [
    'incident_id',
    'category',
    'department_id',
    'title',
    'status',
    'ticket_count',
    'first_seen_at',
    'last_seen_at',
    'resolved_at'
  ],
  FAQs: [
    'faq_id',
    'category',
    'language',
    'question',
    'answer',
    'keywords',
    'active'
  ],
  FaqStats: [
    'stat_id',
    'faq_id',
    'query',
    'helped',
    'category',
    'language',
    'created_at'
  ],
  Feedback: [
    'feedback_id',
    'ticket_id',
    'rating',
    'comment',
    'helpful',
    'created_at'
  ],
  Messages: [
    'message_id',
    'ticket_id',
    'sender_role',
    'sender_id',
    'body',
    'created_at'
  ],
  Notifications: [
    'notification_id',
    'recipient_role',
    'recipient_id',
    'ticket_id',
    'type',
    'title',
    'body',
    'is_read',
    'created_at'
  ],
  CorrectionExamples: [
    'example_id',
    'ticket_id',
    'text',
    'predicted_category',
    'corrected_category',
    'predicted_department_id',
    'corrected_department_id',
    'corrected_by',
    'created_at'
  ],
  Settings: [
    'key',
    'value',
    'description',
    'updated_at'
  ]
};

/**
 * Formats a Date offset by days from baseDate as YYYY-MM-DD.
 *
 * @param {Date} baseDate
 * @param {number} offsetDays
 * @return {string}
 */
function formatDateOffset_(baseDate, offsetDays) {
  var d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offsetDays);
  var yyyy = d.getFullYear();
  var mm = String(d.getMonth() + 1);
  if (mm.length < 2) mm = '0' + mm;
  var dd = String(d.getDate());
  if (dd.length < 2) dd = '0' + dd;
  return yyyy + '-' + mm + '-' + dd;
}

/**
 * Ensures a sheet exists and has its header row in row 1.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} name
 * @param {Array<string>} headers
 * @return {GoogleAppsScript.Spreadsheet.Sheet}
 */
function ensureSheetWithHeaders_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

/**
 * Creates all database tabs with headers and seeds demo data into empty tables.
 * Safe to run multiple times; existing data rows are preserved.
 *
 * @return {Object} Summary of setup actions
 */
function setupAll() {
  var ss = getSpreadsheet_();
  var createdOrVerified = [];
  var seededCounts = {};

  var sheetNames = Object.keys(TABLE_SCHEMAS);
  for (var i = 0; i < sheetNames.length; i++) {
    var tabName = sheetNames[i];
    ensureSheetWithHeaders_(ss, tabName, TABLE_SCHEMAS[tabName]);
    createdOrVerified.push(tabName);
  }
  ensureColumn_(CONFIG.SHEETS.TICKETS, 'urgency_reason');
  ensureColumn_(CONFIG.SHEETS.RIPPLE_RULES, 'linked_event_category');
  ensureColumn_(CONFIG.SHEETS.FAQS, 'language');
  ensureColumn_(CONFIG.SHEETS.STAFF, 'active');

  // Seed Settings first so getToday() can read Settings cleanly
  seededCounts.Settings = seedIfEmpty_(CONFIG.SHEETS.SETTINGS, buildSeedSettings_());
  seededCounts.Departments = seedIfEmpty_(CONFIG.SHEETS.DEPARTMENTS, buildSeedDepartments_());
  seededCounts.CalendarEvents = seedIfEmpty_(CONFIG.SHEETS.CALENDAR_EVENTS, buildSeedCalendarEvents_());
  seededCounts.RippleRules = seedIfEmpty_(CONFIG.SHEETS.RIPPLE_RULES, buildSeedRippleRules_());
  seededCounts.FAQs = seedIfEmpty_(CONFIG.SHEETS.FAQS, buildSeedFaqs_());
  seededCounts.Staff = seedDemoStaff().added;

  return {
    ok: true,
    tabs: createdOrVerified,
    seeded: seededCounts
  };
}

/**
 * Seeds rows into a sheet only if it currently contains only the header row.
 *
 * @param {string} sheetName
 * @param {Array<Object>} rows
 * @return {number} Number of rows seeded
 */
function seedIfEmpty_(sheetName, rows) {
  var sheet = getSheet(sheetName);
  if (sheet.getLastRow() > 1) {
    return 0;
  }
  return appendRows(sheetName, rows);
}

/**
 * Demo seed: 5 college departments.
 * @return {Array<Object>}
 */
function buildSeedDepartments_() {
  return [
    {
      department_id: 'DEPT-ACCOUNTS',
      name: 'Accounts',
      description: 'Tuition fee payments, payment receipts, refunds, and scholarship disbursements.',
      categories: 'fee_issue',
      sla_hours: 24,
      active: true
    },
    {
      department_id: 'DEPT-EXAM',
      name: 'Exam Cell',
      description: 'Hall tickets, examination schedules, marksheets, and re-evaluation requests.',
      categories: 'exam_issue',
      sla_hours: 24,
      active: true
    },
    {
      department_id: 'DEPT-HOSTEL',
      name: 'Hostel',
      description: 'Hostel fee dues, room allotment, mess billing, and hostel maintenance.',
      categories: 'hostel_fee_issue',
      sla_hours: 48,
      active: true
    },
    {
      department_id: 'DEPT-IT',
      name: 'IT',
      description: 'Student portal login, campus Wi-Fi, LMS access, and college email accounts.',
      categories: 'portal_issue',
      sla_hours: 12,
      active: true
    },
    {
      department_id: 'DEPT-ACADEMIC',
      name: 'Academic Office',
      description: 'Attendance records, bonafide/TC documents, course registration, and academic advising.',
      categories: 'attendance_issue,document_issue,academic_issue,other',
      sla_hours: 48,
      active: true
    }
  ];
}

/**
 * Demo seed: College calendar events relative to current date so deadline scoring works immediately.
 * @return {Array<Object>}
 */
function buildSeedCalendarEvents_() {
  var today = new Date();
  return [
    {
      event_id: 'CAL-001',
      title: 'Semester Tuition Fee Payment Deadline',
      event_type: 'fee_deadline',
      category: 'fee_issue',
      start_date: formatDateOffset_(today, 2),
      end_date: formatDateOffset_(today, 2),
      blocks_exam_or_hall_ticket: true,
      description: 'Last date to clear semester tuition dues without late fine or hall ticket hold.'
    },
    {
      event_id: 'CAL-002',
      title: 'Hall Ticket Issue Date',
      event_type: 'hall_ticket_issue',
      category: 'exam_issue',
      start_date: formatDateOffset_(today, 5),
      end_date: formatDateOffset_(today, 8),
      blocks_exam_or_hall_ticket: true,
      description: 'Window for downloading and verifying end-semester examination hall tickets.'
    },
    {
      event_id: 'CAL-003',
      title: 'End-Semester Theory Examinations',
      event_type: 'exam_date',
      category: 'exam_issue',
      start_date: formatDateOffset_(today, 10),
      end_date: formatDateOffset_(today, 22),
      blocks_exam_or_hall_ticket: true,
      description: 'Official university end-semester examination schedule.'
    },
    {
      event_id: 'CAL-004',
      title: 'Merit & Need Scholarship Renewal Deadline',
      event_type: 'scholarship_deadline',
      category: 'document_issue',
      start_date: formatDateOffset_(today, 18),
      end_date: formatDateOffset_(today, 18),
      blocks_exam_or_hall_ticket: false,
      description: 'Final submission date for bonafide and income certificates for scholarship renewal.'
    },
    {
      event_id: 'CAL-005',
      title: 'Next Semester Course Registration Last Date',
      event_type: 'registration_deadline',
      category: 'academic_issue',
      start_date: formatDateOffset_(today, 25),
      end_date: formatDateOffset_(today, 25),
      blocks_exam_or_hall_ticket: false,
      description: 'Deadline for completing elective selection and semester course registration.'
    }
  ];
}

/**
 * Demo seed: Ripple rules covering fee, attendance, document, and hostel categories.
 * Always phrased as "may be at risk" using only ticket category + calendar events.
 *
 * @return {Array<Object>}
 */
function buildSeedRippleRules_() {
  return [
    {
      rule_id: 'RIP-001',
      category: 'fee_issue',
      linked_event_category: 'fee_issue',
      event_type: 'fee_deadline',
      days_before_threshold: 14,
      warning_text: 'Your fee issue was sent to {department}. If it is not fixed before {date} ({event}), your hall ticket or exam eligibility may be at risk.',
      active: true
    },
    {
      rule_id: 'RIP-002',
      category: 'attendance_issue',
      linked_event_category: 'exam_issue',
      event_type: 'exam_date',
      days_before_threshold: 21,
      warning_text: 'Your attendance issue was sent to {department}. Before {date} ({event}), hall ticket clearance or exam eligibility may be at risk.',
      active: true
    },
    {
      rule_id: 'RIP-003',
      category: 'document_issue',
      linked_event_category: 'document_issue',
      event_type: 'scholarship_deadline',
      days_before_threshold: 30,
      warning_text: 'Your document issue was sent to {department}. Before {date} ({event}), scholarship verification or disbursement may be at risk.',
      active: true
    },
    {
      rule_id: 'RIP-004',
      category: 'hostel_fee_issue',
      linked_event_category: 'exam_issue',
      event_type: 'hall_ticket_issue',
      days_before_threshold: 14,
      warning_text: 'Your hostel fee issue was sent to {department}. Before {date} ({event}), no-dues clearance for hall ticket issuance may be at risk.',
      active: true
    }
  ];
}

/**
 * Demo seed: 10 common student helpdesk FAQs.
 * @return {Array<Object>}
 */
function buildSeedFaqs_() {
  return [
    {
      faq_id: 'FAQ-001',
      category: 'fee_issue',
      question: 'My online fee payment was debited from my bank, but the portal still shows unpaid.',
      answer: 'Bank reconciliation typically takes 24 to 48 working hours. Keep your UTR or transaction reference number ready and submit a ticket to Accounts if it does not update after 2 working days.',
      keywords: 'fee,payment,debited,unpaid,receipt,utr,transaction',
      active: true
    },
    {
      faq_id: 'FAQ-002',
      category: 'fee_issue',
      question: 'How do I download my official semester fee receipt?',
      answer: 'Go to Student Portal -> Finance -> Payment History and click Download Receipt next to the completed transaction.',
      keywords: 'fee,receipt,download,invoice,accounts',
      active: true
    },
    {
      faq_id: 'FAQ-003',
      category: 'attendance_issue',
      question: 'My attendance was not marked for an approved medical or duty leave.',
      answer: 'Submit your approved leave letter or duty certificate signed by your faculty advisor to the Academic Office within 7 days of returning.',
      keywords: 'attendance,medical,duty leave,absent,shortage',
      active: true
    },
    {
      faq_id: 'FAQ-004',
      category: 'exam_issue',
      question: 'I cannot download my exam hall ticket.',
      answer: 'Check whether the hall ticket release window has started on the college calendar and ensure no department holds are listed. Contact the Exam Cell immediately if the exam is within 7 days.',
      keywords: 'hall ticket,admit card,exam,download,blocked',
      active: true
    },
    {
      faq_id: 'FAQ-005',
      category: 'exam_issue',
      question: 'How do I apply for answer script re-evaluation or recounting?',
      answer: 'Re-evaluation applications open via the Exam Cell portal for 7 days after result publication along with the prescribed per-paper fee.',
      keywords: 'revaluation,rechecking,marks,exam,result',
      active: true
    },
    {
      faq_id: 'FAQ-006',
      category: 'document_issue',
      question: 'How long does it take to get a Bonafide Certificate?',
      answer: 'Standard Bonafide Certificates are issued by the Academic Office within 2 to 3 working days after request submission.',
      keywords: 'bonafide,certificate,document,scholarship,bank',
      active: true
    },
    {
      faq_id: 'FAQ-007',
      category: 'hostel_fee_issue',
      question: 'My hostel mess or room fee shows an incorrect balance.',
      answer: 'Share your hostel block, room number, and payment receipt reference in a ticket to the Hostel office for ledger verification.',
      keywords: 'hostel,mess,fee,dues,room,refund',
      active: true
    },
    {
      faq_id: 'FAQ-008',
      category: 'portal_issue',
      question: 'I am locked out of the student portal or forgot my password.',
      answer: 'Use the Forgot Password link on the portal login page. If your recovery email is inactive, raise a ticket with IT including your roll number and registration number.',
      keywords: 'portal,login,password,locked,otp,it',
      active: true
    },
    {
      faq_id: 'FAQ-009',
      category: 'portal_issue',
      question: 'Campus Wi-Fi or LMS is not accepting my credentials.',
      answer: 'Verify that you are using your institutional ID without extra spaces. Report persistent authentication errors or device MAC blocks to IT.',
      keywords: 'wifi,lms,moodle,login,network,it',
      active: true
    },
    {
      faq_id: 'FAQ-010',
      category: 'academic_issue',
      question: 'How do I request an elective change or course registration correction?',
      answer: 'Elective and registration changes must be submitted to the Academic Office before the course registration last date listed in the academic calendar.',
      keywords: 'course,registration,elective,subject,add,drop,academic',
      active: true
    }
  ];
}

/**
 * Demo seed: System settings including simulate_date (empty) and outbreak defaults.
 * @return {Array<Object>}
 */
function buildSeedSettings_() {
  var nowIso = new Date().toISOString();
  return [
    {
      key: 'simulate_date',
      value: '',
      description: 'Optional YYYY-MM-DD override returned by getToday() for testing deadline urgency.',
      updated_at: nowIso
    },
    {
      key: 'outbreak_threshold',
      value: String(CONFIG.OUTBREAK_DEFAULTS.THRESHOLD),
      description: 'Minimum number of similar tickets within the time window to trigger an outbreak incident.',
      updated_at: nowIso
    },
    {
      key: 'outbreak_window_minutes',
      value: String(CONFIG.OUTBREAK_DEFAULTS.WINDOW_MINUTES),
      description: 'Sliding time window (minutes) for outbreak detection.',
      updated_at: nowIso
    },
    {
      key: 'weight_deadline_1_day',
      value: String(CONFIG.SCORING_WEIGHTS.DEADLINE_1_DAY),
      description: 'Urgency points when deadline is within 1 day.',
      updated_at: nowIso
    },
    {
      key: 'weight_deadline_7_days',
      value: String(CONFIG.SCORING_WEIGHTS.DEADLINE_7_DAYS),
      description: 'Urgency points when deadline is within 7 days.',
      updated_at: nowIso
    },
    {
      key: 'weight_deadline_30_days',
      value: String(CONFIG.SCORING_WEIGHTS.DEADLINE_30_DAYS),
      description: 'Urgency points when deadline is within 30 days.',
      updated_at: nowIso
    },
    {
      key: 'weight_blocks_exam',
      value: String(CONFIG.SCORING_WEIGHTS.BLOCKS_EXAM_OR_HALL_TICKET),
      description: 'Urgency points when issue blocks exam or hall ticket.',
      updated_at: nowIso
    },
    {
      key: 'weight_waiting_24h',
      value: String(CONFIG.SCORING_WEIGHTS.WAITING_OVER_24H),
      description: 'Urgency points when open ticket waits over 24 hours.',
      updated_at: nowIso
    }
  ];
}
