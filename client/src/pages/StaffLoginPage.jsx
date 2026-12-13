import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';

export default function StaffLoginPage({ onBackToStudent }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(cleanEmail, password);
    } catch (err) {
      setError(err?.message || 'Login failed. Please verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card mx-auto w-full max-w-md border border-black/15 p-6 sm:p-8 shadow-sm">
      <div className="inline-flex items-center rounded-full border border-black/20 bg-neutral-100 px-3 py-1 text-xs font-semibold text-black">
        Staff &amp; Admin Portal
      </div>
      <h2 className="mt-3 text-xl font-bold tracking-tight text-black">
        Sign in to ResQampus
      </h2>
      <p className="mt-1 text-sm text-neutral-600">
        Students do not need an account. Use this login only for department staff and administrators.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="staff-email" className="block text-sm font-medium text-black">
            College Email
          </label>
          <input
            id="staff-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="staff@gmail.com"
            className="mt-1.5 w-full rounded-xl border border-neutral-400 bg-white px-3.5 py-2.5 text-sm text-black focus:border-black focus:outline-none focus:ring-2 focus:ring-black/15"
          />
        </div>

        <div>
          <label htmlFor="staff-password" className="block text-sm font-medium text-black">
            Password
          </label>
          <input
            id="staff-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            className="mt-1.5 w-full rounded-xl border border-neutral-400 bg-white px-3.5 py-2.5 text-sm text-black focus:border-black focus:outline-none focus:ring-2 focus:ring-black/15"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="btn-primary w-full rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Signing in...' : 'Sign In'}
        </button>
      </form>

      {import.meta.env.DEV && (
        <div className="mt-5 rounded-xl border border-black/15 bg-neutral-100 px-4 py-3 text-xs text-black space-y-1">
          <div className="font-bold">Demo Login Credentials (Dev Only)</div>
          <div>
            <span className="font-semibold">Staff:</span>{' '}
            <code>staff@gmail.com</code> / <code>staff123</code>
          </div>
          <div>
            <span className="font-semibold">Admin Console:</span>{' '}
            <code>admin@gmail.com</code> / <code>admin123</code>
          </div>
        </div>
      )}

      {onBackToStudent && (
        <button
          type="button"
          onClick={onBackToStudent}
          className="btn-secondary mt-4 w-full rounded-xl px-4 py-2 text-xs font-semibold"
        >
          &larr; Return to Student Helpdesk
        </button>
      )}
    </div>
  );
}
