'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';

export default function NavHeader() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);

  const isAuthPage = pathname.startsWith('/auth');

  useEffect(() => {
    if (user) {
      loadUnreadCount();
      const socket = getSocket();
      if (socket) {
        socket.on('notification', (notif: any) => {
          setUnreadCount((prev) => prev + 1);
          setNotifications((prev) => [notif, ...prev].slice(0, 10));
        });
        return () => { socket.off('notification'); };
      }
    }
  }, [user]);

  async function loadUnreadCount() {
    try {
      const data = await api.getUnreadCount();
      setUnreadCount(data.unread_count);
    } catch {}
  }

  async function toggleNotifications() {
    setShowNotifications(!showNotifications);
    if (!showNotifications) {
      try {
        const result = await api.getNotifications();
        setNotifications(result.data || []);
      } catch {}
    }
  }

  async function markAllRead() {
    try {
      await api.markAllNotificationsRead();
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, read_at: new Date().toISOString() })));
    } catch {}
  }

  // Don't render nav on auth pages
  if (isAuthPage) return null;

  const navLinks = [
    { href: '/feed', label: 'Feed' },
    { href: '/jobs', label: 'Jobs' },
    { href: '/discover', label: 'Discover' },
    { href: '/chat', label: 'Messages' },
  ];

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
              {/* Notification Bell */}
              <div style={{ position: 'relative' }}>
                <button
                  className="btn-secondary"
                  style={{ padding: '6px 10px', fontSize: '16px', position: 'relative' }}
                  onClick={toggleNotifications}
                  aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                >
                  &#128276;
                  {unreadCount > 0 && (
                    <span style={{
                      position: 'absolute', top: '-4px', right: '-4px',
                      background: 'var(--secondary)', color: 'white',
                      borderRadius: '10px', padding: '1px 5px', fontSize: '10px', fontWeight: 'bold',
                    }}>
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div className="notification-dropdown">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
                      <strong style={{ fontSize: '14px' }}>Notifications</strong>
                      {unreadCount > 0 && (
                        <button onClick={markAllRead} style={{ fontSize: '12px', color: 'var(--primary)', background: 'none', padding: 0 }}>
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                      {notifications.length === 0 ? (
                        <p style={{ padding: '20px 16px', color: 'var(--text-secondary)', fontSize: '13px', textAlign: 'center' }}>
                          No notifications yet
                        </p>
                      ) : (
                        notifications.map((notif) => (
                          <div
                            key={notif.id}
                            style={{
                              padding: '10px 16px',
                              borderBottom: '1px solid var(--border)',
                              background: notif.read_at ? 'transparent' : 'rgba(108, 99, 255, 0.05)',
                            }}
                          >
                            <p style={{ fontSize: '13px', fontWeight: notif.read_at ? 400 : 600 }}>{notif.title}</p>
                            {notif.body && <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>{notif.body}</p>}
                            <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                              {new Date(notif.created_at).toLocaleString()}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Link href="/profile" className={`nav-link ${pathname === '/profile' ? 'nav-link-active' : ''}`}>
                <span className="nav-avatar" aria-label="Profile" />
                <span className="nav-username">{user.full_name.split(' ')[0]}</span>
              </Link>
              <button className="btn-secondary nav-logout" onClick={logout}>
                Logout
              </button>
            </div>
          ) : (
            <div className="nav-auth-links">
              <Link href="/auth/login">
                <button className="btn-secondary">Log In</button>
              </Link>
              <Link href="/auth/register">
                <button className="btn-primary">Sign Up</button>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
