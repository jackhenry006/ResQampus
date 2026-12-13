import { useEffect, useState } from 'react';
import { api } from '../api';
import {
  MessageThread,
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

const QUICK_REPLIES = [
  {
    label: 'Request Document',
    text: 'Please upload or submit your supporting document (e.g., fee payment receipt / UTR reference, approved leave letter, or ID proof) in this thread so we can verify and process your request.',
  },
  {
    label: 'Request More Info',
    text: 'Could you please share a few more details (exact date, course/semester, or error message shown on screen) so we can resolve this quickly?',
  },
  {
    label: 'Working on It',
    text: 'We have verified your request details and are currently coordinating the update. We will update you here shortly.',
  },
];

const POLL_MS = 8000;

export default function StaffTicketDetail({ ticketId, onBack, onTicketUpdated }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Status update state
  const [statusChoice, setStatusChoice] = useState('Assigned');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Reassign state
  const [reassignDeptId, setReassignDeptId] = useState('');
  const [reassignCategory, setReassignCategory] = useState('');
  const [reassigning, setReassigning] = useState(false);

  // Reply state
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [actionBanner, setActionBanner] = useState('');
  const [showOriginalText, setShowOriginalText] = useState(false);

  async function fetchDetail(silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await api.getTicket(undefined, ticketId);
      setDetail(res);
      setError('');
      setStatusChoice((prev) => (silent ? prev : res.ticket.status || 'Received'));
      setReassignDeptId((prev) => (silent ? prev : res.ticket.department_id || ''));
      setReassignCategory((prev) => (silent ? prev : res.ticket.category || 'other'));
    } catch (err) {
      if (!silent) setError(err?.message || 'Failed to load ticket.');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    fetchDetail(false);
    const id = setInterval(() => {
      fetchDetail(true);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [ticketId]);

  async function handleUpdateStatus(e) {
    e.preventDefault();
    setActionBanner('');
    setUpdatingStatus(true);
    try {
      await api.updateStatus(ticketId, statusChoice, statusNote);
      setStatusNote('');
      setActionBanner(`Status updated to "${statusChoice}".`);
      await fetchDetail(true);
      onTicketUpdated?.();
    } catch (err) {
      setError(err?.message || 'Failed to update status.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleReassign(e) {
    e.preventDefault();
    setActionBanner('');
    setReassigning(true);
    try {
      const res = await api.reassignTicket(ticketId, reassignDeptId, reassignCategory);
      setActionBanner(
        `Ticket reassigned to ${res.department} (${res.category}) and saved to CorrectionExamples.`
      );
      await fetchDetail(true);
      onTicketUpdated?.();
    } catch (err) {
      setError(err?.message || 'Failed to reassign ticket.');
    } finally {
      setReassigning(false);
    }
  }

  async function handleSendReply(e) {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean) return;
    setActionBanner('');
    setSendingReply(true);
    try {
      await api.replyToTicket(ticketId, clean);
      setReplyText('');
      setActionBanner('Reply sent and student notified.');
      await fetchDetail(true);
      onTicketUpdated?.();
    } catch (err) {
      setError(err?.message || 'Failed to send reply.');
    } finally {
      setSendingReply(false);
    }
  }

  if (loading && !detail) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Loading ticket {ticketId}...
      </div>
    );
  }

  const ticket = detail?.ticket;
  const messages = detail?.messages || [];
  const departments = detail?.departments || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          &larr; Back to Queue
        </button>
        <span className="text-xs text-slate-500">Auto-refreshing thread every 8s</span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          {error}
        </div>
      )}

      {actionBanner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {actionBanner}
        </div>
      )}

      {ticket && (
        <>
          {/* Ticket Overview Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-base font-bold text-indigo-700">
                  {ticket.ticket_id}
                </span>
                <StatusBadge status={ticket.status} />
                <UrgencyBadge level={ticket.urgency_level} score={ticket.urgency_score} />
              </div>
              <div className="text-xs text-slate-500">
                Department: <strong className="text-slate-800">{ticket.department}</strong> ·
                Category: <span className="font-mono">{ticket.category}</span>
              </div>
            </div>

            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-3">
              <div>
                <span className="text-slate-500">Roll Number</span>
                <div className="mt-0.5 font-mono font-bold text-slate-900">{ticket.roll_no}</div>
              </div>
              <div>
                <span className="text-slate-500">Registration Number</span>
                <div className="mt-0.5 font-mono font-bold text-slate-900">
                  {ticket.registration_no}
                </div>
              </div>
              <div>
                <span className="text-slate-500">Detected Language</span>
                <div className="mt-0.5 font-mono font-semibold text-slate-800">
                  {ticket.original_language || 'en'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  English Text (Staff View)
                </div>
                {ticket.text && ticket.text !== (ticket.english_text || ticket.text) && (
                  <button
                    type="button"
                    onClick={() => setShowOriginalText((v) => !v)}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-500"
                  >
                    {showOriginalText
                      ? 'Hide original'
                      : `Show original (${ticket.original_language || 'original'})`}
                  </button>
                )}
              </div>
              <p className="whitespace-pre-wrap text-sm text-slate-800">
                {ticket.english_text || ticket.text}
              </p>
              {showOriginalText && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="font-semibold text-slate-600">
                    Original ({ticket.original_language || 'student'}):
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{ticket.text}</p>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                AI / Triage Summary
              </div>
              <p className="mt-1 text-sm text-slate-800">{ticket.summary || ticket.text}</p>
            </div>

            {detail?.feedback && (
              <div
                className={`rounded-xl border p-3.5 text-xs space-y-1 ${
                  detail.feedback.rating <= 2
                    ? 'border-red-300 bg-red-50 text-red-900'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                  <span>
                    Student Feedback:{' '}
                    <span className="text-amber-500">
                      {'★'.repeat(detail.feedback.rating)}
                      {'☆'.repeat(5 - detail.feedback.rating)}
                    </span>{' '}
                    ({detail.feedback.rating}/5)
                  </span>
                  {detail.feedback.rating <= 2 && (
                    <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      Low Rating · Ticket Reopened
                    </span>
                  )}
                </div>
                {detail.feedback.comment && <p>{detail.feedback.comment}</p>}
              </div>
            )}

            {/* Ripple Warning & Deadline Countdown */}
            <div className="grid gap-3 sm:grid-cols-2">
              {ticket.ripple_warning ? (
                <RippleWarningBox warning={ticket.ripple_warning} />
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <div className="font-semibold text-slate-700">Ripple Risk Warning</div>
                  <p className="mt-1 text-slate-500">
                    No active ripple risk rule matched for this ticket category and calendar.
                  </p>
                </div>
              )}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 text-xs space-y-1">
                <div className="font-semibold text-indigo-900">
                  Urgency &amp; Deadline Countdown
                </div>
                <div className="text-slate-800">
                  <strong>{ticket.urgency_level}</strong> (Score: {ticket.urgency_score})
                  {ticket.urgency_reason ? ` — ${ticket.urgency_reason}` : ''}
                </div>
                <p className="text-indigo-800">
                  {ticket.deadline_countdown
                    ? ticket.deadline_countdown
                    : 'No upcoming calendar deadline matched to this category.'}
                </p>
              </div>
            </div>
          </div>

          {/* Status & Reassign Controls */}
          <div className="grid gap-4 sm:grid-cols-2">
            <form
              onSubmit={handleUpdateStatus}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <h3 className="text-sm font-bold text-slate-900">Update Status</h3>
              <select
                value={statusChoice}
                onChange={(e) => setStatusChoice(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              >
                {TICKET_STATUS_FLOW.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Optional note (e.g. Receipt verified)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
              />
              <button
                type="submit"
                disabled={updatingStatus}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {updatingStatus ? 'Updating...' : 'Save Status'}
              </button>
            </form>

            <form
              onSubmit={handleReassign}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <h3 className="text-sm font-bold text-slate-900">
                Reassign Department (Logs Correction)
              </h3>
              <select
                value={reassignDeptId}
                onChange={(e) => setReassignDeptId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              >
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.name} ({d.department_id})
                  </option>
                ))}
              </select>
              <select
                value={reassignCategory}
                onChange={(e) => setReassignCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={reassigning}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                {reassigning ? 'Reassigning...' : 'Reassign & Save Example'}
              </button>
            </form>
          </div>

          {/* Conversation Thread & Staff Reply */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900">Conversation Thread</h3>

            <MessageThread messages={messages} viewerRole="STAFF" />

            <form onSubmit={handleSendReply} className="border-t border-slate-100 pt-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">Quick replies:</span>
                {QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr.label}
                    type="button"
                    onClick={() => setReplyText(qr.text)}
                    className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                  >
                    + {qr.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply to the student (or click a quick-reply button above)..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />

              <button
                type="submit"
                disabled={sendingReply || !replyText.trim()}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {sendingReply ? 'Sending...' : 'Send Reply to Student'}
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
