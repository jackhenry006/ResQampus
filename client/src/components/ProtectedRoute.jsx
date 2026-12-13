import { useAuth } from '../auth/AuthContext';
import StaffLoginPage from '../pages/StaffLoginPage';

/**
 * Guards a route/view by authentication state and optional role list.
 */
export default function ProtectedRoute({ allowedRoles = [], children, onNavigateStudent }) {
  const { isAuthenticated, user, hasRole, logout } = useAuth();

  if (!isAuthenticated) {
    return <StaffLoginPage onBackToStudent={onNavigateStudent} />;
  }

  if (allowedRoles.length > 0 && !hasRole(allowedRoles)) {
    return (
      <div className="card mx-auto max-w-md border border-black/20 p-6 shadow-sm">
        <div className="inline-flex items-center rounded-full border border-black/20 bg-neutral-100 px-3 py-1 text-xs font-semibold text-black">
          403 · Forbidden
        </div>
        <h2 className="mt-3 text-lg font-bold text-black">Access Restricted</h2>
        <p className="mt-2 text-sm text-neutral-700">
          Signed in as <span className="font-semibold text-black">{user?.email}</span> (role:{' '}
          <span className="font-mono text-xs">{user?.role}</span>). This section requires{' '}
          <span className="font-mono text-xs">{allowedRoles.join(' or ')}</span>.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {onNavigateStudent && (
            <button
              type="button"
              onClick={onNavigateStudent}
              className="btn-secondary rounded-xl px-3.5 py-2 text-sm font-semibold"
            >
              Back to Student Desk
            </button>
          )}
          <button
            type="button"
            onClick={logout}
            className="btn-primary rounded-xl px-3.5 py-2 text-sm font-semibold"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return children;
}
