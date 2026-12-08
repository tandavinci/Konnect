'use client';

import { useEffect, useRef } from 'react';
import Icon, { IconName } from './Icon';
import { SkeletonRows } from './Skeleton';
import ErrorState from './ErrorState';

export type NotificationType =
  | 'rave_received'
  | 'comment_on_job'
  | 'message_received'
  | 'CREW_CALL_INVITE'
  | 'CREW_CALL_APPLICATION'
  | 'CREW_CALL_ACCEPTED'
  | 'CREW_CALL_REJECTED'
  | 'TEAM_FORMED'
  | 'TEAM_MEMBER_ADDED';

export interface Notification {
  id: string;
  type?: NotificationType;
  title: string;
  body?: string | null;
  read_at?: string | null;
  created_at: string;
}

function iconFor(type?: NotificationType): IconName {
  switch (type) {
    case 'rave_received': return 'heart';
    case 'comment_on_job':
    case 'CREW_CALL_APPLICATION': return 'briefcase';
    case 'message_received': return 'mail';
    case 'CREW_CALL_INVITE':
    case 'CREW_CALL_ACCEPTED':
    case 'CREW_CALL_REJECTED':
    case 'TEAM_FORMED':
    case 'TEAM_MEMBER_ADDED': return 'users';
    default: return 'bell';
  }
}

interface Props {
  open: boolean;
  onClose: () => void;
  notifications: Notification[];
  unreadCount: number;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onMarkAllRead: () => void;
  returnFocusTo: React.RefObject<HTMLElement>;
}

export default function NotificationDrawer({
  open, onClose, notifications, unreadCount, loading, error, onRetry, onMarkAllRead, returnFocusTo,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      closeRef.current?.focus();
    } else if (wasOpen.current) {
      returnFocusTo.current?.focus();
    }
    wasOpen.current = open;
  }, [open, returnFocusTo]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      <div className={`drawer-backdrop ${open ? 'open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`drawer ${open ? 'open' : ''}`} role="dialog" aria-label="Notifications" aria-hidden={!open}>
        <div className="drawer-head">
          <h2 style={{ fontSize: '1.15rem' }}>Notifications</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {unreadCount > 0 && (
              <button className="btn-link" onClick={onMarkAllRead} style={{ fontSize: '13px' }}>
                Mark all read
              </button>
            )}
            <button ref={closeRef} className="icon-btn" onClick={onClose} aria-label="Close notifications">
              <Icon name="close" />
            </button>
          </div>
        </div>
        <div className="drawer-body">
          {loading ? (
            <div style={{ padding: '0 20px' }}><SkeletonRows count={4} label="Loading notifications" /></div>
          ) : error ? (
            <div style={{ padding: '0 20px' }}><ErrorState message={error} onRetry={onRetry} /></div>
          ) : notifications.length === 0 ? (
            <p className="muted" style={{ padding: '32px 20px' }}>
              Nothing new. Raves, pitches and crew calls show up here.
            </p>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className={`notif-row ${n.read_at ? '' : 'unread'}`}>
                <span className="icon"><Icon name={iconFor(n.type)} /></span>
                <div>
                  <p style={{ fontSize: '14px', fontWeight: n.read_at ? 400 : 600 }}>{n.title}</p>
                  {n.body && <p className="muted" style={{ fontSize: '13px', marginTop: '2px' }}>{n.body}</p>}
                  <p className="muted" style={{ fontSize: '12px', marginTop: '4px' }}>
                    {new Date(n.created_at).toLocaleString()}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </>
  );
}
