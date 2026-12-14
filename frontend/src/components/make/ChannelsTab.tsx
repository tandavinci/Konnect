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
  const canPost = !(channel.kind === 'announcements' || channel.is_readonly) || ownerId === userId;
  const pinned = (messages || []).filter((m) => m.pinned_at && m.message_type === 'callsheet_card').slice(-1)[0];
  const [ackBusy, setAckBusy] = useState('');
  const [ackError, setAckError] = useState('');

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
    const onAck = (e: { team_id: string; message_id: string; user_id: string; ack_count: number }) => {
      if (e.team_id !== teamId) return;
      setMessages((prev) => prev && prev.map((m) => (m.id === e.message_id ? { ...m, ack_count: e.ack_count, acked_by_me: m.acked_by_me || e.user_id === userId } : m)));
    };
    const unsubscribe = subscribeSocket((socket) => {
      if (held.socket) { held.socket.off('team_message', onMessage); held.socket.off('team_ack', onAck); held.socket = null; }
      if (socket) { socket.on('team_message', onMessage); socket.on('team_ack', onAck); held.socket = socket; }
    });
    return () => { unsubscribe(); held.socket?.off('team_message', onMessage); held.socket?.off('team_ack', onAck); };
  }, [teamId, channel.id]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages]);

  async function ack(messageId: string) {
    setAckBusy(messageId);
    setAckError('');
    try {
      const r = await api.makeAck(teamId, messageId);
      setMessages((prev) => prev && prev.map((m) => (m.id === messageId ? { ...m, ack_count: r.ack_count, acked_by_me: true } : m)));
    } catch (err) {
      setAckError(errorText(err, "Couldn't save that. Try again."));
    } finally {
      setAckBusy('');
    }
  }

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

  const crewCount = ctx.members.length;
  const cardRow = (msg: TeamMessage) => {
    const c = msg.card || {};
    const pin = c.latitude != null && c.longitude != null ? `https://www.google.com/maps?q=${c.latitude},${c.longitude}` : null;
    return (
      <div key={msg.id} className="set-card" data-kind={msg.message_type} role="group" aria-label={msg.message_type === 'callsheet_card' ? 'Call sheet' : msg.message_type === 'gear_alert' ? 'Gear alert' : 'Wrap'}>
        {msg.message_type === 'callsheet_card' && (
          <>
            <p className="set-card-label">Call sheet{msg.pinned_at ? ' (pinned)' : ''}</p>
            <p className="set-card-main">{c.call_time} <span>{c.place}</span></p>
            {pin && <p><a href={pin} target="_blank" rel="noreferrer">Open map pin</a></p>}
            <p className="muted" style={{ fontSize: '13px' }}>
              <span data-testid="ack-count">{msg.ack_count || 0} of {crewCount}</span> confirmed
            </p>
            <button type="button" className="btn-secondary" disabled={!!msg.acked_by_me || ackBusy === msg.id} onClick={() => ack(msg.id)}>
              {msg.acked_by_me ? 'Confirmed' : ackBusy === msg.id ? 'Saving' : 'Got it'}
            </button>
          </>
        )}
        {msg.message_type === 'gear_alert' && (
          <>
            <p className="set-card-label">Gear needed</p>
            <p className="set-card-main">{c.text} <span>asked by {msg.sender_name}</span></p>
          </>
        )}
        {msg.message_type === 'wrap_card' && (
          <>
            <p className="set-card-label">Wrapped</p>
            <p className="set-card-main">{c.shoot_date} <span>Shoot day closed by {msg.sender_name}</span></p>
          </>
        )}
      </div>
    );
  };
  return (
    <section aria-label={`Messages in ${channel.name}`}>
      <h2 style={{ marginBottom: '12px', fontSize: '1.1rem' }}># {channel.name}{!canPost && <span className="muted" style={{ fontSize: '13px', fontWeight: 400 }}> read-only</span>}</h2>
      {pinned && (
        <div className="set-pinned" aria-label="Pinned call sheet">
          <p className="set-card-label">Pinned</p>
          <p className="set-card-main">{pinned.card?.call_time} <span>{pinned.card?.place}</span></p>
          <p className="muted" style={{ fontSize: '13px' }}>{pinned.ack_count || 0} of {crewCount} confirmed</p>
        </div>
      )}
      {ackError && <p role="alert" className="field-error">{ackError}</p>}
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : messages === null ? (
        <SkeletonList label="Loading messages" />
      ) : (
        <div style={{ maxHeight: '50vh', overflowY: 'auto', paddingBottom: '12px' }} aria-live="polite">
          {messages.length === 0 ? (
            <EmptyState
              title="Nothing here yet."
              help={channel.kind === 'announcements' ? 'Only the owner posts here. Use it for call times and schedule changes.' : ownerId === userId ? 'Post the call time with /callsheet 06:30 Place, close the day with /wrap, or mention someone with @Full Name.' : 'Post what you need with /gear, or mention someone with @Full Name.'}
            />
          ) : messages.map((msg) => {
            if (msg.message_type === 'callsheet_card' || msg.message_type === 'gear_alert' || msg.message_type === 'wrap_card') return cardRow(msg);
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
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={ownerId === userId ? `Message #${channel.name}, or /callsheet, /wrap, /gear` : `Message #${channel.name}, or /gear`} aria-label={`Message to #${channel.name}`} maxLength={4000} autoComplete="off" style={{ flex: 1 }} />
          <button type="submit" className="btn-primary" disabled={!draft.trim() || sending}>{sending ? 'Sending' : 'Send'}</button>
        </form>
      ) : (
        <p className="muted" style={{ fontSize: '14px' }}>Only the team owner can post in #{channel.name}.</p>
      )}
      {sendError && <p role="alert" className="field-error">{sendError}</p>}
    </section>
  );
}
