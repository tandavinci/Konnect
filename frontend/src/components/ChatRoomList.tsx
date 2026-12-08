'use client';

import { SkeletonRows } from './Skeleton';
import EmptyState from './EmptyState';
import ErrorState from './ErrorState';

export interface ChatRoom {
  room_id: string;
  job_id: string;
  job_title: string;
  other_user_id: string;
  other_user_name: string;
  other_user_headshot: string | null;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
}

interface Props {
  rooms: ChatRoom[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  activeRoom: string | null;
  onSelect: (roomId: string) => void;
}

export default function ChatRoomList({ rooms, loading, error, onRetry, activeRoom, onSelect }: Props) {
  return (
    <div style={{ borderRight: '1px solid var(--border)', paddingRight: '16px', overflowY: 'auto' }}>
      {loading ? (
        <SkeletonRows count={4} label="Loading conversations" />
      ) : error ? (
        <ErrorState message={error} onRetry={onRetry} />
      ) : rooms.length === 0 ? (
        <EmptyState
          title="No conversations yet."
          help="Messages start from a job pitch or a team."
        />
      ) : (
        <div className="row-list" role="list">
          {rooms.map((room) => (
            <button
              key={room.room_id}
              role="listitem"
              className="row"
              onClick={() => onSelect(room.room_id)}
              aria-current={activeRoom === room.room_id ? 'true' : undefined}
              style={{
                width: '100%',
                textAlign: 'left',
                background: 'transparent',
                color: 'inherit',
                borderRadius: 0,
                fontWeight: 400,
                borderLeft: activeRoom === room.room_id ? '2px solid var(--primary)' : '2px solid transparent',
                paddingLeft: '12px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '14px' }}>{room.other_user_name}</strong>
                {room.unread_count > 0 && (
                  <span className="badge badge-rave" aria-label={`${room.unread_count} unread`}>{room.unread_count}</span>
                )}
              </div>
              {room.job_title && (
                <p className="muted" style={{ fontSize: '12px', marginTop: '2px' }}>Re: {room.job_title}</p>
              )}
              {room.last_message && (
                <p className="muted" style={{ fontSize: '13px', marginTop: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {room.last_message}
                </p>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
