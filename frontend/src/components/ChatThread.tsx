'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { getSocket } from '@/lib/socket';
import { SkeletonRows } from './Skeleton';
import ErrorState from './ErrorState';
import EmptyState from './EmptyState';

interface Message {
  id: string;
  sender_id: string;
  sender_name: string;
  message_text: string;
  read_at: string | null;
  created_at: string;
}

const SEND_FAILED = "Couldn't send. Check your connection and try again.";

export default function ChatThread({ roomId, userId }: { roomId: string; userId: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const lastSentRef = useRef('');

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getChatMessages(roomId);
      setMessages(data || []);
    } catch (err) {
      setError(errorText(err, "Couldn't load this conversation. Try again."));
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    loadMessages();
    const socket = getSocket();
    if (socket) {
      socket.emit('join_room', roomId);
      socket.emit('mark_read', { roomId });
    }
  }, [roomId, loadMessages]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onMessage = (msg: Message) => setMessages((prev) => [...prev, msg]);
    const onError = (payload: any) => {
      setSendError(payload?.message || SEND_FAILED);
      setDraft((current) => current || lastSentRef.current);
    };
    socket.on('new_message', onMessage);
    socket.on('error', onError);
    return () => {
      socket.off('new_message', onMessage);
      socket.off('error', onError);
    };
  }, [roomId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const socket = getSocket();
    if (!socket || !socket.connected) {
      setSendError(SEND_FAILED);
      return;
    }
    setSendError('');
    lastSentRef.current = text;
    socket.emit('send_message', { roomId, message: text });
    setDraft('');
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: '16px' }}>
        {loading ? (
          <SkeletonRows count={3} label="Loading messages" />
        ) : error ? (
          <ErrorState message={error} onRetry={loadMessages} />
        ) : messages.length === 0 ? (
          <EmptyState title="No messages yet." help="Say hello and share the dates and location." />
        ) : (
          messages.map((msg) => {
            const mine = msg.sender_id === userId;
            return (
              <div key={msg.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: '8px' }}>
                <div className={`chat-bubble ${mine ? 'mine' : ''}`}>
                  <p style={{ fontSize: '14px' }}>{msg.message_text}</p>
                  <p style={{ fontSize: '11px', opacity: 0.7, marginTop: '4px' }}>
                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>
      <form onSubmit={handleSend} style={{ display: 'flex', gap: '12px' }}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Write a message"
          aria-label="Message"
          autoComplete="off"
          style={{ flex: 1 }}
        />
        <button type="submit" className="btn-primary" disabled={!draft.trim()}>Send</button>
      </form>
      {sendError && <p role="alert" className="field-error">{sendError}</p>}
    </div>
  );
}
