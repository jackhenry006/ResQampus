import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import {
  MessageThread,
  RippleWarningBox,
  StatusBadge,
  TICKET_STATUS_FLOW,
  UrgencyBadge,
} from '../components/TicketBadges';
import { t } from '../i18n/translations';

const QUICK_CATEGORY_STARTERS = [
  {
    label: 'Fee Payment',
    prefill: 'My semester fee payment was debited from my bank account, but the portal still shows unpaid.',
  },
  {
    label: 'Hall Ticket / Exam',
    prefill: 'I am unable to download my exam hall ticket even though the issue window is open.',
  },
  {
    label: 'Attendance',
    prefill: 'My attendance was marked absent for classes covered by my approved medical/duty leave.',
  },
  {
    label: 'Bonafide / Document',
    prefill: 'I need a bonafide certificate urgently for my scholarship verification.',
  },
  {
    label: 'Hostel / Mess',
    prefill: 'My hostel fee or mess bill balance on the portal is incorrect.',
  },
  {
    label: 'Portal / Wi-Fi',
    prefill: 'I cannot log in to the student portal and password reset OTP is not arriving.',
  },
  {
    label: 'Course / Academic',
    prefill: 'I need help correcting my elective course registration before the deadline.',
  },
];

const POLL_MS = 8000;

function StatusTimeline({ currentStatus, statusHistory = [] }) {
  const currentIdx = Math.max(0, TICKET_STATUS_FLOW.indexOf(currentStatus));
  const progressPercent = Math.round(((currentIdx + 1) / TICKET_STATUS_FLOW.length) * 100);

  const historyByStatus = {};
  for (const h of statusHistory) {
    if (h.status) {
      historyByStatus[h.status] = h;
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-700">Resolution Progress</span>
        <span className="font-mono font-semibold text-indigo-700">{progressPercent}%</span>
      </div>

      {/* Progress Bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-indigo-600 transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Timeline Steps */}
      <ol className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
        {TICKET_STATUS_FLOW.map((step, idx) => {
          const completed = idx <= currentIdx;
          const isCurrent = idx === currentIdx;
          const entry = historyByStatus[step];

          return (
            <li
              key={step}
              className={`rounded-xl border p-2.5 text-xs ${
                isCurrent
                  ? 'border-indigo-400 bg-white ring-2 ring-indigo-100'
                  : completed
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : 'border-slate-200 bg-white/60 opacity-60'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                    completed
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {idx + 1}
                </span>
                <span className="font-semibold text-slate-900">{step}</span>
              </div>
              {entry?.timestamp && (
                <div className="mt-1 text-[10px] text-slate-500">
                  {new Date(entry.timestamp).toLocaleString()}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function StudentHomePage({
  studentSession,
  language = 'en',
  onChangeIds,
  externalTicketId,
  onClearExternalTicket,
}) {
  const [activePanel, setActivePanel] = useState('home'); // 'home' | 'report' | 'track'

  // Report a problem & FAQ deflection state
  const [problemText, setProblemText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [deflectionFaqs, setDeflectionFaqs] = useState(null);
  const [deflectedSuccess, setDeflectedSuccess] = useState(false);

  // Home FAQ search & Quick Info buttons state
  const [faqQuery, setFaqQuery] = useState('');
  const [faqSearching, setFaqSearching] = useState(false);
  const [faqResults, setFaqResults] = useState(null);
  const [faqFeedbackDone, setFaqFeedbackDone] = useState('');
  const [quickInfo, setQuickInfo] = useState(null);
  const [activeQuickTab, setActiveQuickTab] = useState(''); // 'bonafide' | 'exam_dates' | 'fee_deadline'
  const [loadingQuick, setLoadingQuick] = useState(false);

  // Track my tickets state
  const [tickets, setTickets] = useState(null);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [ticketError, setTicketError] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [selectedTicketDetail, setSelectedTicketDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Student reply state
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Student feedback state (1-5 stars, one per resolved ticket)
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackResultMsg, setFeedbackResultMsg] = useState('');
  const [showOriginalOutbreak, setShowOriginalOutbreak] = useState(false);

  const { student, token, expires_at } = studentSession;

  const loadMyTickets = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingTickets(true);
      try {
        const result = await api.getMyTickets(token, language);
        setTickets(result?.tickets || []);
        setTicketError('');
      } catch (err) {
        if (!silent) setTicketError(err?.message || 'Could not load your tickets.');
      } finally {
        if (!silent) setLoadingTickets(false);
      }
    },
    [token, language]
  );

  const loadTicketDetail = useCallback(
    async (ticketId, silent = false) => {
      if (!ticketId) return;
      if (!silent) setLoadingDetail(true);
      try {
        const detail = await api.getTicket(token, ticketId, language);
        setSelectedTicketDetail(detail);
        setTicketError('');
      } catch (err) {
        if (!silent) setTicketError(err?.message || 'Could not open ticket details.');
      } finally {
        if (!silent) setLoadingDetail(false);
      }
    },
    [token, language]
  );

  // Open ticket when clicked from the header Notification Bell
  useEffect(() => {
    if (externalTicketId) {
      setActivePanel('track');
      setSelectedTicketId(externalTicketId);
      loadTicketDetail(externalTicketId, false);
      onClearExternalTicket?.();
    }
  }, [externalTicketId, loadTicketDetail, onClearExternalTicket]);

  // Poll every 8s while tracking tickets so updates appear without manual refresh
  useEffect(() => {
    if (activePanel !== 'track') return undefined;
    const id = setInterval(() => {
      if (selectedTicketId) {
        loadTicketDetail(selectedTicketId, true);
      } else {
        loadMyTickets(true);
      }
    }, POLL_MS);
    return () => clearInterval(id);
  }, [activePanel, selectedTicketId, loadTicketDetail, loadMyTickets]);

  async function openTrackTickets() {
    setActivePanel('track');
    setSelectedTicketId(null);
    setSelectedTicketDetail(null);
    await loadMyTickets(false);
  }

  async function openTicketDetail(ticketId) {
    setActivePanel('track');
    setSelectedTicketId(ticketId);
    await loadTicketDetail(ticketId, false);
  }

  async function submitTicketNow(textToSubmit) {
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await api.createTicket(token, textToSubmit, language);
      setConfirmation(result);
      setDeflectionFaqs(null);
      setDeflectedSuccess(false);
      setProblemText('');
    } catch (err) {
      setSubmitError(err?.message || 'Failed to submit ticket.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitProblem(e) {
    e.preventDefault();
    setSubmitError('');
    setDeflectedSuccess(false);

    const trimmed = problemText.trim();
    if (trimmed.length < 5) {
      setSubmitError('Please describe your problem in at least 5 characters.');
      return;
    }

    // Check matching FAQs BEFORE creating a ticket
    setSubmitting(true);
    try {
      const faqRes = await api.searchFaq(trimmed, language);
      const matches = faqRes?.matches || [];
      if (matches.length > 0) {
        setDeflectionFaqs(matches);
        setSubmitting(false);
        return;
      }
    } catch {
      // If FAQ lookup fails, never block ticket creation
    }

    await submitTicketNow(trimmed);
  }

  async function handleDeflectionYes() {
    const topFaq = deflectionFaqs?.[0];
    try {
      await api.recordFaqFeedback({
        faq_id: topFaq?.faq_id || '',
        query: problemText.trim(),
        helped: true,
        category: topFaq?.category || '',
        language,
      });
    } catch {
      // Ignore stats failure
    }
    setDeflectionFaqs(null);
    setDeflectedSuccess(true);
    setProblemText('');
  }

  async function handleDeflectionNo() {
    const trimmed = problemText.trim();
    const topFaq = deflectionFaqs?.[0];
    try {
      await api.recordFaqFeedback({
        faq_id: topFaq?.faq_id || '',
        query: trimmed,
        helped: false,
        category: topFaq?.category || '',
        language,
      });
    } catch {
      // Ignore stats failure
    }
    await submitTicketNow(trimmed);
  }

  async function handleHomeFaqSearch(e) {
    e.preventDefault();
    const q = faqQuery.trim();
    if (q.length < 2) return;
    setFaqSearching(true);
    setFaqFeedbackDone('');
    try {
      const res = await api.searchFaq(q, language);
      setFaqResults(res?.matches || []);
    } catch {
      setFaqResults([]);
    } finally {
      setFaqSearching(false);
    }
  }

  async function handleHomeFaqVote(faq, helped) {
    try {
      await api.recordFaqFeedback({
        faq_id: faq.faq_id,
        query: faqQuery.trim(),
        helped,
        category: faq.category,
        language,
      });
    } catch {}
    if (helped) {
      setFaqFeedbackDone('Thanks! Glad that answered your question.');
    } else {
      setFaqFeedbackDone('Sorry that did not solve it. You can submit a ticket below.');
    }
  }

  async function openQuickButton(tabKey) {
    if (activeQuickTab === tabKey && quickInfo) {
      setActiveQuickTab('');
      return;
    }
    setActiveQuickTab(tabKey);
    setLoadingQuick(true);
    try {
      const info = await api.getStudentQuickInfo();
      setQuickInfo(info);
    } catch {
      // Ignore
    } finally {
      setLoadingQuick(false);
    }
  }

  async function handleSendStudentReply(e) {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean || !selectedTicketId) return;

    setSendingReply(true);
    setTicketError('');
    try {
      await api.addMessage(token, selectedTicketId, clean);
      setReplyText('');
      await loadTicketDetail(selectedTicketId, true);
    } catch (err) {
      setTicketError(err?.message || 'Could not send reply.');
    } finally {
      setSendingReply(false);
    }
  }

  async function handleSubmitFeedback(e) {
    e.preventDefault();
    if (!selectedTicketId) return;
    setSubmittingFeedback(true);
    setTicketError('');
    setFeedbackResultMsg('');
    try {
      const res = await api.submitFeedback(token, selectedTicketId, feedbackRating, feedbackComment);
      setFeedbackComment('');
      setFeedbackResultMsg(
        res.reopened
          ? 'Thank you for your feedback. Because of the low rating, your ticket has been reopened to In Progress and staff/admin have been alerted.'
          : 'Thank you for rating! Your feedback has been recorded.'
      );
      await loadTicketDetail(selectedTicketId, true);
    } catch (err) {
      setTicketError(err?.message || 'Failed to submit feedback.');
    } finally {
      setSubmittingFeedback(false);
    }
  }

  function startNewProblem() {
    setConfirmation(null);
    setDeflectionFaqs(null);
    setDeflectedSuccess(false);
    setSubmitError('');
    setProblemText('');
    setActivePanel('report');
  }

  return (
    <div className="space-y-5">
      {/* Identity Strip */}
      <div className="card flex flex-col gap-3 border border-black/15 p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center rounded-full border border-black/20 bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-black">
            {t(language, 'activeSession')}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-neutral-700">
            <span>
              {t(language, 'rollLabel')}: <strong className="font-mono text-black">{student.roll_no}</strong>
            </span>
            <span>
              {t(language, 'regLabel')}:{' '}
              <strong className="font-mono text-black">{student.registration_no}</strong>
            </span>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            {new Date(expires_at).toLocaleTimeString()}
          </p>
        </div>

        <button
          type="button"
          onClick={onChangeIds}
          className="btn-secondary self-start rounded-xl px-3.5 py-2 text-xs font-semibold"
        >
          {t(language, 'changeIds')}
        </button>
      </div>

      {/* Primary Action Cards */}
      <div className="grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setActivePanel('report');
            setSelectedTicketId(null);
            setSelectedTicketDetail(null);
          }}
          className={`rounded-2xl border p-5 text-left transition shadow-sm ${
            activePanel === 'report'
              ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-200'
              : 'border-slate-200 bg-white hover:border-indigo-300'
          }`}
        >
          <span className="inline-flex rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white">
            {t(language, 'newIssueBadge')}
          </span>
          <h3 className="mt-3 text-lg font-bold text-slate-900">{t(language, 'reportProblemTitle')}</h3>
          <p className="mt-1 text-sm text-slate-600">
            {t(language, 'reportProblemDesc')}
          </p>
        </button>

        <button
          type="button"
          onClick={openTrackTickets}
          className={`rounded-2xl border p-5 text-left transition shadow-sm ${
            activePanel === 'track'
              ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-200'
              : 'border-slate-200 bg-white hover:border-indigo-300'
          }`}
        >
          <span className="inline-flex rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">
            {t(language, 'liveTrackerBadge')}
          </span>
          <h3 className="mt-3 text-lg font-bold text-slate-900">{t(language, 'trackTicketsTitle')}</h3>
          <p className="mt-1 text-sm text-slate-600">
            {t(language, 'trackTicketsDesc')}
          </p>
        </button>
      </div>

      {/* Report a Problem Panel */}
      {activePanel === 'report' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
          {deflectedSuccess ? (
            <div className="space-y-4">
              <div className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                Resolved via Self-Service FAQ
              </div>
              <h4 className="text-xl font-bold text-slate-900">
                Glad that answered your question!
              </h4>
              <p className="text-sm text-slate-600">
                No ticket was created. If you ever run into another issue, you can report it here
                anytime.
              </p>
              <button
                type="button"
                onClick={startNewProblem}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Ask Another Question
              </button>
            </div>
          ) : deflectionFaqs && deflectionFaqs.length > 0 ? (
            <div className="space-y-4">
              <div className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                Suggested Answers Found
              </div>
              <h4 className="text-lg font-bold text-slate-900">
                Before creating a ticket, did any of these help?
              </h4>
              <p className="text-xs text-slate-600">
                Your description is saved. If these answers solve your issue, you do not need to
                wait for a ticket reply.
              </p>

              <ul className="space-y-3">
                {deflectionFaqs.map((faq) => (
                  <li
                    key={faq.faq_id}
                    className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{faq.question}</span>
                      <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 border border-slate-200">
                        {faq.category}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700">{faq.answer}</p>
                  </li>
                ))}
              </ul>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="text-sm font-semibold text-slate-900">Did this help?</div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleDeflectionYes}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                  >
                    Yes, this solved my issue
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleDeflectionNo}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
                  >
                    {submitting ? 'Creating Ticket...' : 'No, continue & create ticket'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setDeflectionFaqs(null)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Edit My Text
                  </button>
                </div>
              </div>
            </div>
          ) : confirmation ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Ticket {confirmation.status}
                </span>
                <UrgencyBadge
                  level={confirmation.urgency_level}
                  score={confirmation.urgency_score}
                />
              </div>
              <h4 className="text-xl font-bold text-slate-900">
                {t(language, 'routedHeading')}
              </h4>
              <p className="text-sm text-slate-600">
                Save your ticket number to track replies and status updates.
              </p>

              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
                <div>
                  <div className="text-xs font-medium text-slate-500">{t(language, 'ticketNumber')}</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-indigo-700">
                    {confirmation.ticket_id}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">{t(language, 'routedDept')}</div>
                  <div className="mt-0.5 text-base font-bold text-slate-900">
                    {confirmation.department}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    {t(language, 'expectedResponse')} ({confirmation.urgency_level})
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-800">
                    {confirmation.expected_response_time}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-600 space-y-1">
                <div>
                  <span className="font-semibold text-slate-800">Category:</span>{' '}
                  <span className="font-mono">{confirmation.category}</span> ·{' '}
                  <span className="font-semibold text-slate-800">Classifier:</span>{' '}
                  {confirmation.classification_source === 'ai' ? 'AI' : 'Keyword fallback'}
                </div>
                {confirmation.urgency_reason && (
                  <div>
                    <span className="font-semibold text-slate-800">Priority Basis:</span>{' '}
                    {confirmation.urgency_reason}
                  </div>
                )}
                {confirmation.summary && (
                  <div>
                    <span className="font-semibold text-slate-800">Summary:</span>{' '}
                    {confirmation.summary}
                  </div>
                )}
              </div>

              <RippleWarningBox
                warning={confirmation.ripple_warning}
                originalWarning={confirmation.original_ripple_warning}
                language={language}
              />

              {confirmation.known_outbreak_notice && (
                <div
                  role="status"
                  className="rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs sm:text-sm font-medium text-sky-900 space-y-1"
                >
                  <div>
                    {showOriginalOutbreak && confirmation.original_known_outbreak_notice
                      ? confirmation.original_known_outbreak_notice
                      : confirmation.known_outbreak_notice}
                  </div>
                  {confirmation.original_known_outbreak_notice &&
                    confirmation.original_known_outbreak_notice !==
                      confirmation.known_outbreak_notice && (
                      <button
                        type="button"
                        onClick={() => setShowOriginalOutbreak((v) => !v)}
                        className="text-[11px] font-semibold text-sky-800 underline"
                      >
                        {showOriginalOutbreak
                          ? t(language, 'hideOriginal')
                          : t(language, 'showOriginal')}
                      </button>
                    )}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => openTicketDetail(confirmation.ticket_id)}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  {t(language, 'openLiveTracker')}
                </button>
                <button
                  type="button"
                  onClick={startNewProblem}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t(language, 'reportAnother')}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitProblem} className="space-y-4">
              <div>
                <h4 className="text-base font-bold text-slate-900">{t(language, 'reportProblemTitle')}</h4>
                <p className="mt-1 text-xs text-slate-600">
                  {t(language, 'reportProblemDesc')}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {QUICK_CATEGORY_STARTERS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setProblemText(item.prefill);
                      setSubmitError('');
                    }}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
                >
                  {submitError}
                </div>
              )}

              <div>
                <label htmlFor="problem-text" className="block text-sm font-medium text-slate-700">
                  {t(language, 'describeProblem')}
                </label>
                <textarea
                  id="problem-text"
                  rows={4}
                  value={problemText}
                  onChange={(e) => {
                    setProblemText(e.target.value);
                    if (submitError) setSubmitError('');
                  }}
                  placeholder="Example: My semester tuition fee was debited yesterday, but the portal still shows unpaid..."
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
                <div className="mt-1 flex justify-between text-xs text-slate-500">
                  <span>Routed automatically to the right office.</span>
                  <span>{problemText.trim().length} / 2000</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? t(language, 'submittingProblem') : t(language, 'submitProblem')}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Track My Tickets / Live Status Tracker Panel */}
      {activePanel === 'track' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-base font-bold text-slate-900">
                {selectedTicketDetail
                  ? `Ticket Tracker · ${selectedTicketDetail.ticket.ticket_id}`
                  : 'My Tickets'}
              </h4>
              <p className="text-xs text-slate-500">Auto-updating every 8 seconds</p>
            </div>
            <button
              type="button"
              onClick={() =>
                selectedTicketId ? loadTicketDetail(selectedTicketId, false) : loadMyTickets(false)
              }
              disabled={loadingTickets || loadingDetail}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingTickets || loadingDetail ? 'Refreshing...' : 'Refresh Now'}
            </button>
          </div>

          {ticketError && (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {ticketError}
            </div>
          )}

          {selectedTicketDetail ? (
            <div className="mt-4 space-y-5">
              <button
                type="button"
                onClick={() => {
                  setSelectedTicketId(null);
                  setSelectedTicketDetail(null);
                  loadMyTickets(false);
                }}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-500"
              >
                &larr; {t(language, 'backToMyTickets')}
              </button>

              {/* Summary & Badges */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={selectedTicketDetail.ticket.status} />
                    <UrgencyBadge
                      level={selectedTicketDetail.ticket.urgency_level}
                      score={selectedTicketDetail.ticket.urgency_score}
                    />
                  </div>
                  <span className="text-xs font-medium text-slate-600">
                    {selectedTicketDetail.ticket.department} ·{' '}
                    {selectedTicketDetail.ticket.expected_response_time}
                  </span>
                </div>
                <p className="text-sm text-slate-800">{selectedTicketDetail.ticket.text}</p>
              </div>

              <RippleWarningBox
                warning={selectedTicketDetail.ticket.ripple_warning}
                originalWarning={selectedTicketDetail.ticket.original_ripple_warning}
                language={language}
              />

              {selectedTicketDetail.ticket.known_outbreak_notice && (
                <div
                  role="status"
                  className="rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs sm:text-sm font-medium text-sky-900 space-y-1"
                >
                  <div>
                    {showOriginalOutbreak &&
                    selectedTicketDetail.ticket.original_known_outbreak_notice
                      ? selectedTicketDetail.ticket.original_known_outbreak_notice
                      : selectedTicketDetail.ticket.known_outbreak_notice}
                  </div>
                  {selectedTicketDetail.ticket.original_known_outbreak_notice &&
                    selectedTicketDetail.ticket.original_known_outbreak_notice !==
                      selectedTicketDetail.ticket.known_outbreak_notice && (
                      <button
                        type="button"
                        onClick={() => setShowOriginalOutbreak((v) => !v)}
                        className="text-[11px] font-semibold text-sky-800 underline"
                      >
                        {showOriginalOutbreak
                          ? t(language, 'hideOriginal')
                          : t(language, 'showOriginal')}
                      </button>
                    )}
                </div>
              )}

              {/* Timeline + Progress Bar */}
              <StatusTimeline
                currentStatus={selectedTicketDetail.ticket.status}
                statusHistory={selectedTicketDetail.status_history}
              />

              {/* Feedback Card (shown when Resolved or already rated) */}
              {(selectedTicketDetail.ticket.status === 'Resolved' ||
                selectedTicketDetail.feedback) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="text-sm font-bold text-slate-900">
                      {t(language, 'resolutionFeedback')}
                    </h5>
                    <span className="text-xs text-slate-500">One rating per ticket</span>
                  </div>

                  {feedbackResultMsg && (
                    <div
                      className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                        selectedTicketDetail.ticket.status === 'In Progress'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {feedbackResultMsg}
                    </div>
                  )}

                  {selectedTicketDetail.feedback ? (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1">
                      <div className="font-bold text-slate-900">
                        Submitted Rating:{' '}
                        <span className="text-amber-500">
                          {'★'.repeat(selectedTicketDetail.feedback.rating)}
                          {'☆'.repeat(5 - selectedTicketDetail.feedback.rating)}
                        </span>{' '}
                        ({selectedTicketDetail.feedback.rating}/5)
                      </div>
                      {selectedTicketDetail.feedback.comment && (
                        <p className="text-slate-700">{selectedTicketDetail.feedback.comment}</p>
                      )}
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitFeedback} className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-slate-700">Rate 1–5 stars:</span>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setFeedbackRating(star)}
                            aria-label={`${star} star`}
                            className={`rounded-lg border px-2.5 py-1 text-sm font-bold transition ${
                              star <= feedbackRating
                                ? 'border-amber-300 bg-amber-50 text-amber-600'
                                : 'border-slate-200 bg-white text-slate-400'
                            }`}
                          >
                            ★ {star}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        value={feedbackComment}
                        onChange={(e) => setFeedbackComment(e.target.value)}
                        placeholder="Optional comment about your resolution..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                      <button
                        type="submit"
                        disabled={submittingFeedback}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        {submittingFeedback ? '...' : t(language, 'submitFeedback')}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Conversation Thread + Student Reply */}
              <div className="space-y-3">
                <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t(language, 'conversationThread')}
                </h5>
                <MessageThread
                  messages={selectedTicketDetail.messages || []}
                  viewerRole="STUDENT"
                  language={language}
                />

                <form
                  onSubmit={handleSendStudentReply}
                  className="border-t border-slate-100 pt-3 space-y-2.5"
                >
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={t(language, 'replyPlaceholder')}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {sendingReply ? '...' : t(language, 'sendReply')}
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <>
              {!loadingTickets && !ticketError && tickets && tickets.length === 0 && (
                <p className="mt-3 text-sm text-slate-500">
                  No tickets found yet for <span className="font-mono">{student.roll_no}</span> /{' '}
                  <span className="font-mono">{student.registration_no}</span>.
                </p>
              )}

              {!loadingTickets && tickets && tickets.length > 0 && (
                <ul className="mt-4 divide-y divide-slate-100">
                  {tickets.map((t) => (
                    <li key={t.ticket_id} className="py-3">
                      <button
                        type="button"
                        onClick={() => openTicketDetail(t.ticket_id)}
                        className="w-full text-left hover:bg-slate-50 rounded-xl p-2 -mx-2 transition"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-indigo-700">
                              {t.ticket_id}
                            </span>
                            <StatusBadge status={t.status} />
                            <UrgencyBadge level={t.urgency_level} />
                          </div>
                          <span className="text-xs text-slate-500">
                            {t.department || t.department_id}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-800">{t.summary || t.text}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          Expected: {t.expected_response_time} · Click to open live tracker &amp;
                          messages
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {/* Quick Info Buttons + Self-Service FAQ Search */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h4 className="text-sm font-bold text-slate-900">{t(language, 'quickAnswersTitle')}</h4>
            <p className="text-xs text-slate-600">
              {t(language, 'quickAnswersDesc')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'bonafide', label: t(language, 'btnBonafide') },
              { id: 'exam_dates', label: t(language, 'btnExamDates') },
              { id: 'fee_deadline', label: t(language, 'btnFeeDeadline') },
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => openQuickButton(btn.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  activeQuickTab === btn.id
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Calendar Quick Info Card */}
        {activeQuickTab && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 text-xs space-y-2">
            {loadingQuick && !quickInfo ? (
              <p className="text-slate-600">Loading live calendar info...</p>
            ) : activeQuickTab === 'bonafide' ? (
              <>
                <div className="font-bold text-slate-900">
                  {quickInfo?.quick_cards?.bonafide?.title || 'Download Bonafide Certificate'}
                </div>
                <p className="text-slate-700">
                  {quickInfo?.quick_cards?.bonafide?.instructions}
                </p>
                {quickInfo?.quick_cards?.bonafide?.upcoming_events?.length > 0 && (
                  <div className="pt-1 text-indigo-800">
                    Upcoming document deadline:{' '}
                    <strong>{quickInfo.quick_cards.bonafide.upcoming_events[0].title}</strong> on{' '}
                    <span className="font-mono">
                      {quickInfo.quick_cards.bonafide.upcoming_events[0].start_date}
                    </span>{' '}
                    ({quickInfo.quick_cards.bonafide.upcoming_events[0].days_until} day(s) left)
                  </div>
                )}
              </>
            ) : activeQuickTab === 'exam_dates' ? (
              <>
                <div className="font-bold text-slate-900">
                  {quickInfo?.quick_cards?.exam_dates?.title || 'Upcoming Exam & Hall Ticket Dates'}
                </div>
                {(quickInfo?.quick_cards?.exam_dates?.events || []).length === 0 ? (
                  <p className="text-slate-600">No upcoming exam events on the calendar.</p>
                ) : (
                  <ul className="space-y-1">
                    {quickInfo.quick_cards.exam_dates.events.map((ev) => (
                      <li key={ev.event_id} className="text-slate-700">
                        <strong>{ev.title}</strong>:{' '}
                        <span className="font-mono">{ev.start_date}</span>
                        {ev.end_date && ev.end_date !== ev.start_date ? ` to ${ev.end_date}` : ''} (
                        {ev.days_until === 0 ? 'Today' : `in ${ev.days_until} day(s)`})
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <>
                <div className="font-bold text-slate-900">
                  {quickInfo?.quick_cards?.fee_deadline?.title || 'Next Fee Deadline'}
                </div>
                {quickInfo?.quick_cards?.fee_deadline?.event ? (
                  <p className="text-slate-700">
                    <strong>{quickInfo.quick_cards.fee_deadline.event.title}</strong> on{' '}
                    <span className="font-mono">
                      {quickInfo.quick_cards.fee_deadline.event.start_date}
                    </span>{' '}
                    (
                    {quickInfo.quick_cards.fee_deadline.event.days_until === 0
                      ? 'Today'
                      : `in ${quickInfo.quick_cards.fee_deadline.event.days_until} day(s)`}
                    )
                  </p>
                ) : (
                  <p className="text-slate-600">No upcoming fee deadline on the calendar.</p>
                )}
              </>
            )}
          </div>
        )}

        {/* FAQ Search Box */}
        <form onSubmit={handleHomeFaqSearch} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="search"
            value={faqQuery}
            onChange={(e) => setFaqQuery(e.target.value)}
            placeholder={t(language, 'searchFaqPlaceholder')}
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
          <button
            type="submit"
            disabled={faqSearching || faqQuery.trim().length < 2}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {faqSearching ? '...' : t(language, 'searchFaqBtn')}
          </button>
        </form>

        {faqFeedbackDone && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            {faqFeedbackDone}
          </div>
        )}

        {faqResults !== null && (
          <div className="space-y-2.5">
            {faqResults.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>No matching FAQ found for &ldquo;{faqQuery}&rdquo;.</span>
                <button
                  type="button"
                  onClick={() => {
                    setProblemText(faqQuery);
                    setActivePanel('report');
                  }}
                  className="font-semibold text-indigo-600 hover:text-indigo-500"
                >
                  Report this as a ticket &rarr;
                </button>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {faqResults.map((faq) => (
                  <li
                    key={faq.faq_id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-bold text-slate-900">
                        {faq.question}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 border border-slate-200">
                        {faq.category}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{faq.answer}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                      <span className="text-slate-500">{t(language, 'didThisHelp')}</span>
                      <button
                        type="button"
                        onClick={() => handleHomeFaqVote(faq, true)}
                        className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        {t(language, 'yesHelped')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleHomeFaqVote(faq, false);
                          setProblemText(faqQuery);
                          setActivePanel('report');
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {t(language, 'noReport')}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
