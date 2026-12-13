import { useState } from 'react';
import { api } from '../api';
import {
  STUDENT_VALIDATION_CONFIG,
  validateStudentIdentifiers,
} from '../config/studentValidation';
import { t } from '../i18n/translations';

export default function StudentEntryPage({ language = 'en', onSessionReady }) {
  const [rollNo, setRollNo] = useState('');
  const [registrationNo, setRegistrationNo] = useState('');
  const [fieldErrors, setFieldErrors] = useState({ rollNo: '', registrationNo: '' });
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setServerError('');

    const check = validateStudentIdentifiers(rollNo, registrationNo);
    setFieldErrors(check.errors);
    if (!check.valid) {
      return;
    }

    setSubmitting(true);
    try {
      const session = await api.studentSession(check.roll_no, check.registration_no);
      onSessionReady(session);
    } catch (err) {
      setServerError(err?.message || 'Unable to start student session.');
    } finally {
      setSubmitting(false);
    }
  }

  const { rollNo: rollCfg, registrationNo: regCfg } = STUDENT_VALIDATION_CONFIG;

  return (
    <div className="card mx-auto w-full max-w-lg border border-black/15 p-5 sm:p-8 shadow-sm">
      <div className="inline-flex items-center rounded-full border border-black/20 bg-neutral-100 px-3 py-1 text-xs font-semibold text-black">
        {t(language, 'entryBadge')}
      </div>
      <h2 className="mt-3 text-xl sm:text-2xl font-bold tracking-tight text-black">
        {t(language, 'entryTitle')}
      </h2>
      <p className="mt-1.5 text-sm text-neutral-600 leading-relaxed">
        {t(language, 'entryDesc')}
      </p>

      {serverError && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <div>
          <label htmlFor="student-roll-no" className="block text-sm font-medium text-black">
            {t(language, 'rollLabel')}
          </label>
          <input
            id="student-roll-no"
            type="text"
            value={rollNo}
            onChange={(e) => {
              setRollNo(e.target.value);
              if (fieldErrors.rollNo) {
                setFieldErrors((prev) => ({ ...prev, rollNo: '' }));
              }
            }}
            placeholder={rollCfg.placeholder}
            maxLength={rollCfg.maxLength + 4}
            autoComplete="off"
            className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-black focus:outline-none focus:ring-2 ${
              fieldErrors.rollNo
                ? 'border-red-500 focus:border-red-600 focus:ring-red-200'
                : 'border-neutral-400 focus:border-black focus:ring-black/15'
            }`}
          />
          {fieldErrors.rollNo ? (
            <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.rollNo}</p>
          ) : (
            <p className="mt-1 text-xs text-neutral-600">
              {rollCfg.minLength}–{rollCfg.maxLength} chars · {rollCfg.allowedHint}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="student-reg-no" className="block text-sm font-medium text-black">
            {t(language, 'regLabel')}
          </label>
          <input
            id="student-reg-no"
            type="text"
            value={registrationNo}
            onChange={(e) => {
              setRegistrationNo(e.target.value);
              if (fieldErrors.registrationNo) {
                setFieldErrors((prev) => ({ ...prev, registrationNo: '' }));
              }
            }}
            placeholder={regCfg.placeholder}
            maxLength={regCfg.maxLength + 4}
            autoComplete="off"
            className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-black focus:outline-none focus:ring-2 ${
              fieldErrors.registrationNo
                ? 'border-red-500 focus:border-red-600 focus:ring-red-200'
                : 'border-neutral-400 focus:border-black focus:ring-black/15'
            }`}
          />
          {fieldErrors.registrationNo ? (
            <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.registrationNo}</p>
          ) : (
            <p className="mt-1 text-xs text-neutral-600">
              {regCfg.minLength}–{regCfg.maxLength} chars · {regCfg.allowedHint}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="btn-primary w-full rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? t(language, 'startingSession') : t(language, 'continueHome')}
        </button>
      </form>
    </div>
  );
}
