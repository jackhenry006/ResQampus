const API_URL = String(import.meta.env.VITE_API_URL || '').trim();

let inMemoryToken = '';
let unauthorizedHandler = null;

export class ApiError extends Error {
  constructor(message, { isUnauthorized = false, status = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.isUnauthorized = isUnauthorized;
    this.status = status;
  }
}

export function setApiToken(token) {
  inMemoryToken = token ? String(token) : '';
}

export function getApiToken() {
  return inMemoryToken;
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

/**
 * Sends a POST request to the Apps Script Web App router:
 *   body: { action, token, data }
 * Uses Content-Type: text/plain to avoid CORS preflight.
 *
 * @param {string} action
 * @param {Object} data
 * @param {string=} tokenOverride Optional explicit token (pass '' to force unauthenticated)
 * @return {Promise<*>} Unwrapped `data` field when `ok === true`
 */
export async function callApi(action, data = {}, tokenOverride = undefined) {
  if (!API_URL) {
    throw new ApiError(
      import.meta.env.PROD
        ? 'VITE_API_URL is not configured. Add VITE_API_URL in Vercel Project Settings -> Environment Variables and trigger a Redeploy.'
        : 'VITE_API_URL is not configured. Copy client/.env.example to client/.env and restart Vite.'
    );
  }

  const token = tokenOverride !== undefined ? tokenOverride : inMemoryToken;

  let response;
  try {
    response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({ action, token, data }),
    });
  } catch (networkErr) {
    throw new ApiError(
      `Network error contacting backend: ${networkErr?.message || 'request failed'}`
    );
  }

  if (!response.ok) {
    throw new ApiError(`Server returned HTTP ${response.status}`, {
      status: response.status,
    });
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError('Invalid JSON response received from backend.');
  }

  if (!payload || payload.ok !== true) {
    const message = payload?.error || 'Request failed.';
    const isUnauthorized = /^Unauthorized:/i.test(message);
    if (isUnauthorized && tokenOverride === undefined && unauthorizedHandler) {
      unauthorizedHandler(message);
    }
    throw new ApiError(message, { isUnauthorized });
  }

  return payload.data;
}

export const api = {
  health: () => callApi('health', {}, ''),
  login: (email, password) => callApi('auth.login', { email, password }, ''),
  logout: (token) => callApi('auth.logout', {}, token),
  me: (tokenOverride) => callApi('auth.me', {}, tokenOverride),
  adminPing: (tokenOverride) => callApi('admin.ping', {}, tokenOverride),
  studentSession: (roll_no, registration_no) =>
    callApi('studentSession', { roll_no, registration_no }, ''),
  studentMyTickets: (studentToken, language = '') =>
    callApi('getMyTickets', language ? { language } : {}, studentToken),
  getMyTickets: (studentToken, language = '') =>
    callApi('getMyTickets', language ? { language } : {}, studentToken),
  createTicket: (studentToken, text, preferred_language = '') =>
    callApi('createTicket', preferred_language ? { text, preferred_language } : { text }, studentToken),
  getTicket: (token, ticket_id, language = '') =>
    callApi('getTicket', language ? { ticket_id, language } : { ticket_id }, token),
  getStaffQueue: (filters = {}, tokenOverride) =>
    callApi('getStaffQueue', filters, tokenOverride),
  replyToTicket: (ticket_id, body, tokenOverride) =>
    callApi('replyToTicket', { ticket_id, body }, tokenOverride),
  addMessage: (studentToken, ticket_id, body) =>
    callApi('addMessage', { ticket_id, body }, studentToken),
  updateStatus: (ticket_id, status, note = '', tokenOverride) =>
    callApi('updateStatus', { ticket_id, status, note }, tokenOverride),
  reassignTicket: (ticket_id, department_id, category = '', tokenOverride) =>
    callApi('reassignTicket', { ticket_id, department_id, category }, tokenOverride),
  getNotifications: (tokenOverride) =>
    callApi('getNotifications', {}, tokenOverride),
  markNotificationsRead: (notification_ids = [], tokenOverride) =>
    callApi('markNotificationsRead', { notification_ids }, tokenOverride),
  getSystemStatus: () => callApi('getSystemStatus', {}, ''),
  setSimulateDate: (simulate_date, tokenOverride) =>
    callApi('setSimulateDate', { simulate_date }, tokenOverride),
  listCalendarEvents: (tokenOverride) =>
    callApi('listCalendarEvents', {}, tokenOverride),
  createCalendarEvent: (eventData, tokenOverride) =>
    callApi('createCalendarEvent', eventData, tokenOverride),
  updateCalendarEvent: (eventData, tokenOverride) =>
    callApi('updateCalendarEvent', eventData, tokenOverride),
  deleteCalendarEvent: (event_id, tokenOverride) =>
    callApi('deleteCalendarEvent', { event_id }, tokenOverride),
  importCalendarCsv: (csv, tokenOverride) =>
    callApi('importCalendarCsv', { csv }, tokenOverride),
  recalculateUrgency: (tokenOverride) =>
    callApi('recalculateUrgency', {}, tokenOverride),
  listRippleRules: (tokenOverride) =>
    callApi('listRippleRules', {}, tokenOverride),
  createRippleRule: (ruleData, tokenOverride) =>
    callApi('createRippleRule', ruleData, tokenOverride),
  updateRippleRule: (ruleData, tokenOverride) =>
    callApi('updateRippleRule', ruleData, tokenOverride),
  toggleRippleRule: (rule_id, active, tokenOverride) =>
    callApi('toggleRippleRule', { rule_id, active }, tokenOverride),
  previewRippleWarning: (ruleData, tokenOverride) =>
    callApi('previewRippleWarning', ruleData, tokenOverride),
  listIncidents: (tokenOverride) =>
    callApi('listIncidents', {}, tokenOverride),
  resolveIncident: (incident_id, message = '', tokenOverride) =>
    callApi('resolveIncident', { incident_id, message }, tokenOverride),
  runOutbreakDemo: (count = 35, text = '', tokenOverride) =>
    callApi('runOutbreakDemo', { count, text }, tokenOverride),
  resetOutbreakDemo: (tokenOverride) =>
    callApi('resetOutbreakDemo', {}, tokenOverride),
  searchFaq: (query, language = 'en') =>
    callApi('searchFaq', { query, language }, ''),
  recordFaqFeedback: (payload) =>
    callApi('recordFaqFeedback', payload, ''),
  getStudentQuickInfo: () =>
    callApi('getStudentQuickInfo', {}, ''),
  listFaqs: (tokenOverride) =>
    callApi('listFaqs', {}, tokenOverride),
  createFaq: (faqData, tokenOverride) =>
    callApi('createFaq', faqData, tokenOverride),
  updateFaq: (faqData, tokenOverride) =>
    callApi('updateFaq', faqData, tokenOverride),
  deleteFaq: (faq_id, tokenOverride) =>
    callApi('deleteFaq', { faq_id }, tokenOverride),
  submitFeedback: (studentToken, ticket_id, rating, comment = '') =>
    callApi('submitFeedback', { ticket_id, rating, comment }, studentToken),
  getLowRatedTickets: (tokenOverride) =>
    callApi('getLowRatedTickets', {}, tokenOverride),
  getAnalytics: (tokenOverride) =>
    callApi('getAnalytics', {}, tokenOverride),
  listStaff: (tokenOverride) =>
    callApi('listStaff', {}, tokenOverride),
  createStaff: (staffData, tokenOverride) =>
    callApi('createStaff', staffData, tokenOverride),
  toggleStaffActive: (email, active, tokenOverride) =>
    callApi('toggleStaffActive', { email, active }, tokenOverride),
  resetStaffPassword: (email, new_password, tokenOverride) =>
    callApi('resetStaffPassword', { email, new_password }, tokenOverride),
  listDepartments: (tokenOverride) =>
    callApi('listDepartments', {}, tokenOverride),
  createDepartment: (deptData, tokenOverride) =>
    callApi('createDepartment', deptData, tokenOverride),
  updateDepartment: (deptData, tokenOverride) =>
    callApi('updateDepartment', deptData, tokenOverride),
  getSettings: (tokenOverride) =>
    callApi('getSettings', {}, tokenOverride),
  updateSettings: (settingsData, tokenOverride) =>
    callApi('updateSettings', settingsData, tokenOverride),
};
