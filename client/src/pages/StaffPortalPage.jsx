import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import {
  RippleWarningBox,
  StatusBadge,
  TICKET_STATUS_FLOW,
  UrgencyBadge,
} from '../components/TicketBadges';
import StaffTicketDetail from './StaffTicketDetail';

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

const POLL_MS = 8000;

export default function StaffPortalPage({ selectedTicketId, onSelectTicket }) {
  const { user, logout } = useAuth();
  const [subTab, setSubTab] = useState('queue'); // 'queue' | 'incidents'

  const [tickets, setTickets] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // Filters
  const [statusFilter, setStatusFilter] = useState('open');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [search, setSearch] = useState('');
  const [lastPolledAt, setLastPolledAt] = useState(null);

  // Incident resolution state
  const [resolvingId, setResolvingId] = useState('');
  const [resolveMessageByInc, setResolveMessageByInc] = useState({});

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [queueRes, incRes] = await Promise.all([
          api.getStaffQueue({
            status: statusFilter,
            category: categoryFilter,
            department_id:
              user?.role === 'ADMIN' || user?.department_id === 'ALL' ? departmentFilter : '',
            search,
          }),
          api.listIncidents(),
        ]);
        setTickets(queueRes?.tickets || []);
        setDepartments(queueRes?.departments || []);
        setIncidents(incRes?.incidents || []);
        setLastPolledAt(new Date());
        setError('');
      } catch (err) {
        if (!silent) setError(err?.message || 'Failed to load staff portal.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [statusFilter, categoryFilter, departmentFilter, search, user?.role]
  );

  useEffect(() => {
    if (selectedTicketId) return undefined;
    loadData(false);
    const intervalId = setInterval(() => {
      loadData(true);
    }, POLL_MS);
    return () => clearInterval(intervalId);
  }, [loadData, selectedTicketId]);

  async function handleResolveIncident(incidentId) {
    setResolvingId(incidentId);
    setBanner('');
    setError('');
    try {
      const customMsg = resolveMessageByInc[incidentId] || '';
      const res = await api.resolveIncident(incidentId, customMsg);
      setBanner(
        `Resolved ${res.incident_id} and updated ${res.resolved_tickets} linked ticket(s) with student notifications.`
      );
      await loadData(true);
    } catch (err) {
      setError(err?.message || 'Failed to resolve incident.');
    } finally {
      setResolvingId('');
    }
  }

  if (selectedTicketId) {
    return (
      <StaffTicketDetail
        ticketId={selectedTicketId}
        onBack={() => onSelectTicket(null)}
        onTicketUpdated={() => loadData(true)}
      />
    );
  }

  const openIncidentsCount = incidents.filter((i) => i.status !== 'Resolved').length;

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="card border border-black/15 p-5 shadow-sm flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-black/20 bg-neutral-100 px-3 py-1 text-xs font-semibold text-black">
            {user?.role} · {user?.role === 'ADMIN' || user?.department_id === 'ALL' ? 'All Departments' : user?.department_id}
          </div>
          <h2 className="mt-2 text-xl font-bold text-black">Staff Triage Portal</h2>
          <p className="text-xs text-neutral-600">
            Sorted by urgency score (highest first) · Polling every 8s
            {lastPolledAt ? ` · Last updated ${lastPolledAt.toLocaleTimeString()}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => loadData(false)}
            disabled={loading}
            className="btn-secondary rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-60"
          >
            {loading ? 'Refreshing...' : 'Refresh Now'}
          </button>
          <button
            type="button"
            onClick={logout}
            className="btn-secondary rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Sub-navigation: Queue vs Incidents */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('queue')}
          className={`rounded-xl px-4 py-2 text-xs font-semibold ${
            subTab === 'queue' ? 'btn-primary shadow-sm' : 'btn-secondary'
          }`}
        >
          Ticket Queue ({tickets.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('incidents')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
            subTab === 'incidents' ? 'btn-primary shadow-sm' : 'btn-secondary'
          }`}
        >
          <span>Incidents</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              openIncidentsCount > 0
                ? 'bg-red-600 text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {openIncidentsCount} open
          </span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          {error}
        </div>
      )}

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {banner}
        </div>
      )}

      {subTab === 'queue' ? (
        <>
          {/* Filters */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm grid gap-3 sm:grid-cols-4">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticket ID, roll no, text..."
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 sm:col-span-2"
            />

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
            >
              <option value="open">Open Tickets (Active)</option>
              <option value="all">All Statuses</option>
              {TICKET_STATUS_FLOW.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
            >
              <option value="">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {(user?.role === 'ADMIN' || user?.department_id === 'ALL') && (
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                aria-label="Filter by department"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 sm:col-span-2"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Queue List */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {!loading && tickets.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No tickets match the current filters.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {tickets.map((t) => (
                  <li key={t.ticket_id}>
                    <button
                      type="button"
                      onClick={() => onSelectTicket(t.ticket_id)}
                      className="w-full p-4 sm:p-5 text-left hover:bg-slate-50 transition flex flex-col gap-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-indigo-700">
                            {t.ticket_id}
                          </span>
                          <UrgencyBadge level={t.urgency_level} score={t.urgency_score} />
                          <StatusBadge status={t.status} />
                          {t.incident_id && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-800">
                              {t.incident_id}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-500">
                          {t.department} · <span className="font-mono">{t.category}</span>
                        </span>
                      </div>

                      <p className="text-sm font-medium text-slate-900 line-clamp-2">
                        {t.summary || t.english_text || t.text}
                      </p>

                      {(t.urgency_reason || t.deadline_countdown) && (
                        <div className="flex flex-wrap gap-2 text-xs">
                          {t.urgency_reason && (
                            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-700">
                              Reason: {t.urgency_reason}
                            </span>
                          )}
                          {t.deadline_countdown && (
                            <span className="rounded-lg bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                              {t.deadline_countdown}
                            </span>
                          )}
                        </div>
                      )}

                      {t.ripple_warning && (
                        <RippleWarningBox warning={t.ripple_warning} compact />
                      )}

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span>
                          Roll: <strong className="font-mono text-slate-700">{t.roll_no}</strong>
                        </span>
                        <span>
                          Reg:{' '}
                          <strong className="font-mono text-slate-700">{t.registration_no}</strong>
                        </span>
                        <span>
                          Updated: {new Date(t.updated_at || t.created_at).toLocaleString()}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : (
        /* Incidents Tab */
        <div className="space-y-4">
          {incidents.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
              No outbreak incidents detected yet.
            </div>
          ) : (
            incidents.map((inc) => {
              const isResolved = inc.status === 'Resolved';
              return (
                <div
                  key={inc.incident_id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-rose-700">
                          {inc.incident_id}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            isResolved
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {inc.status}
                        </span>
                        <UrgencyBadge level={inc.urgency_level} score={inc.urgency_score} />
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800">
                          {inc.ticket_count} linked tickets
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900">{inc.title}</h3>
                      <p className="text-xs text-slate-500">
                        Routed to <strong className="text-slate-700">{inc.department}</strong> ·
                        Category: <span className="font-mono">{inc.category}</span>
                      </p>
                    </div>
                  </div>

                  {/* Sample Messages */}
                  {inc.sample_messages?.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                      <div className="text-xs font-semibold text-slate-700">Sample Reports</div>
                      <ul className="space-y-1.5 text-xs text-slate-600">
                        {inc.sample_messages.map((sm) => (
                          <li key={sm.ticket_id} className="flex gap-2">
                            <span className="font-mono font-semibold text-indigo-700 shrink-0">
                              {sm.ticket_id}
                            </span>
                            <span>{sm.text}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!isResolved && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center border-t border-slate-100 pt-3">
                      <input
                        type="text"
                        value={resolveMessageByInc[inc.incident_id] || ''}
                        onChange={(e) =>
                          setResolveMessageByInc((prev) => ({
                            ...prev,
                            [inc.incident_id]: e.target.value,
                          }))
                        }
                        placeholder="Optional resolution note sent to all affected students..."
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                      />
                      <button
                        type="button"
                        disabled={resolvingId === inc.incident_id}
                        onClick={() => handleResolveIncident(inc.incident_id)}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 shrink-0"
                      >
                        {resolvingId === inc.incident_id
                          ? 'Resolving All...'
                          : `Resolve all (${inc.ticket_count})`}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
