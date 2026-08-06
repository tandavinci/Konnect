'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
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
}

export default function JobDetailPage() {
  const params = useParams();
  const jobId = params.jobId as string;
  const { user } = useAuth();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    loadJob();
    loadComments();
  }, [jobId]);

  async function loadJob() {
    try {
      const data = await api.getJob(jobId);
      setJob(data);
    } catch (err) {
      console.error('Failed to load job:', err);
    } finally {
      setLoading(false);
    }
  }

  async function loadComments() {
    try {
      const result = await api.getComments(jobId);
      setComments(result.data || []);
    } catch (err) {
      console.error('Failed to load comments:', err);
    }
  }

  async function handleSubmitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!newComment.trim()) return;
    setError('');
    setSubmitting(true);

    try {
      await api.addComment(jobId, newComment);
      setNewComment('');
      loadComments();
    } catch (err: any) {
      setError(err.message || 'Failed to submit pitch');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMessage(commenterId: string) {
    try {
      const room = await api.createChatRoom(commenterId, jobId);
      window.location.href = `/chat?room=${room.id}`;
    } catch (err: any) {
      alert(err.message || 'Cannot start conversation');
    }
  }

  if (loading) return <div className="container" style={{ padding: '60px 20px' }}>Loading...</div>;
  if (!job) return <div className="container" style={{ padding: '60px 20px' }}>Job not found.</div>;

  return (
    <div className="container" style={{ padding: '40px 20px', maxWidth: '800px' }}>
      <Link href="/jobs" style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Back to Jobs</Link>

      <div className="card" style={{ marginTop: '16px', marginBottom: '32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h1 style={{ fontSize: '1.5rem' }}>{job.title}</h1>
            <p style={{ color: 'var(--text-secondary)', marginTop: '4px' }}>
              Posted by <strong>{job.poster_name}</strong> ({job.poster_raves} Raves)
            </p>
          </div>
          <span className="badge" style={{ backgroundColor: job.status === 'OPEN' ? 'rgba(76,175,80,0.15)' : 'rgba(244,67,54,0.15)', color: job.status === 'OPEN' ? 'var(--success)' : 'var(--error)' }}>
            {job.status}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
          {job.target_craft && <span className="badge">{job.target_craft}</span>}
          {job.location && <span className="badge">{job.location}</span>}
          {job.budget_range && <span className="badge">{job.budget_range}</span>}
        </div>

        <p style={{ marginTop: '20px', lineHeight: '1.6', whiteSpace: 'pre-wrap' }}>{job.description}</p>

        <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginTop: '16px' }}>
          Posted {new Date(job.created_at).toLocaleDateString()}
        </p>
      </div>

      <section>
        <h2 style={{ marginBottom: '20px' }}>Pitches ({comments.length})</h2>

        {user && job.status === 'OPEN' && user.id !== job.poster_id && (
          <form onSubmit={handleSubmitComment} style={{ marginBottom: '24px' }}>
            {error && <div style={{ color: 'var(--error)', marginBottom: '8px', fontSize: '14px' }}>{error}</div>}
            <textarea
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Write your pitch... Share why you're a great fit, your relevant experience, and portfolio links."
              rows={4}
              style={{ resize: 'vertical', marginBottom: '12px' }}
              required
              minLength={10}
            />
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Pitch'}
            </button>
          </form>
        )}

        <div style={{ display: 'grid', gap: '12px' }}>
          {comments.map((comment) => (
            <div key={comment.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <strong>{comment.commenter_name}</strong>
                  <div style={{ display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                    {comment.commenter_craft && <span className="badge">{comment.commenter_craft}</span>}
                    <span className="badge badge-rave">{comment.commenter_raves} Raves</span>
                    {comment.commenter_city && <span className="badge">{comment.commenter_city}</span>}
                  </div>
                </div>
                {user && user.id === job.poster_id && (
                  <button className="btn-primary" style={{ padding: '6px 14px', fontSize: '13px' }} onClick={() => handleMessage(comment.commenter_id)}>
                    Message
                  </button>
                )}
              </div>
              <p style={{ marginTop: '12px', lineHeight: '1.5', whiteSpace: 'pre-wrap' }}>{comment.comment_text}</p>
              <p style={{ color: 'var(--text-secondary)', fontSize: '12px', marginTop: '8px' }}>
                {new Date(comment.created_at).toLocaleString()}
              </p>
            </div>
          ))}

          {comments.length === 0 && (
            <p style={{ color: 'var(--text-secondary)' }}>No pitches yet. Be the first to apply!</p>
          )}
        </div>
      </section>
    </div>
  );
}
