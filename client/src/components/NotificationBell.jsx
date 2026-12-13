import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

const POLL_MS = 8000;

export default function NotificationBell({ token, onOpenTicket }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!token) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await api.getNotifications(token);
      setNotifications(res?.notifications || []);
      setUnreadCount(res?.unread_count || 0);
    } catch {
      // Ignore background poll errors silently
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      setNotifications([]);
      setUnreadCount(0);
      return undefined;
    }
    loadNotifications();
    const id = setInterval(loadNotifications, POLL_MS);
    return () => clearInterval(id);
  }, [token, loadNotifications]);

  async function handleMarkAllRead() {
    if (!token || unreadCount === 0) return;
    try {
      await api.markNotificationsRead([], token);
      await loadNotifications();
    } catch {
      // Ignore
    }
  }

  async function handleClickNotification(ntf) {
    setOpen(false);
    if (!ntf.is_read && token) {
      try {
        await api.markNotificationsRead([ntf.notification_id], token);
        loadNotifications();
      } catch {
        // Ignore
      }
    }
    if (ntf.ticket_id && onOpenTicket) {
      onOpenTicket(ntf.ticket_id);
    }
  }

  if (!token) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Notifications"
        className="btn-secondary relative inline-flex items-center justify-center rounded-xl p-2"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="h-4 w-4"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="card absolute right-0 z-30 mt-2 w-80 max-w-[90vw] border border-black/20 shadow-lg overflow-hidden">
          <div className="flex items-center justify-between border-b border-black/10 bg-neutral-100 px-4 py-2.5">
            <span className="text-xs font-bold text-black">
              Notifications ({unreadCount} unread)
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs font-semibold text-black underline hover:opacity-70"
              >
                Mark all read
              </button>
            )}
          </div>

          <ul className="max-h-72 overflow-y-auto divide-y divide-black/10">
            {notifications.length === 0 ? (
              <li className="p-4 text-center text-xs text-neutral-600">
                No notifications yet.
              </li>
            ) : (
              notifications.map((ntf) => (
                <li key={ntf.notification_id}>
                  <button
                    type="button"
                    onClick={() => handleClickNotification(ntf)}
                    className={`w-full px-4 py-3 text-left transition hover:bg-neutral-100 ${
                      ntf.is_read ? 'bg-white' : 'bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-black">{ntf.title}</span>
                      {!ntf.is_read && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-black" />
                      )}
                    </div>
                    {ntf.body && (
                      <p className="mt-0.5 text-xs text-neutral-600 line-clamp-2">{ntf.body}</p>
                    )}
                    <p className="mt-1 text-[10px] text-neutral-500">
                      {new Date(ntf.created_at).toLocaleString()}
                    </p>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
