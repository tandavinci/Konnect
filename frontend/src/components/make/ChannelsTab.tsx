'use client';
import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { api, MakeChannel, TeamMessage } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { subscribeSocket } from '@/lib/socket';
import EmptyState from '../EmptyState';
import ErrorState from '../ErrorState';
import { Field, FormDialog, MakeContext, SkeletonList, useLoad } from './shared';

export default function ChannelsTab({ ctx }: { ctx: MakeContext }) {
  const { teamId, userId, ownerId } = ctx;
  const channels = useLoad(() => api.makeChannels(teamId), ctx.tick, [teamId]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const isOwner = ownerId === userId;

  const list: MakeChannel[] = channels.data || [];
  const current = list.find((c) => c.id === currentId) || list[0];

  useEffect(() => {
    if (!currentId && list[0]) setCurrentId(list[0].id);
  }, [list, currentId]);

  async function createChannel() {
    setAddBusy(true);
    setAddError('');
    try {
      const made = await api.makeCreateChannel(teamId, newName);
      setAdding(false);
      setNewName('');
      await channels.reload(true);
      setCurrentId(made.id);
    } catch (err) {
      setAddError(errorText(err, "Couldn't create the channel. Try again."));
    } finally {
      setAddBusy(false);
    }
  }

  if (channels.loading) return <SkeletonList label="Loading channels" />;
  if (channels.error) return <ErrorState message={channels.error} onRetry={() => channels.reload()} />;

  return (
    <div className="make-layout">
      <nav aria-label="Channels">
        {list.map((c) => (
          <button
            key={c.id}
            type="button"
            className="make-channel"
            aria-current={current?.id === c.id}
            onClick={() => setCurrentId(c.id)}
          >
            <span># {c.name}</span>
            {c.unread_count > 0 && current?.id !== c.id && <span className="count" aria-label={`${c.unread_count} unread`}>{c.unread_count}</span>}
          </button>
        ))}
        {isOwner && (
          <button type="button" className="btn-link" style={{ marginTop: '12px' }} onClick={() => setAdding(true)}>New channel</button>
        )}
      </nav>
      {current && <ChannelThread key={current.id} ctx={ctx} channel={current} onRead={() => channels.reload(true)} />}
      {adding && (
        <FormDialog title="New channel" submitLabel="Create channel" busy={addBusy} error={addError} onClose={() => setAdding(false)} onSubmit={createChannel}>
          <Field label="Channel name">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="wardrobe" maxLength={40} required />
          </Field>
        </FormDialog>
      )}
    </div>
  );
}

function ChannelThread({ ctx, channel, onRead }: { ctx: MakeContext; channel: MakeChannel; onRead: () => void }) {
  const { teamId, userId, ownerId } = ctx;
  const [messages, setMessages] = useState<TeamMessage[] | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const canPost = channel.kind !== 'announcements' || ownerId === userId;

  function load() {
    setError('');
    setMessages(null);
    api.makeMessages(teamId, channel.id)
      .then((m) => { setMessages(m); api.makeMarkRead(teamId, channel.id).then(onRead).catch(() => {}); })
      .catch((err) => setError(errorText(err, "Couldn't load this channel. Try again.")));
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [teamId, channel.id]);

  useEffect(() => {
    const held: { socket: Socket | null } = { socket: null };
    const onMessage = (msg: TeamMessage) => {
      if (msg.team_id !== teamId || msg.channel_id !== channel.id) return;
      setMessages((prev) => (prev && !prev.some((m) => m.id === msg.id) ? [...prev, msg] : prev));
      api.makeMarkRead(teamId, channel.id).catch(() => {});
    };
    const unsubscribe = subscribeSocket((socket) => {
      if (held.socket) { held.socket.off('team_message', onMessage); held.socket = null; }
      if (socket) { socket.on('team_message', onMessage); held.socket = socket; }
    });
    return () => { unsubscribe(); held.socket?.off('team_message', onMessage); };
  }, [teamId, channel.id]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError('');
    try {
      const sent = await api.makeSend(teamId, channel.id, text);
      setMessages((prev) => (prev && !prev.some((m) => m.id === sent.id) ? [...prev, sent] : prev));
      setDraft('');
    } catch (err) {
      setSendError(errorText(err, "Couldn't send. Check your connection and try again."));
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-label={`Messages in ${channel.name}`}>
      <h2 style={{ marginBottom: '12px', fontSize: '1.1rem' }}># {channel.name}</h2>
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : messages === null ? (
        <SkeletonList label="Loading messages" />
      ) : (
        <div style={{ maxHeight: '50vh', overflowY: 'auto', paddingBottom: '12px' }} aria-live="polite">
          {messages.length === 0 ? (
            <EmptyState
              title="Nothing here yet."
              help={channel.kind === 'announcements' ? 'Only the owner posts here. Use it for call times and schedule changes.' : 'Post the call time, the location and who is bringing what. Mention someone with @Full Name.'}
            />
          ) : messages.map((msg) => {
            if (msg.message_type === 'system' || !msg.sender_id) {
              return <p key={msg.id} className="muted" style={{ fontSize: '13px', textAlign: 'center', margin: '12px 0' }}>{msg.message_text}</p>;
            }
            const mine = msg.sender_id === userId;
            return (
              <div key={msg.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: '8px' }}>
                <div className={`chat-bubble ${mine ? 'mine' : ''}`}>
                  {!mine && <p style={{ fontSize: '12px', fontWeight: 600, marginBottom: '2px' }}>{msg.sender_name}</p>}
                  <p style={{ fontSize: '14px', whiteSpace: 'pre-wrap' }}>{msg.message_text}</p>
                  <p style={{ fontSize: '11px', opacity: 0.7, marginTop: '4px' }}>{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>
      )}
      {canPost ? (
        <form onSubmit={send} style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Message #${channel.name}`} aria-label={`Message to #${channel.name}`} maxLength={4000} autoComplete="off" style={{ flex: 1 }} />
          <button type="submit" className="btn-primary" disabled={!draft.trim() || sending}>{sending ? 'Sending' : 'Send'}</button>
        </form>
      ) : (
        <p className="muted" style={{ fontSize: '14px' }}>Only the team owner can post in #announcements.</p>
      )}
      {sendError && <p role="alert" className="field-error">{sendError}</p>}
    </section>
  );
}
