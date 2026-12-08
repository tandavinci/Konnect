'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/Toast';
import { SkeletonBlock, SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import Link from 'next/link';

interface JobDetail {
  id: string;
  title: string;
  description: string;
  status: string;
  poster_id: string;
  poster_name: string;
  poster_raves: number;
  poster_headshot: string | null;
  target_craft: string;
  department: string;
  location: string | null;
  budget_range: string | null;
  created_at: string;
}

interface Comment {
  id: string;
  comment_text: string;
  commenter_id: string;
  commenter_name: string;
  commenter_raves: number;
  commenter_craft: string;
  commenter_city: string;
  commenter_headshot: string | null;
  created_at: string;
  pending?: boolean;
}

export default function JobDetailPage() {
  const params = useParams();
  const router = useRouter();
  const jobId = params.jobId as string;
  const { user } = useAuth();
  const toast = useToast();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [commentsError, setCommentsError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadComments = useCallback(async () => {
    setCommentsError('');
    try {
      const result = await api.getComments(jobId);
      setComments(result.data || []);
    } catch (err) {
      setCommentsError(errorText(err, "Couldn't load pitches. Try again."));
    }
  }, [jobId]);

  const loadJob = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await api.getJob(jobId);
      setJob(data);
      loadComments();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setLoadError('This job was closed or removed.');
      } else {
        setLoadError(errorText(err, "Couldn't load this job. Try again."));
      }
    } finally {
      setLoading(false);
    }
  }, [jobId, loadComments]);

  useEffect(() => {
    loadJob();
  }, [loadJob]);

  async function handleSubmitComment(e: React.FormEvent) {
    e.preventDefault();
    const text = newComment.trim();
    if (!text || !user) return;
    setError('');
    setSubmitting(true);

    const tempId = `pending-${Date.now()}`;
    const optimistic: Comment = {
      id: tempId,
      comment_text: text,
      commenter_id: user.id,
      commenter_name: user.full_name,
      commenter_raves: user.total_raves,
      commenter_craft: user.primary_craft || '',
      commenter_city: user.home_city || '',
      commenter_headshot: null,
      created_at: new Date().toISOString(),
      pending: true,
    };
    setComments((prev) => [optimistic, ...prev]);
    setNewComment('');

    try {
      await api.addComment(jobId, text);
      await loadComments();
    } catch (err) {
      setComments((prev) => prev.filter((c) => c.id !== tempId));
      setNewComment(text);
      const message = errorText(err, "Couldn't send your pitch. Try again.");
      setError(message);
      toast(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMessage(commenterId: string) {
    try {
      const room = await api.createChatRoom(commenterId, jobId);
      router.push(`/chat?room=${room.id}`);
    } catch (err) {
      toast(errorText(err, "Couldn't start the conversation. Try again."));
    }
  }

  if (loading) {
    return (
      <div className="container page" style={{ maxWidth: '800px' }} role="status" aria-label="Loading job">
        <SkeletonBlock width="30%" height={14} />
        <div style={{ margin: '20px 0 8px' }}><SkeletonBlock width="60%" height={32} /></div>
        <SkeletonBlock width="40%" height={14} />
        <div style={{ marginTop: '32px' }}><SkeletonRows count={2} /></div>
      </div>
    );
  }

  if (loadError || !job) {
    return (
      <div className="container page" style={{ maxWidth: '800px' }}>
        <Link href="/jobs" className="muted" style={{ fontSize: '14px' }}>Jobs</Link>
        <ErrorState message={loadError || 'This job was closed or removed.'} onRetry={loadError.includes('closed or removed') ? undefined : loadJob} />
      </div>
    );
  }

  const canPitch = user && job.status === 'OPEN' && user.id !== job.poster_id;

  return (
    <div className="container page" style={{ maxWidth: '800px' }}>
      <nav aria-label="Breadcrumb" className="muted" style={{ fontSize: '14px', marginBottom: '20px' }}>
        <Link href="/jobs">Jobs</Link> / <span>{job.title}</span>
      </nav>

      <header>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '16px' }}>
          <h1 style={{ fontSize: '1.9rem' }}>{job.title}</h1>
          <span className="tag" style={{ color: job.status === 'OPEN' ? 'var(--success)' : 'var(--error)', borderColor: 'currentColor' }}>
            {job.status === 'OPEN' ? 'Open' : 'Closed'}
          </span>
        </div>
        <p className="meta" style={{ marginTop: '6px' }}>
          <span>{job.poster_name}</span>
          <span className="rave-count">{job.poster_raves} Raves</span>
          {job.target_craft && <span>{job.target_craft}</span>}
          {job.location && <span>{job.location}</span>}
          {job.budget_range && <span>{job.budget_range}</span>}
          <span>Posted {new Date(job.created_at).toLocaleDateString()}</span>
        </p>
      </header>

      <p style={{ marginTop: '24px', lineHeight: 1.65, whiteSpace: 'pre-wrap', maxWidth: '70ch' }}>{job.description}</p>

      <hr className="divider" />

      <section aria-labelledby="pitches-heading">
        <h2 id="pitches-heading" style={{ marginBottom: '16px' }}>Pitches ({comments.length})</h2>

        {canPitch && (
          <form onSubmit={handleSubmitComment} style={{ marginBottom: '28px' }}>
            <label htmlFor="pitch" className="field-label">Your pitch</label>
            <textarea
              id="pitch"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Say why you fit: past work, gear you own, dates you're free, and a portfolio link."
              rows={4}
              style={{ resize: 'vertical', marginBottom: '12px' }}
              required
              minLength={10}
            />
            {error && <p role="alert" className="field-error" style={{ marginBottom: '12px' }}>{error}</p>}
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Sending' : 'Send pitch'}
            </button>
          </form>
        )}

        {commentsError ? (
          <ErrorState message={commentsError} onRetry={loadComments} />
        ) : comments.length === 0 ? (
          <EmptyState title="No pitches yet." help={canPitch ? 'Yours would be the first.' : undefined} />
        ) : (
          <div className="row-list">
            {comments.map((comment) => (
              <article key={comment.id} className="row" style={{ opacity: comment.pending ? 0.6 : 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' }}>
                  <div>
                    <Link href={`/profile/${comment.commenter_id}`}><strong>{comment.commenter_name}</strong></Link>
                    <p className="meta">
                      {comment.commenter_craft && <span>{comment.commenter_craft}</span>}
                      <span className="rave-count">{comment.commenter_raves} Raves</span>
                      {comment.commenter_city && <span>{comment.commenter_city}</span>}
                    </p>
                  </div>
                  {user && user.id === job.poster_id && (
                    <button className="btn-secondary" style={{ padding: '6px 14px', fontSize: '13px' }} onClick={() => handleMessage(comment.commenter_id)}>
                      Message
                    </button>
                  )}
                </div>
                <p style={{ marginTop: '10px', lineHeight: 1.55, whiteSpace: 'pre-wrap', maxWidth: '70ch' }}>{comment.comment_text}</p>
                <p className="muted" style={{ fontSize: '12px', marginTop: '8px' }}>
                  {comment.pending ? 'Sending' : new Date(comment.created_at).toLocaleString()}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
