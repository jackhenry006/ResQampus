import { useState } from 'react';
import { t } from '../i18n/translations';

const URGENCY_STYLES = {
  Critical: 'bg-red-100 text-red-800 border-red-200',
  High: 'bg-orange-100 text-orange-800 border-orange-200',
  Medium: 'bg-amber-100 text-amber-800 border-amber-200',
  Low: 'bg-slate-100 text-slate-700 border-slate-200',
};

const STATUS_STYLES = {
  Received: 'bg-slate-100 text-slate-700 border-slate-200',
  Assigned: 'bg-sky-100 text-sky-800 border-sky-200',
  'In Progress': 'bg-indigo-100 text-indigo-800 border-indigo-200',
  Resolved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

export const TICKET_STATUS_FLOW = ['Received', 'Assigned', 'In Progress', 'Resolved'];

export function UrgencyBadge({ level = 'Low', score }) {
  const style = URGENCY_STYLES[level] || URGENCY_STYLES.Low;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}
    >
      <span>{level}</span>
      {score !== undefined && score !== '' && (
        <span className="font-mono opacity-80">({score})</span>
      )}
    </span>
  );
}

export function StatusBadge({ status = 'Received' }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.Received;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}
    >
      {status}
    </span>
  );
}

export function RippleWarningBox({ warning, originalWarning = '', title, language = 'en', compact = false }) {
  const [showOriginal, setShowOriginal] = useState(false);
  const text = String(warning || '').trim();
  if (!text) return null;

  const hasDiffOriginal = originalWarning && originalWarning.trim() && originalWarning.trim() !== text;
  const displayText = showOriginal && hasDiffOriginal ? originalWarning.trim() : text;
  const lines = displayText.split(/\n+/).map((l) => l.trim()).filter(Boolean);

  return (
    <div
      role="note"
      className={`rounded-xl border border-amber-300 bg-amber-50 ${
        compact ? 'p-2.5 text-xs' : 'p-3.5 text-xs sm:text-sm'
      } text-amber-950 flex items-start gap-2.5`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="h-4 w-4 shrink-0 text-amber-600 mt-0.5"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
        />
      </svg>
      <div className="space-y-1 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-amber-900">{title || t(language, 'rippleTitle')}</span>
          {hasDiffOriginal && !compact && (
            <button
              type="button"
              onClick={() => setShowOriginal((v) => !v)}
              className="text-[11px] font-semibold text-amber-800 underline hover:text-amber-950"
            >
              {showOriginal ? t(language, 'hideOriginal') : t(language, 'showOriginal')}
            </button>
          )}
        </div>
        {lines.map((line, i) => (
          <p key={i} className="leading-snug text-amber-900">
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

function MessageItem({ msg, viewerRole, language }) {
  const [showOriginal, setShowOriginal] = useState(false);
  const role = String(msg.sender_role || '').toUpperCase();
  const hasTranslation =
    viewerRole === 'STUDENT' &&
    msg.is_translated &&
    msg.original_body &&
    msg.original_body !== msg.body;

  const displayedBody = showOriginal && hasTranslation ? msg.original_body : msg.body;

  if (role === 'SYSTEM') {
    return (
      <li className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-slate-700">Update:</strong> {displayedBody}
          </span>
          <span className="text-[11px] text-slate-400">
            {new Date(msg.created_at).toLocaleString()}
          </span>
        </div>
        {hasTranslation && (
          <button
            type="button"
            onClick={() => setShowOriginal((v) => !v)}
            className="text-[11px] font-semibold text-indigo-600 hover:underline"
          >
            {showOriginal ? t(language, 'hideOriginal') : t(language, 'showOriginal')}
          </button>
        )}
      </li>
    );
  }

  const isMine =
    (viewerRole === 'STUDENT' && role === 'STUDENT') ||
    (viewerRole !== 'STUDENT' && role !== 'STUDENT');

  return (
    <li
      className={`rounded-2xl border p-3.5 text-sm ${
        isMine ? 'border-indigo-200 bg-indigo-50/60' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="font-semibold text-slate-800">
          {role === 'STUDENT' ? `Student (${msg.sender_id})` : `${role} (${msg.sender_id})`}
        </span>
        <div className="flex items-center gap-2">
          {hasTranslation && (
            <button
              type="button"
              onClick={() => setShowOriginal((v) => !v)}
              className="text-[11px] font-semibold text-indigo-600 hover:underline"
            >
              {showOriginal ? t(language, 'hideOriginal') : t(language, 'showOriginal')}
            </button>
          )}
          <span>{new Date(msg.created_at).toLocaleString()}</span>
        </div>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-slate-800">{displayedBody}</p>
    </li>
  );
}

export function MessageThread({ messages = [], viewerRole = 'STUDENT', language = 'en' }) {
  if (!messages.length) {
    return <p className="text-xs text-slate-500">No messages yet.</p>;
  }

  return (
    <ul className="space-y-2.5">
      {messages.map((msg) => (
        <MessageItem
          key={msg.message_id}
          msg={msg}
          viewerRole={viewerRole}
          language={language}
        />
      ))}
    </ul>
  );
}
