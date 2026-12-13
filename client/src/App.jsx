import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { AuthProvider, useAuth } from './auth/AuthContext';
import NotificationBell from './components/NotificationBell';
import ProtectedRoute from './components/ProtectedRoute';
import ThemeToggle from './components/ThemeToggle';
import { SUPPORTED_LANGUAGES, t } from './i18n/translations';
import AdminPanelPage from './pages/AdminPanelPage';
import StaffPortalPage from './pages/StaffPortalPage';
import StudentEntryPage from './pages/StudentEntryPage';
import StudentHomePage from './pages/StudentHomePage';
import { ThemeProvider } from './theme/ThemeContext';

const STUDENT_SESSION_KEY = 'str_student_session_v1';
const STUDENT_LANG_KEY = 'str_student_lang_v1';

function readStoredLanguage() {
  try {
    const saved = sessionStorage.getItem(STUDENT_LANG_KEY);
    if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
      return saved;
    }
  } catch {}
  return 'en';
}

function readStoredStudentSession() {
  try {
    const raw = sessionStorage.getItem(STUDENT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !parsed?.student?.roll_no || !parsed?.expires_at) {
      return null;
    }
    const expiresMs = new Date(parsed.expires_at).getTime();
    if (Number.isNaN(expiresMs) || expiresMs <= Date.now()) {
      sessionStorage.removeItem(STUDENT_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredStudentSession(session) {
  try {
    if (!session) {
      sessionStorage.removeItem(STUDENT_SESSION_KEY);
    } else {
      sessionStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors
  }
}

function AppShell() {
  const [activeTab, setActiveTab] = useState('student');
  const [language, setLanguage] = useState(() => readStoredLanguage());
  const [studentSession, setStudentSession] = useState(() => readStoredStudentSession());
  const [studentExternalTicketId, setStudentExternalTicketId] = useState(null);
  const [staffSelectedTicketId, setStaffSelectedTicketId] = useState(null);
  const [systemStatus, setSystemStatus] = useState(null);

  const { isAuthenticated, user, token: staffToken } = useAuth();

  function handleLanguageChange(nextLang) {
    setLanguage(nextLang);
    try {
      sessionStorage.setItem(STUDENT_LANG_KEY, nextLang);
    } catch {}
  }

  const refreshSystemStatus = useCallback(async () => {
    try {
      const status = await api.getSystemStatus();
      setSystemStatus(status);
    } catch {
      // Ignore background status errors
    }
  }, []);

  useEffect(() => {
    refreshSystemStatus();
    const id = setInterval(refreshSystemStatus, 15000);
    return () => clearInterval(id);
  }, [refreshSystemStatus]);

  function handleStudentSessionReady(session) {
    writeStoredStudentSession(session);
    setStudentSession(session);
  }

  function handleResetStudentSession() {
    writeStoredStudentSession(null);
    setStudentSession(null);
    setStudentExternalTicketId(null);
  }

  const bellToken = activeTab === 'student' ? studentSession?.token || '' : staffToken || '';

  function handleOpenTicketFromBell(ticketId) {
    if (activeTab === 'student') {
      setStudentExternalTicketId(ticketId);
    } else {
      setActiveTab('staff');
      setStaffSelectedTicketId(ticketId);
    }
  }

  const uiLang = activeTab === 'student' ? language : 'en';

  return (
    <div className="triage-theme min-h-screen">
      <header className="border-b border-black/15 bg-white">
        <div className="mx-auto flex max-w-4xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/resqampus-logo.jpg"
              alt="ResQampus logo"
              className="h-10 w-10 shrink-0 rounded-xl object-cover border border-black/15 shadow-sm"
            />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-black">
                {t(uiLang, 'appTitle')}
              </h1>
              <p className="text-xs text-neutral-600">
                {isAuthenticated
                  ? `Staff signed in: ${user?.email} (${user?.role})`
                  : t(uiLang, 'noStudentDbSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Notification Bell (polling every 8s when student or staff session is active) */}
            <NotificationBell token={bellToken} onOpenTicket={handleOpenTicketFromBell} />

            {/* Light / Dark Mode Theme Toggle */}
            <ThemeToggle />

            {/* Persistent Session Language Switcher (English, Hindi, Odia, Telugu) */}
            <label className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs">
              <span className="font-medium text-neutral-600">Lang:</span>
              <select
                aria-label="Language switcher"
                value={language}
                onChange={(e) => handleLanguageChange(e.target.value)}
                className="bg-transparent font-semibold text-black focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <nav className="flex flex-wrap gap-2">
              {[
                { id: 'student', label: t(uiLang, 'tabStudent') },
                { id: 'staff', label: t(uiLang, 'tabStaff') },
                { id: 'admin', label: t(uiLang, 'tabAdmin') },
              ].map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                      active ? 'btn-primary shadow-sm' : 'btn-secondary'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {systemStatus?.is_simulated && (
        <div
          role="status"
          className="hero border-b border-black bg-black px-4 py-2 text-center text-xs font-semibold text-white"
        >
          Simulated date active: {systemStatus.simulate_date} (calendar deadlines and ticket
          urgency use this date)
        </div>
      )}

      <main className="mx-auto max-w-4xl px-4 py-6 sm:py-8">
        {activeTab === 'student' &&
          (studentSession ? (
            <StudentHomePage
              studentSession={studentSession}
              language={language}
              onChangeIds={handleResetStudentSession}
              externalTicketId={studentExternalTicketId}
              onClearExternalTicket={() => setStudentExternalTicketId(null)}
            />
          ) : (
            <StudentEntryPage language={language} onSessionReady={handleStudentSessionReady} />
          ))}

        {activeTab === 'staff' && (
          <ProtectedRoute
            allowedRoles={['STAFF', 'ADMIN']}
            onNavigateStudent={() => setActiveTab('student')}
          >
            <StaffPortalPage
              selectedTicketId={staffSelectedTicketId}
              onSelectTicket={setStaffSelectedTicketId}
            />
          </ProtectedRoute>
        )}

        {activeTab === 'admin' && (
          <ProtectedRoute
            allowedRoles={['ADMIN']}
            onNavigateStudent={() => setActiveTab('student')}
          >
            <AdminPanelPage onSystemStatusChange={setSystemStatus} />
          </ProtectedRoute>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ThemeProvider>
  );
}
