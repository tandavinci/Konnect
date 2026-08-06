'use client';

import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';

interface Job {
  id: string;
  title: string;
  description: string;
  status: string;
  poster_name: string;
  poster_raves: number;
  target_craft: string;
  department: string;
  comment_count: number;
  created_at: string;
}

export default function JobsPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);

  useEffect(() => {
    loadJobs();
  }, []);

  async function loadJobs() {
    try {
      setLoading(true);
      const result = await api.getJobs({ status: 'OPEN' });
      setJobs(result.data || []);
    } catch (err) {
      console.error('Failed to load jobs:', err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container" style={{ padding: '40px 20px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <div>
          <h1>Job Board</h1>
          <p style={{ color: 'var(--text-secondary)' }}>Open requirements looking for crew</p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          {user && (
            <button className="btn-primary" onClick={() => setShowCreateForm(!showCreateForm)}>
              Post a Job
            </button>
          )}
        </div>
      </header>

      {showCreateForm && <CreateJobForm onCreated={() => { setShowCreateForm(false); loadJobs(); }} />}

      {loading ? (
        <p>Loading jobs...</p>
      ) : (
        <div style={{ display: 'grid', gap: '16px' }}>
          {jobs.map((job) => (
            <Link key={job.id} href={`/jobs/${job.id}`} style={{ textDecoration: 'none' }}>
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <h3>{job.title}</h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: '4px' }}>
                      by {job.poster_name} ({job.poster_raves} Raves)
                    </p>
                  </div>
                  <span className="badge">{job.target_craft || job.department}</span>
                </div>
                <p style={{ color: 'var(--text-secondary)', marginTop: '12px', fontSize: '14px' }}>
                  {job.description.substring(0, 200)}...
                </p>
                <div style={{ display: 'flex', gap: '16px', marginTop: '12px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                  <span>{job.comment_count} pitches</span>
                  <span>{new Date(job.created_at).toLocaleDateString()}</span>
                </div>
              </div>
            </Link>
          ))}

          {jobs.length === 0 && <p style={{ color: 'var(--text-secondary)' }}>No open jobs yet.</p>}
        </div>
      )}
    </div>
  );
}

function CreateJobForm({ onCreated }: { onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [craftId, setCraftId] = useState(0);
  const [crafts, setCrafts] = useState<{ id: number; craft_name: string; department: string }[]>([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.getCrafts().then((data) => {
      setCrafts(data.crafts || []);
      if (data.crafts?.length > 0) setCraftId(data.crafts[0].id);
    }).catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await api.createJob({ title, description, target_craft_id: craftId });
      onCreated();
    } catch (err: any) {
      setError(err.message || 'Failed to create job');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card" style={{ marginBottom: '24px' }}>
      <h3 style={{ marginBottom: '16px' }}>Post a Job Requirement</h3>
      {error && <div style={{ color: 'var(--error)', marginBottom: '12px' }}>{error}</div>}
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '12px' }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Job title (e.g., Looking for a DOP for short film)" required />
        </div>
        <div style={{ marginBottom: '12px' }}>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the role, project details, timeline..." required rows={4} style={{ resize: 'vertical' }} />
        </div>
        <div style={{ marginBottom: '16px' }}>
          <select value={craftId} onChange={(e) => setCraftId(Number(e.target.value))}>
            {crafts.map((craft) => (
              <option key={craft.id} value={craft.id}>
                {craft.department} — {craft.craft_name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting ? 'Posting...' : 'Post Job'}
        </button>
      </form>
    </div>
  );
}
