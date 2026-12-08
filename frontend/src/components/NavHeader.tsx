'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { errorText } from '@/lib/errors';
import Icon from './Icon';
import NotificationDrawer, { Notification } from './NotificationDrawer';
import UserMenu from './UserMenu';
import { TOGGLE_NOTIFICATIONS_EVENT } from './CommandMenu';

const navLinks = [
  { href: '/feed', label: 'Feed' },
  { href: '/jobs', label: 'Jobs' },
  { href: '/discover', label: 'Discover' },
  { href: '/chat', label: 'Messages' },
];

export default function NavHeader() {
  const { user } = useAuth();
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState('');
  const bellRef = useRef<HTMLButtonElement>(null);

  const isAuthPage = pathname.startsWith('/auth');

  useEffect(() => {
    if (!user) return;
    api.getUnreadCount().then((data) => setUnreadCount(data.unread_count)).catch(() => {});
    const socket = getSocket();
    if (!socket) return;
    socket.on('notification', (notif: Notification) => {
      setUnreadCount((prev) => prev + 1);
      setNotifications((prev) => [notif, ...prev].slice(0, 20));
    });
    return () => { socket.off('notification'); };
  }, [user]);

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    setNotifError('');
    try {
      const result = await api.getNotifications();
      setNotifications(result.data || []);
    } catch (err) {
      setNotifError(errorText(err, "Couldn't load notifications. Try again."));
    } finally {
      setNotifLoading(false);
    }
  }, []);

  const toggleDrawer = useCallback(() => {
    setDrawerOpen((open) => {
      if (!open) loadNotifications();
      return !open;
    });
  }, [loadNotifications]);

  useEffect(() => {
    if (!user) return;
    window.addEventListener(TOGGLE_NOTIFICATIONS_EVENT, toggleDrawer);
    return () => window.removeEventListener(TOGGLE_NOTIFICATIONS_EVENT, toggleDrawer);
  }, [user, toggleDrawer]);

  async function markAllRead() {
    const before = notifications;
    const beforeCount = unreadCount;
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
    try {
      await api.markAllNotificationsRead();
    } catch {
      setNotifications(before);
      setUnreadCount(beforeCount);
    }
  }

  // Don't render nav on auth pages
  if (isAuthPage) return null;

  return (
    <header className="nav-header">
      <div className="nav-container">
        <Link href="/" className="nav-logo">
          Konnect
        </Link>

        {user && (
          <nav className="nav-links" aria-label="Main navigation">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`nav-link ${pathname === link.href ? 'nav-link-active' : ''}`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        )}

        <div className="nav-actions">
          {user ? (
            <div className="nav-user">
              <button
                ref={bellRef}
                className="icon-btn"
                onClick={toggleDrawer}
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                aria-expanded={drawerOpen}
              >
                <Icon name="bell" size={20} />
                {unreadCount > 0 && <span className="count">{unreadCount > 9 ? '9+' : unreadCount}</span>}
              </button>
              <UserMenu />
            </div>
          ) : (
            <div className="nav-auth-links">
              <Link href="/auth/login">
                <button className="btn-secondary">Log in</button>
              </Link>
              <Link href="/auth/register">
                <button className="btn-primary">Sign up</button>
              </Link>
            </div>
          )}
        </div>
      </div>

      {user && (
        <NotificationDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          notifications={notifications}
          unreadCount={unreadCount}
          loading={notifLoading}
          error={notifError}
          onRetry={loadNotifications}
          onMarkAllRead={markAllRead}
          returnFocusTo={bellRef}
        />
      )}
    </header>
  );
}
