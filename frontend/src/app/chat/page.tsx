'use client';

import { Suspense, useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from '@/context/AuthContext';
import { getSocket } from '@/lib/socket';
import Link from 'next/link';
import ChatRoomList, { ChatRoom } from '@/components/ChatRoomList';
import ChatThread from '@/components/ChatThread';
import { SkeletonRows } from '@/components/Skeleton';

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="container page"><SkeletonRows count={4} label="Loading messages" /></div>}>
      <ChatPageContent />
    </Suspense>
  );
}

function ChatPageContent() {
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<string | null>(searchParams.get('room'));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRooms = useCallback(async () => {
    setError('');
    try {
      const data = await api.getChatRooms();
      setRooms(data || []);
    } catch (err) {
      setError(errorText(err, "Couldn't load your conversations. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const refresh = () => { loadRooms(); };
    socket.on('message_notification', refresh);
    return () => { socket.off('message_notification', refresh); };
  }, [loadRooms]);

  if (authLoading) {
    return <div className="container page"><SkeletonRows count={4} label="Loading messages" /></div>;
  }

  if (!user) {
    return (
      <div className="container page">
        <p>Log in to read your messages. <Link href="/auth/login">Log in</Link></p>
      </div>
    );
  }

  return (
    <div className="container page">
      <header className="page-head">
        <h1>Messages</h1>
      </header>

      <div className="chat-layout">
        <ChatRoomList
          rooms={rooms}
          loading={loading}
          error={error}
          onRetry={() => { setLoading(true); loadRooms(); }}
          activeRoom={activeRoom}
          onSelect={setActiveRoom}
        />
        {activeRoom ? (
          <ChatThread key={activeRoom} roomId={activeRoom} userId={user.id} />
        ) : (
          <div className="muted" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
            Pick a conversation on the left.
          </div>
        )}
      </div>
    </div>
  );
}
