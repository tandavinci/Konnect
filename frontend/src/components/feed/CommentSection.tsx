'use client';
import { track } from '@/lib/activity';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, PostComment } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from '@/context/AuthContext';
import { timeAgo } from '@/lib/time';
import { SkeletonRows } from '../Skeleton';
import ErrorState from '../ErrorState';
import VerifiedBadge from '../VerifiedBadge';

/** Comments under a post. Anyone logged in can read. Only verified members can write; others get a way to verify. */
export default function CommentSection({ postId, authorId, onCount }: { postId: string; authorId: string; onCount: (n: number) => void }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const page = await api.getPostComments(postId);
      setComments(page.data);
      onCount(page.pagination.total);
    } catch (err) {
      setError(errorText(err, "Couldn't load the comments. Try again."));
    }
  }, [postId, onCount]);
  useEffect(() => { load(); }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    setBusy(true);
    setActionError('');
    try {
      await api.addPostComment(postId, draft.trim());
      track('comment', 'post', postId);
      setDraft('');
      await load();
    } catch (err) {
      setActionError(errorText(err, "Couldn't post your comment. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setActionError('');
    try {
      await api.deletePostComment(postId, id);
      await load();
    } catch (err) {
      setActionError(errorText(err, "Couldn't remove that comment. Try again."));
    }
  }

  async function report(id: string) {
    const reason = window.prompt('What is wrong with this comment?');
    if (!reason || reason.trim().length < 3) return;
    try {
      await api.reportPostComment(postId, id, reason.trim());
      setActionError('');
    } catch (err) {
      setActionError(errorText(err, "Couldn't send that report. Try again."));
    }
  }

  return (
    <div aria-label="Comments">
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : comments === null ? (
        <SkeletonRows count={2} label="Loading comments" />
      ) : comments.length === 0 ? (
        <p className="muted" style={{ margin: '10px 0', fontSize: '14px' }}>No comments yet. Verified members can start the thread.</p>
      ) : (
        <ul className="comment-list">
          {comments.map((c) => (
            <li key={c.id}>
              <p className="feed-meta">
                <Link href={`/profile/${c.author_id}`} style={{ fontWeight: 600 }}>{c.author_name}</Link>
                <VerifiedBadge verified={c.author_verified} />
                <span className="muted">{timeAgo(c.created_at)}</span>
              </p>
              <p style={{ margin: '4px 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.body}</p>
              <p style={{ display: 'flex', gap: '12px', fontSize: '12px' }}>
                {user && (user.id === c.author_id || user.id === authorId) && <button className="btn-link" type="button" onClick={() => remove(c.id)}>Remove</button>}
                {user && user.id !== c.author_id && <button className="btn-link" type="button" onClick={() => report(c.id)}>Report</button>}
              </p>
            </li>
          ))}
        </ul>
      )}
      {actionError && <p role="alert" className="field-error">{actionError}</p>}
      {user?.verified ? (
        <form onSubmit={submit} style={{ display: 'grid', gap: '8px', maxWidth: '520px' }}>
          <label htmlFor={`comment-${postId}`} className="field-label">Add a comment</label>
          <textarea id={`comment-${postId}`} value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} maxLength={1000} placeholder="Say something useful" />
          <div><button type="submit" className="btn-primary" disabled={busy || !draft.trim()}>{busy ? 'Posting' : 'Comment'}</button></div>
        </form>
      ) : (
        <p className="muted" style={{ fontSize: '14px' }}><Link href="/verify">Verify to comment</Link>. Commenting is for verified members only.</p>
      )}
    </div>
  );
}
