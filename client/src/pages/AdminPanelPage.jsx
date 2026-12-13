import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import AnalyticsCharts from '../components/AnalyticsCharts';
import {
  RippleWarningBox,
  StatusBadge,
  TICKET_STATUS_FLOW,
  UrgencyBadge,
} from '../components/TicketBadges';

const CATEGORIES = [
  'fee_issue',
  'attendance_issue',
  'document_issue',
  'hostel_fee_issue',
  'exam_issue',
  'portal_issue',
  'academic_issue',
  'other',
];

const CATEGORY_TO_DEPT_NAME = {
  fee_issue: 'Accounts',
  exam_issue: 'Exam Cell',
  hostel_fee_issue: 'Hostel',
  portal_issue: 'IT',
  attendance_issue: 'Academic Office',
  document_issue: 'Academic Office',
  academic_issue: 'Academic Office',
  other: 'Academic Office',
};

const EMPTY_EVENT_FORM = {
  event_id: '',
  title: '',
  date: '',
  end_date: '',
  category: 'fee_issue',
  blocks_exam_or_hall_ticket: false,
  description: '',
};

const EMPTY_RULE_FORM = {
  rule_id: '',
  category: 'fee_issue',
  linked_event_category: 'fee_issue',
  event_type: '',
  days_before_threshold: 14,
  warning_text:
    'Your fee issue was sent to {department}. If it is not fixed before {date} ({event}), your hall ticket may be at risk.',
  active: true,
};

const EMPTY_FAQ_FORM = {
  faq_id: '',
  category: 'fee_issue',
  language: 'en',
  question: '',
  answer: '',
  keywords: '',
  active: true,
};

const FAQ_LANGUAGES = [
  { code: 'en', label: 'English (en)' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'or', label: 'Odia (or)' },
  { code: 'te', label: 'Telugu (te)' },
];

const ADMIN_TABS = [
  { id: 'analytics', label: 'Analytics' },
  { id: 'tickets', label: 'All Tickets & Incidents' },
  { id: 'people', label: 'Staff & Departments' },
  { id: 'knowledge', label: 'Calendar, Rules & FAQs' },
  { id: 'settings', label: 'Settings & Demo' },
];

export default function AdminPanelPage({ onSystemStatusChange }) {
  const { user } = useAuth();
  const [adminTab, setAdminTab] = useState('analytics');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState('');
  const [error, setError] = useState('');

  // Core admin datasets
  const [analytics, setAnalytics] = useState(null);
  const [feedbackData, setFeedbackData] = useState(null);
  const [allTickets, setAllTickets] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [events, setEvents] = useState([]);
  const [rippleRules, setRippleRules] = useState([]);
  const [faqs, setFaqs] = useState([]);
  const [systemStatus, setSystemStatus] = useState(null);

  // All Tickets filter state
  const [ticketStatusFilter, setTicketStatusFilter] = useState('all');
  const [ticketDeptFilter, setTicketDeptFilter] = useState('');
  const [ticketCategoryFilter, setTicketCategoryFilter] = useState('');
  const [ticketSearch, setTicketSearch] = useState('');

  // Staff CRUD state
  const [newStaff, setNewStaff] = useState({
    email: '',
    password: '',
    role: 'STAFF',
    department_id: 'DEPT-ACCOUNTS',
  });
  const [resetPwdMap, setResetPwdMap] = useState({});

  // Department CRUD state
  const [deptForm, setDeptForm] = useState({
    isEdit: false,
    department_id: '',
    name: '',
    description: '',
    categories: '',
    sla_hours: 24,
    active: true,
  });

  // Calendar / Ripple / FAQ forms
  const [eventForm, setEventForm] = useState(EMPTY_EVENT_FORM);
  const [csvText, setCsvText] = useState('');
  const [ruleForm, setRuleForm] = useState(EMPTY_RULE_FORM);
  const [faqForm, setFaqForm] = useState(EMPTY_FAQ_FORM);

  // Settings & Demo state
  const [settingsForm, setSettingsForm] = useState({
    simulate_date: '',
    outbreak_threshold: '15',
    outbreak_window_minutes: '60',
    weight_deadline_1_day: '50',
    weight_deadline_7_days: '20',
    weight_deadline_30_days: '5',
    weight_blocks_exam: '30',
    weight_waiting_24h: '10',
  });
  const [demoCount, setDemoCount] = useState(35);
  const [demoText, setDemoText] = useState(
    'Student portal login keeps showing payment gateway error 500 timeout when paying fee'
  );
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
        analyticsRes,
        fbRes,
        queueRes,
        incRes,
        staffRes,
        deptRes,
        calRes,
        rulesRes,
        faqsRes,
        settingsRes,
      ] = await Promise.all([
        api.getAnalytics(),
        api.getLowRatedTickets(),
        api.getStaffQueue({ status: 'all' }),
        api.listIncidents(),
        api.listStaff(),
        api.listDepartments(),
        api.listCalendarEvents(),
        api.listRippleRules(),
        api.listFaqs(),
        api.getSettings(),
      ]);

      setAnalytics(analyticsRes || null);
      setFeedbackData(fbRes || null);
      setAllTickets(queueRes?.tickets || []);
      setIncidents(incRes?.incidents || []);
      setStaffList(staffRes?.staff || []);
      setDepartments(deptRes?.departments || []);
      setEvents(calRes?.events || []);
      setRippleRules(rulesRes?.rules || []);
      setFaqs(faqsRes?.faqs || []);

      if (settingsRes?.settings) {
        setSettingsForm(settingsRes.settings);
      }

      const status = {
        today: calRes?.today || '',
        simulate_date: calRes?.simulate_date || '',
        is_simulated: Boolean(calRes?.simulate_date),
      };
      setSystemStatus(status);
      onSystemStatusChange?.(status);
      setError('');
    } catch (err) {
      setError(err?.message || 'Failed to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [onSystemStatusChange]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredAdminTickets = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return allTickets.filter((t) => {
      if (ticketStatusFilter === 'open' && t.status === 'Resolved') return false;
      if (
        ticketStatusFilter !== 'all' &&
        ticketStatusFilter !== 'open' &&
        t.status !== ticketStatusFilter
      ) {
        return false;
      }
      if (ticketDeptFilter && t.department_id !== ticketDeptFilter) return false;
      if (ticketCategoryFilter && t.category !== ticketCategoryFilter) return false;
      if (q) {
        const hay = `${t.ticket_id} ${t.roll_no} ${t.registration_no} ${t.summary} ${t.english_text} ${t.text}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allTickets, ticketStatusFilter, ticketDeptFilter, ticketCategoryFilter, ticketSearch]);

  const liveRulePreview = useMemo(() => {
    const threshold = Number(ruleForm.days_before_threshold) || 0;
    const matching = events
      .filter((ev) => {
        if (ev.days_until < 0) return false;
        if (ruleForm.linked_event_category && ev.category !== ruleForm.linked_event_category) {
          return false;
        }
        return threshold <= 0 || ev.days_until <= threshold;
      })
      .sort((a, b) => a.days_until - b.days_until);

    const sampleEv = matching[0];
    if (!sampleEv) return { text: '' };
    const dept = CATEGORY_TO_DEPT_NAME[ruleForm.category] || 'Accounts';
    let rendered = String(ruleForm.warning_text || '')
      .replace(/\{date\}/g, sampleEv.start_date)
      .replace(/\{event\}/g, sampleEv.title)
      .replace(/\{days\}/g, String(sampleEv.days_until))
      .replace(/\{department\}/g, dept);
    if (rendered && !/may be at risk/i.test(rendered)) {
      rendered = rendered.replace(/\.+$/, '') + ' — related deadlines or clearance may be at risk.';
    }
    return { text: rendered };
  }, [events, ruleForm]);

  async function runAction(fn, successMsg) {
    setBusy(true);
    setBanner('');
    setError('');
    try {
      const res = await fn();
      if (successMsg) {
        setBanner(typeof successMsg === 'function' ? successMsg(res) : successMsg);
      }
      await loadAll();
      return res;
    } catch (err) {
      setError(err?.message || 'Action failed.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="card border border-black/15 p-5 shadow-sm flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center rounded-full border border-black/20 bg-neutral-100 px-3 py-1 text-xs font-semibold text-black">
            ADMIN Console
          </div>
          <h2 className="mt-2 text-xl font-bold text-black">
            System Analytics, Settings &amp; Administration
          </h2>
          <p className="text-xs text-neutral-600">
            Signed in as <span className="font-semibold text-black">{user?.email}</span> ·
            Effective date: <span className="font-mono font-semibold text-black">{systemStatus?.today || '...'}</span>
          </p>
        </div>

        <button
          type="button"
          disabled={loading || busy}
          onClick={loadAll}
          className="btn-secondary self-start rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
        >
          {loading ? 'Refreshing...' : 'Refresh Data'}
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {ADMIN_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setAdminTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              adminTab === t.id ? 'btn-primary shadow-sm' : 'btn-secondary'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {banner}
        </div>
      )}

      {/* 1. ANALYTICS TAB */}
      {adminTab === 'analytics' && (
        <div className="space-y-6">
          {/* KPI Summary Cards */}
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Total Tickets</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {analytics?.total_tickets ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {analytics?.open_vs_resolved?.open ?? 0} open ·{' '}
                {analytics?.open_vs_resolved?.resolved ?? 0} resolved
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Avg Resolution</div>
              <div className="mt-1 text-2xl font-bold text-indigo-700">
                {analytics?.average_resolution_hours ?? 0}h
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">Across resolved tickets</div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Open vs Resolved</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {analytics?.open_vs_resolved?.open ?? 0} /{' '}
                {analytics?.open_vs_resolved?.resolved ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">Live ratio</div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Incidents</div>
              <div className="mt-1 text-2xl font-bold text-rose-700">
                {analytics?.incidents_count?.total ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {analytics?.incidents_count?.open ?? 0} open ·{' '}
                {analytics?.incidents_count?.resolved ?? 0} resolved
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">FAQ Deflection</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700">
                {analytics?.faq_deflection?.deflection_rate_percent ?? 0}%
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {analytics?.faq_deflection?.deflected_yes ?? 0} /{' '}
                {analytics?.faq_deflection?.total_interactions ?? 0} helped
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Avg Feedback</div>
              <div className="mt-1 text-2xl font-bold text-amber-600">
                {analytics?.overall_average_rating ?? 0} ★
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {analytics?.total_feedback ?? 0} student ratings
              </div>
            </div>
          </div>

          <AnalyticsCharts analytics={analytics} />

          {/* Low-Rated Tickets */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h3 className="text-base font-bold text-slate-900">
              Low-Rated Tickets (1–2 Stars)
            </h3>
            {!feedbackData?.low_rated_tickets?.length ? (
              <p className="text-xs text-slate-500">No low-rated tickets flagged yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {feedbackData.low_rated_tickets.map((item) => (
                  <li key={item.feedback_id} className="py-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-red-700">{item.ticket_id}</span>
                        <span className="rounded-full bg-red-100 px-2 py-0.5 font-bold text-red-800">
                          {item.rating} ★
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                          {item.department}
                        </span>
                      </div>
                      <span className="text-slate-500">
                        Status: <strong className="text-slate-800">{item.status}</strong>
                      </span>
                    </div>
                    {item.comment && <p className="text-slate-800">&ldquo;{item.comment}&rdquo;</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* 2. ALL TICKETS & INCIDENTS HISTORY TAB */}
      {adminTab === 'tickets' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                All Tickets Overview ({filteredAdminTickets.length})
              </h3>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <input
                type="search"
                value={ticketSearch}
                onChange={(e) => setTicketSearch(e.target.value)}
                placeholder="Search ID, roll no, text..."
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
              />
              <select
                value={ticketDeptFilter}
                onChange={(e) => setTicketDeptFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={ticketCategoryFilter}
                onChange={(e) => setTicketCategoryFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
              >
                <option value="">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={ticketStatusFilter}
                onChange={(e) => setTicketStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
              >
                <option value="all">All Statuses</option>
                <option value="open">Open Only</option>
                {TICKET_STATUS_FLOW.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {filteredAdminTickets.length === 0 ? (
              <p className="text-xs text-slate-500">No tickets match the selected filters.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredAdminTickets.map((t) => (
                  <li key={t.ticket_id} className="py-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-indigo-700">{t.ticket_id}</span>
                        <UrgencyBadge level={t.urgency_level} score={t.urgency_score} />
                        <StatusBadge status={t.status} />
                        {t.incident_id && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-800">
                            {t.incident_id}
                          </span>
                        )}
                      </div>
                      <span className="text-slate-500">
                        {t.department} · <span className="font-mono">{t.category}</span>
                      </span>
                    </div>
                    <p className="text-sm text-slate-900">{t.summary || t.english_text || t.text}</p>
                    <div className="text-slate-500">
                      Roll: <span className="font-mono">{t.roll_no}</span> · Reg:{' '}
                      <span className="font-mono">{t.registration_no}</span> · Created:{' '}
                      {new Date(t.created_at).toLocaleString()}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Incidents History */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h3 className="text-base font-bold text-slate-900">
              Incidents History ({incidents.length})
            </h3>
            {incidents.length === 0 ? (
              <p className="text-xs text-slate-500">No incidents recorded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {incidents.map((inc) => (
                  <li key={inc.incident_id} className="py-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-rose-700">{inc.incident_id}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${
                            inc.status === 'Resolved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {inc.status}
                        </span>
                        <span className="font-semibold text-slate-800">{inc.title}</span>
                      </div>
                      <span className="text-slate-500">
                        {inc.department} · {inc.ticket_count} tickets
                      </span>
                    </div>
                    <div className="text-slate-500">
                      First seen: {new Date(inc.first_seen_at).toLocaleString()}
                      {inc.resolved_at
                        ? ` · Resolved: ${new Date(inc.resolved_at).toLocaleString()}`
                        : ''}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* 3. STAFF & DEPARTMENTS TAB */}
      {adminTab === 'people' && (
        <div className="space-y-6">
          {/* Staff Accounts */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Staff &amp; Admin Accounts ({staffList.length})
            </h3>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(() => api.createStaff(newStaff), `Created account ${newStaff.email}.`).then(
                  (res) => {
                    if (res) setNewStaff({ email: '', password: '', role: 'STAFF', department_id: 'DEPT-ACCOUNTS' });
                  }
                );
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 grid gap-3 sm:grid-cols-5"
            >
              <input
                type="email"
                required
                value={newStaff.email}
                onChange={(e) => setNewStaff((s) => ({ ...s, email: e.target.value }))}
                placeholder="staff@college.edu"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newStaff.password}
                onChange={(e) => setNewStaff((s) => ({ ...s, password: e.target.value }))}
                placeholder="Password (min 6)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <select
                value={newStaff.role}
                onChange={(e) => setNewStaff((s) => ({ ...s, role: e.target.value }))}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="STAFF">STAFF</option>
                <option value="ADMIN">ADMIN</option>
              </select>
              <select
                value={newStaff.department_id}
                onChange={(e) => setNewStaff((s) => ({ ...s, department_id: e.target.value }))}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="ALL">ALL</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 sm:col-span-5 sm:justify-self-start disabled:opacity-50"
              >
                Add Staff Account
              </button>
            </form>

            <ul className="divide-y divide-slate-100">
              {staffList.map((st) => (
                <li
                  key={st.email}
                  className="py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900">{st.email}</span>{' '}
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px]">
                      {st.role}
                    </span>{' '}
                    <span className="text-slate-600">{st.department_id}</span>{' '}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        st.active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {st.active ? 'Active' : 'Disabled'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      value={resetPwdMap[st.email] || ''}
                      onChange={(e) =>
                        setResetPwdMap((prev) => ({ ...prev, [st.email]: e.target.value }))
                      }
                      placeholder="New password"
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs w-32"
                    />
                    <button
                      type="button"
                      disabled={busy || !(resetPwdMap[st.email] || '').length >= 6}
                      onClick={() =>
                        runAction(
                          () => api.resetStaffPassword(st.email, resetPwdMap[st.email]),
                          `Password reset for ${st.email}.`
                        ).then((res) => {
                          if (res) setResetPwdMap((p) => ({ ...p, [st.email]: '' }));
                        })
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Reset Pwd
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => api.toggleStaffActive(st.email, !st.active),
                          `${st.email} ${!st.active ? 'enabled' : 'disabled'}.`
                        )
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {st.active ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Departments */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Departments ({departments.length})
            </h3>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fn = deptForm.isEdit
                  ? () => api.updateDepartment(deptForm)
                  : () => api.createDepartment(deptForm);
                runAction(fn, `Saved department ${deptForm.department_id}.`).then((res) => {
                  if (res) {
                    setDeptForm({
                      isEdit: false,
                      department_id: '',
                      name: '',
                      description: '',
                      categories: '',
                      sla_hours: 24,
                      active: true,
                    });
                  }
                });
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 grid gap-3 sm:grid-cols-4"
            >
              <input
                type="text"
                required
                disabled={deptForm.isEdit}
                value={deptForm.department_id}
                onChange={(e) => setDeptForm((d) => ({ ...d, department_id: e.target.value }))}
                placeholder="DEPT-LIBRARY"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
              />
              <input
                type="text"
                required
                value={deptForm.name}
                onChange={(e) => setDeptForm((d) => ({ ...d, name: e.target.value }))}
                placeholder="Department Name"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={deptForm.categories}
                onChange={(e) => setDeptForm((d) => ({ ...d, categories: e.target.value }))}
                placeholder="Categories CSV (e.g. fee_issue)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={1}
                value={deptForm.sla_hours}
                onChange={(e) => setDeptForm((d) => ({ ...d, sla_hours: e.target.value }))}
                placeholder="SLA hours"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={deptForm.description}
                onChange={(e) => setDeptForm((d) => ({ ...d, description: e.target.value }))}
                placeholder="Description"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-3"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  {deptForm.isEdit ? 'Update Dept' : 'Add Dept'}
                </button>
                {deptForm.isEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      setDeptForm({
                        isEdit: false,
                        department_id: '',
                        name: '',
                        description: '',
                        categories: '',
                        sla_hours: 24,
                        active: true,
                      })
                    }
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <ul className="divide-y divide-slate-100">
              {departments.map((d) => (
                <li key={d.department_id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono font-bold text-slate-600">{d.department_id}</span>{' '}
                    <strong className="text-sm text-slate-900">{d.name}</strong> · SLA: {d.sla_hours}h ·{' '}
                    <span className="font-mono text-slate-600">{d.categories}</span>
                    {d.description && <p className="text-slate-500">{d.description}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeptForm({ isEdit: true, ...d })}
                    className="rounded-lg border border-slate-300 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* 4. CALENDAR, RIPPLE RULES & FAQS TAB */}
      {adminTab === 'knowledge' && (
        <div className="space-y-6">
          {/* Calendar Events */}
          <div className="grid gap-5 lg:grid-cols-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fn = eventForm.event_id
                  ? () => api.updateCalendarEvent(eventForm)
                  : () => api.createCalendarEvent(eventForm);
                runAction(fn, 'Saved calendar event and recalculated open tickets.').then((res) => {
                  if (res) setEventForm(EMPTY_EVENT_FORM);
                });
              }}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">
                  {eventForm.event_id ? `Edit Event (${eventForm.event_id})` : 'Add Calendar Event'}
                </h3>
                {eventForm.event_id && (
                  <button
                    type="button"
                    onClick={() => setEventForm(EMPTY_EVENT_FORM)}
                    className="text-xs font-semibold text-slate-500"
                  >
                    Cancel
                  </button>
                )}
              </div>
              <input
                type="text"
                required
                value={eventForm.title}
                onChange={(e) => setEventForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Event name"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="date"
                  required
                  value={eventForm.date}
                  onChange={(e) => setEventForm((f) => ({ ...f, date: e.target.value }))}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="date"
                  value={eventForm.end_date}
                  onChange={(e) => setEventForm((f) => ({ ...f, end_date: e.target.value }))}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <select
                value={eventForm.category}
                onChange={(e) => setEventForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={eventForm.blocks_exam_or_hall_ticket}
                  onChange={(e) =>
                    setEventForm((f) => ({ ...f, blocks_exam_or_hall_ticket: e.target.checked }))
                  }
                />
                Blocks exam or hall ticket
              </label>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                {eventForm.event_id ? 'Save Event' : 'Add Event'}
              </button>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(() => api.importCalendarCsv(csvText), (r) => `Imported ${r.imported} event(s).`).then(
                  (res) => {
                    if (res) setCsvText('');
                  }
                );
              }}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <h3 className="text-base font-bold text-slate-900">Paste CSV Calendar Import</h3>
              <textarea
                rows={6}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={'title,date,category,blocks_exam_or_hall_ticket\nLate Fee Cutoff,2026-12-20,fee_issue,true'}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
              />
              <button
                type="submit"
                disabled={busy || !csvText.trim()}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Import CSV Events
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-base font-bold text-slate-900">Calendar Events ({events.length})</h3>
            <ul className="mt-3 divide-y divide-slate-100">
              {events.map((ev) => (
                <li key={ev.event_id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono text-slate-500">{ev.event_id}</span>{' '}
                    <strong className="text-slate-900">{ev.title}</strong> · {ev.start_date} ·{' '}
                    <span className="font-mono">{ev.category}</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEventForm({
                          event_id: ev.event_id,
                          title: ev.title,
                          date: ev.start_date,
                          end_date: ev.end_date || '',
                          category: ev.category,
                          blocks_exam_or_hall_ticket: Boolean(ev.blocks_exam_or_hall_ticket),
                          description: ev.description || '',
                        })
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => api.deleteCalendarEvent(ev.event_id), `Deleted ${ev.event_id}.`)}
                      className="rounded-lg border border-red-200 px-2.5 py-1 text-red-700"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Ripple Rules */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900">Ripple Risk Rules ({rippleRules.length})</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fn = ruleForm.rule_id
                  ? () => api.updateRippleRule(ruleForm)
                  : () => api.createRippleRule(ruleForm);
                runAction(fn, 'Saved ripple rule and refreshed open tickets.').then((res) => {
                  if (res) setRuleForm(EMPTY_RULE_FORM);
                });
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  value={ruleForm.category}
                  onChange={(e) => setRuleForm((r) => ({ ...r, category: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      Ticket: {c}
                    </option>
                  ))}
                </select>
                <select
                  value={ruleForm.linked_event_category}
                  onChange={(e) => setRuleForm((r) => ({ ...r, linked_event_category: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      Event: {c}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={ruleForm.days_before_threshold}
                  onChange={(e) => setRuleForm((r) => ({ ...r, days_before_threshold: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
              <textarea
                rows={2}
                required
                value={ruleForm.warning_text}
                onChange={(e) => setRuleForm((r) => ({ ...r, warning_text: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              {liveRulePreview.text && <RippleWarningBox warning={liveRulePreview.text} />}
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
              >
                {ruleForm.rule_id ? 'Update Rule' : 'Add Ripple Rule'}
              </button>
            </form>

            <ul className="divide-y divide-slate-100">
              {rippleRules.map((rule) => (
                <li key={rule.rule_id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono text-slate-500">{rule.rule_id}</span>{' '}
                    <strong>{rule.category}</strong> &rarr; {rule.linked_event_category || rule.event_type} (
                    {rule.days_before_threshold}d) · {rule.active ? 'Enabled' : 'Disabled'}
                    <p className="text-slate-600">{rule.warning_text}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => runAction(() => api.toggleRippleRule(rule.rule_id, !rule.active), `Toggled ${rule.rule_id}.`)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1"
                    >
                      {rule.active ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRuleForm({
                          rule_id: rule.rule_id,
                          category: rule.category,
                          linked_event_category: rule.linked_event_category || rule.category,
                          event_type: rule.event_type || '',
                          days_before_threshold: rule.days_before_threshold,
                          warning_text: rule.warning_text,
                          active: rule.active,
                        })
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1"
                    >
                      Edit
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* FAQ Knowledge Base */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900">FAQ Knowledge Base ({faqs.length})</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fn = faqForm.faq_id ? () => api.updateFaq(faqForm) : () => api.createFaq(faqForm);
                runAction(fn, 'Saved FAQ.').then((res) => {
                  if (res) setFaqForm(EMPTY_FAQ_FORM);
                });
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  value={faqForm.category}
                  onChange={(e) => setFaqForm((f) => ({ ...f, category: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={faqForm.language}
                  onChange={(e) => setFaqForm((f) => ({ ...f, language: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {FAQ_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={faqForm.keywords}
                  onChange={(e) => setFaqForm((f) => ({ ...f, keywords: e.target.value }))}
                  placeholder="keywords csv"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
              <input
                type="text"
                required
                value={faqForm.question}
                onChange={(e) => setFaqForm((f) => ({ ...f, question: e.target.value }))}
                placeholder="Question"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                required
                value={faqForm.answer}
                onChange={(e) => setFaqForm((f) => ({ ...f, answer: e.target.value }))}
                placeholder="Answer"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
              >
                {faqForm.faq_id ? 'Update FAQ' : 'Add FAQ'}
              </button>
            </form>

            <ul className="divide-y divide-slate-100">
              {faqs.map((faq) => (
                <li key={faq.faq_id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono text-slate-500">{faq.faq_id}</span>{' '}
                    <strong>{faq.question}</strong> ({faq.category} · {faq.language || 'en'})
                    <p className="text-slate-600">{faq.answer}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFaqForm({
                          faq_id: faq.faq_id,
                          category: faq.category,
                          language: faq.language || 'en',
                          question: faq.question,
                          answer: faq.answer,
                          keywords: faq.keywords || '',
                          active: Boolean(faq.active),
                        })
                      }
                      className="rounded-lg border border-slate-300 px-2.5 py-1"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => api.deleteFaq(faq.faq_id), `Deleted ${faq.faq_id}.`)}
                      className="rounded-lg border border-red-200 px-2.5 py-1 text-red-700"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* 5. SETTINGS & DEMO TAB */}
      {adminTab === 'settings' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(
                () => api.updateSettings(settingsForm),
                (r) =>
                  `Settings saved and active immediately (recalculated ${r.recalculated?.updated_count ?? 0} open tickets).`
              );
            }}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">
                System Settings (No Code Edits Required)
              </h3>
              <p className="text-xs text-slate-600">
                Saving updates <code className="font-mono">Settings</code>, clears caches, and
                immediately re-scores open tickets and outbreak clusters.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Simulate Date</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="date"
                    value={settingsForm.simulate_date}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, simulate_date: e.target.value }))
                    }
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setSettingsForm((s) => ({ ...s, simulate_date: '' }))}
                    className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs text-slate-700"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Outbreak Threshold (tickets)
                </label>
                <input
                  type="number"
                  min={2}
                  max={500}
                  value={settingsForm.outbreak_threshold}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, outbreak_threshold: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Outbreak Window (minutes)
                </label>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={settingsForm.outbreak_window_minutes}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, outbreak_window_minutes: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Urgency Scoring Weights
              </h4>
              <div className="mt-2 grid gap-3 sm:grid-cols-5">
                {[
                  { key: 'weight_deadline_1_day', label: 'Deadline <= 1d' },
                  { key: 'weight_deadline_7_days', label: 'Deadline <= 7d' },
                  { key: 'weight_deadline_30_days', label: 'Deadline <= 30d' },
                  { key: 'weight_blocks_exam', label: 'Blocks Exam/Hall' },
                  { key: 'weight_waiting_24h', label: 'Waiting > 24h' },
                ].map((w) => (
                  <div key={w.key}>
                    <label className="block text-xs font-medium text-slate-600">{w.label}</label>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={settingsForm[w.key]}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, [w.key]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-purple-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Settings & Recalculate'}
            </button>
          </form>

          {/* Outbreak Demo */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h3 className="text-base font-bold text-slate-900">Outbreak Detector Demo</h3>
            <div className="grid gap-3 sm:grid-cols-4">
              <input
                type="number"
                min={1}
                max={100}
                value={demoCount}
                onChange={(e) => setDemoCount(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={demoText}
                onChange={(e) => setDemoText(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:col-span-3"
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () => api.runOutbreakDemo(Number(demoCount) || 35, demoText),
                    (r) =>
                      `Demo created ${r.created_tickets} tickets -> ${r.outbreak?.new_incidents ?? 0} new incident(s).`
                  )
                }
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Run outbreak demo ({demoCount} tickets)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () => api.resetOutbreakDemo(),
                    (r) => `Cleared ${r.removed_tickets} demo ticket(s) and ${r.removed_incidents} incident(s).`
                  )
                }
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Reset demo data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
