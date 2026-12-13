/**
 * Config.gs
 * Central configuration for sheet names, urgency scoring weights,
 * urgency thresholds, outbreak detection defaults, and valid categories.
 */

var CONFIG = {
  // Google Sheet tab names (one tab per table; NO Students tab by design)
  SHEETS: {
    TICKETS: 'Tickets',
    DEPARTMENTS: 'Departments',
    STAFF: 'Staff',
    SESSIONS: 'Sessions',
    CALENDAR_EVENTS: 'CalendarEvents',
    RIPPLE_RULES: 'RippleRules',
    INCIDENTS: 'Incidents',
    FAQS: 'FAQs',
    FEEDBACK: 'Feedback',
    MESSAGES: 'Messages',
    NOTIFICATIONS: 'Notifications',
    CORRECTION_EXAMPLES: 'CorrectionExamples',
    SETTINGS: 'Settings',
    FAQ_STATS: 'FaqStats'
  },

  // Urgency scoring weights
  SCORING_WEIGHTS: {
    DEADLINE_1_DAY: 50,
    DEADLINE_7_DAYS: 20,
    DEADLINE_30_DAYS: 5,
    BLOCKS_EXAM_OR_HALL_TICKET: 30,
    WAITING_OVER_24H: 10
  },

  // Urgency level cutoffs (score -> level)
  URGENCY_LEVELS: {
    CRITICAL: { label: 'Critical', min: 80 },
    HIGH: { label: 'High', min: 50, max: 79 },
    MEDIUM: { label: 'Medium', min: 20, max: 49 },
    LOW: { label: 'Low', min: 0, max: 19 }
  },

  // Outbreak / incident clustering defaults
  OUTBREAK_DEFAULTS: {
    THRESHOLD: 15,
    WINDOW_MINUTES: 60,
    SIMILARITY_THRESHOLD: 0.35
  },

  // Supported ticket categories
  CATEGORIES: [
    'fee_issue',
    'attendance_issue',
    'document_issue',
    'hostel_fee_issue',
    'exam_issue',
    'portal_issue',
    'academic_issue',
    'other'
  ],

  // Maps ticket category -> related CalendarEvents categories (ordered by relevance)
  CATEGORY_TO_EVENT_CATEGORIES: {
    fee_issue: ['fee_issue', 'exam_issue'],
    hostel_fee_issue: ['hostel_fee_issue', 'fee_issue', 'exam_issue'],
    exam_issue: ['exam_issue'],
    attendance_issue: ['attendance_issue', 'exam_issue'],
    document_issue: ['document_issue', 'academic_issue'],
    academic_issue: ['academic_issue', 'exam_issue'],
    portal_issue: ['portal_issue', 'exam_issue', 'academic_issue'],
    other: ['other', 'academic_issue']
  },

  // Expected response times shown to students based on urgency level
  EXPECTED_RESPONSE_BY_LEVEL: {
    Critical: 'Within 4 hours',
    High: 'Within 12 hours',
    Medium: 'Within 24 hours',
    Low: 'Within 48 hours'
  },

  // Ticket status values (ordered lifecycle)
  TICKET_STATUSES: [
    'Received',
    'Assigned',
    'In Progress',
    'Resolved'
  ],

  // Staff roles
  ROLES: {
    STAFF: 'STAFF',
    ADMIN: 'ADMIN'
  },

  // Cache TTL (seconds) for FAQs, rules, calendar, settings
  CACHE_TTL_SECONDS: 300,

  // Staff/Admin session lifetime in hours
  SESSION_TTL_HOURS: 12,

  // Short-lived student session lifetime in hours (no login/student DB)
  STUDENT_SESSION_TTL_HOURS: 2,

  // Editable student identifier format rules (keep synced with client/src/config/studentValidation.js)
  STUDENT_ID_RULES: {
    ROLL_NO: {
      minLength: 3,
      maxLength: 24,
      pattern: '^[A-Za-z0-9-]+$',
      description: 'letters, numbers, and hyphens (-)'
    },
    REGISTRATION_NO: {
      minLength: 4,
      maxLength: 28,
      pattern: '^[A-Za-z0-9/-]+$',
      description: 'letters, numbers, slashes (/), and hyphens (-)'
    }
  }
};
