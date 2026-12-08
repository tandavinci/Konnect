'use client';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { api, FeedReason, Post } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { track } from '@/lib/activity';
import { useAuth } from '@/context/AuthContext';
import { timeAgo } from '@/lib/time';
import VerifiedBadge from '../VerifiedBadge';
import CommentSection from './CommentSection';

export default function PostCard({
  id, reason, data, onHide, onDeleted,
}: { id: string; reason: FeedReason; data: Post; onHide: (id: string) => void; onDeleted: (id: string) => void }) {
  const { user } = useAuth();
  const [reacted, setReacted] = useState(data.reacted);
  const [reactions, setReactions] = useState(data.reaction_count);
  const [commentCount, setCommentCount] = useState(data.comment_count);
  const [showComments, setShowComments] = useState(false);
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const own = user?.id === data.author_id;

  const toggleReact = useCallback(async () => {
    const was = reacted;
    setReacted(!was);
    setReactions((n) => n + (was ? -1 : 1));
    setError('');
    try {
      const next = was ? await api.unreactToPost(id) : await api.reactToPost(id);
      setReacted(next.reacted);
      setReactions(next.reaction_count);
      if (!was) track('react', 'post', id);
    } catch (err) {
      setReacted(was);
      setReactions((n) => n + (was ? 1 : -1));
      setError(errorText(err, "Couldn't save your reaction. Try again."));
    }
  }, [id, reacted]);

  async function sendReport(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.reportPost(id, reportReason.trim());
      track('report', 'post', id);
      setReporting(false);
      setReportSent(true);
    } catch (err) {
      setError(errorText(err, "Couldn't send that report. Try again."));
    }
  }

  async function remove() {
    try {
      await api.deletePost(id);
      onDeleted(id);
    } catch (err) {
      setError(errorText(err, "Couldn't delete that post. Try again."));
    }
  }

  return (
    <article
      className="feed-item"
      data-feed-item
      data-item-id={id}
      data-item-type="post"
      tabIndex={-1}
      aria-label={`Post by ${data.author_name}`}
      onKeyDown={(e) => { if (e.key === 'Escape') setReporting(false); }}
    >
      <p className="feed-reason">{reason.text}</p>
      <div className="feed-meta">
        <Link href={`/profile/${data.author_id}`} style={{ fontWeight: 600 }}>{data.author_name}</Link>
        <VerifiedBadge verified={data.author_verified} />
        {data.author_craft && <span className="muted">{data.author_craft}</span>}
        <span className="muted">{timeAgo(data.created_at)}</span>
      </div>
      <p className="feed-body">{data.body}</p>
      {data.media.length > 0 && (
        <div className={`post-media${data.media.length === 1 ? ' single' : ''}`}>
          {data.media.map((m) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={m.id} src={m.url} alt={`Photo ${m.position} from ${data.author_name}'s post`} loading="lazy" />
          ))}
        </div>
      )}
      {data.link_url && (
        <p style={{ fontSize: '14px' }}>
          <a href={data.link_url} target="_blank" rel="noopener noreferrer nofollow">{new URL(data.link_url).hostname.replace(/^www\./, '')}</a>
        </p>
      )}
      {data.interests.length > 0 && (
        <p style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
          {data.interests.map((t) => <span key={t.id} className="tag">{t.label}</span>)}
        </p>
      )}
      <div className="feed-actions">
        <button type="button" className={reacted ? 'btn-primary' : 'btn-secondary'} aria-pressed={reacted} onClick={toggleReact} data-action="react">
          {reacted ? 'Reacted' : 'React'} · {reactions}
        </button>
        <button type="button" className="btn-secondary" aria-expanded={showComments} onClick={() => setShowComments((s) => !s)}>
          Comments · {commentCount}
        </button>
        {!own && <button type="button" className="btn-link" onClick={() => onHide(id)} data-action="hide">Not interested</button>}
        {!own && !reportSent && <button type="button" className="btn-link" onClick={() => setReporting((r) => !r)}>Report</button>}
        {own && <button type="button" className="btn-link" onClick={remove}>Delete</button>}
        {reportSent && <span className="muted" style={{ fontSize: '13px' }}>Report sent. Thanks.</span>}
      </div>
      {reporting && (
        <form onSubmit={sendReport} style={{ display: 'grid', gap: '8px', maxWidth: '420px', marginTop: '10px' }}>
          <label htmlFor={`report-${id}`} className="field-label">What is wrong with this post?</label>
          <input id={`report-${id}`} value={reportReason} onChange={(e) => setReportReason(e.target.value)} maxLength={500} autoFocus />
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="submit" className="btn-primary" disabled={reportReason.trim().length < 3}>Send report</button>
            <button type="button" className="btn-secondary" onClick={() => setReporting(false)}>Cancel</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="field-error">{error}</p>}
      {showComments && <CommentSection postId={id} authorId={data.author_id} onCount={setCommentCount} />}
    </article>
  );
}
