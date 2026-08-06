'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { getSocket } from '@/lib/socket';
import Link from 'next/link';

interface ChatRoom {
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

interface Message {
  id: string;
  sender_id: string;
  sender_name: string;
  message_text: string;
  read_at: string | null;
  created_at: string;
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="container" style={{ padding: '60px 20px' }}>Loading chat...</div>}>
      <ChatPageContent />
    </Suspense>
  );
}

function ChatPageContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<string | null>(searchParams.get('room'));
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadRooms();
  }, []);

  useEffect(() => {
    if (activeRoom) {
      loadMessages(activeRoom);
      joinRoom(activeRoom);
    }
  }, [activeRoom]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    socket.on('new_message', (msg: Message) => {
      if (activeRoom) {
        setMessages((prev) => [...prev, msg]);
        scrollToBottom();
      }
    });

    socket.on('message_notification', (data: any) => {
      // Refresh room list to update unread counts
      loadRooms();
    });

    return () => {
      socket.off('new_message');
      socket.off('message_notification');
    };
  }, [activeRoom]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  function scrollToBottom() {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }

  async function loadRooms() {
    try {
      const data = await api.getChatRooms();
      setRooms(data || []);
    } catch (err) {
      console.error('Failed to load rooms:', err);
    } finally {
      setLoading(false);
    }
  }

  async function loadMessages(roomId: string) {
    try {
      const data = await api.getChatMessages(roomId);
      setMessages(data || []);
    } catch (err) {
      console.error('Failed to load messages:', err);
    }
  }

  function joinRoom(roomId: string) {
    const socket = getSocket();
    if (socket) {
      socket.emit('join_room', roomId);
      socket.emit('mark_read', { roomId });
    }
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!newMessage.trim() || !activeRoom) return;

    const socket = getSocket();
    if (socket) {
      socket.emit('send_message', { roomId: activeRoom, message: newMessage.trim() });
      setNewMessage('');
    }
  }

  if (!user) {
    return (
      <div className="container" style={{ padding: '60px 20px', textAlign: 'center' }}>
        <p>Please <Link href="/auth/login">log in</Link> to access messages.</p>
      </div>
    );
  }

  return (
    <div className="container" style={{ padding: '40px 20px' }}>
      <header style={{ marginBottom: '24px' }}>
        <h1>Messages</h1>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '20px', height: '70vh' }}>
        {/* Room List */}
        <div style={{ borderRight: '1px solid var(--border)', paddingRight: '16px', overflowY: 'auto' }}>
          {loading ? (
            <p>Loading...</p>
          ) : rooms.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>
              No conversations yet. Start one by messaging on a job posting.
            </p>
          ) : (
            rooms.map((room) => (
              <div
                key={room.room_id}
                onClick={() => setActiveRoom(room.room_id)}
                style={{
                  padding: '12px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  marginBottom: '8px',
                  background: activeRoom === room.room_id ? 'var(--surface-light)' : 'transparent',
                  border: activeRoom === room.room_id ? '1px solid var(--primary)' : '1px solid transparent',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '14px' }}>{room.other_user_name}</strong>
                  {room.unread_count > 0 && (
                    <span style={{ background: 'var(--primary)', color: 'white', borderRadius: '10px', padding: '2px 8px', fontSize: '11px' }}>
                      {room.unread_count}
                    </span>
                  )}
                </div>
                {room.job_title && (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '12px', marginTop: '2px' }}>Re: {room.job_title}</p>
                )}
                {room.last_message && (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginTop: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {room.last_message}
                  </p>
                )}
              </div>
            ))
          )}
        </div>

        {/* Messages Area */}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {activeRoom ? (
            <>
              <div style={{ flex: 1, overflowY: 'auto', paddingBottom: '16px' }}>
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    style={{
                      display: 'flex',
                      justifyContent: msg.sender_id === user.id ? 'flex-end' : 'flex-start',
                      marginBottom: '8px',
                    }}
                  >
                    <div style={{
                      background: msg.sender_id === user.id ? 'var(--primary)' : 'var(--surface-light)',
                      padding: '10px 14px',
                      borderRadius: '12px',
                      maxWidth: '70%',
                    }}>
                      <p style={{ fontSize: '14px' }}>{msg.message_text}</p>
                      <p style={{ fontSize: '11px', color: msg.sender_id === user.id ? 'rgba(255,255,255,0.7)' : 'var(--text-secondary)', marginTop: '4px' }}>
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>

              <form onSubmit={handleSend} style={{ display: 'flex', gap: '12px' }}>
                <input
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Type a message..."
                  style={{ flex: 1 }}
                />
                <button type="submit" className="btn-primary" disabled={!newMessage.trim()}>Send</button>
              </form>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-secondary)' }}>
              Select a conversation to start chatting
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
