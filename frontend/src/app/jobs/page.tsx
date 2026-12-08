'use client';

import { Suspense, useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import CreateJobForm from '@/components/CreateJobForm';
import { SkeletonRows } from '@/components/Skeleton';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';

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
  return (
    <Suspense fallback={<div className="container page"><SkeletonRows count={4} /></div>}>
      <JobsContent />
    </Suspense>
  );
}

function JobsContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') === '1' && user) setShowCreateForm(true);
  }, [searchParams, user]);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.getJobs({ status: 'OPEN' });
      setJobs(result.data || []);
    } catch (err) {
      setError(errorText(err, "Couldn't load jobs. Try again."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const closeForm = useCallback(() => {
    setShowCreateForm(false);
    if (searchParams.get('new')) router.replace('/jobs');
  }, [router, searchParams]);

  return (
    <div className="container page">
      <header className="page-head">
        <div>
          <h1>Jobs</h1>
          <p>Open requirements from producers and directors. Pitch in the comments.</p>
        </div>
        {user && !showCreateForm && (
          <button className="btn-primary" onClick={() => setShowCreateForm(true)}>
            Post a job
          </button>
        )}
      </header>

      {showCreateForm && (
        <CreateJobForm onCreated={() => { closeForm(); loadJobs(); }} onClose={closeForm} />
      )}

      {loading ? (
        <SkeletonRows count={4} label="Loading jobs" />
      ) : error ? (
        <ErrorState message={error} onRetry={loadJobs} />
      ) : jobs.length === 0 ? (
        <EmptyState
          title="No open jobs for this craft yet."
          help="Jobs you post show up here, and crew can pitch right away."
          action={user && !showCreateForm ? <button className="btn-primary" onClick={() => setShowCreateForm(true)}>Post a job</button> : undefined}
        />
      ) : (
        <div className="row-list">
          {jobs.map((job) => (
            <Link key={job.id} href={`/jobs/${job.id}`} className="row">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', alignItems: 'baseline' }}>
                <h3>{job.title}</h3>
                <span className="tag">{job.target_craft || job.department}</span>
              </div>
              <p className="meta" style={{ marginTop: '2px' }}>
                <span>{job.poster_name}</span>
                <span className="rave-count">{job.poster_raves} Raves</span>
                <span>{job.comment_count} pitches</span>
                <span>{new Date(job.created_at).toLocaleDateString()}</span>
              </p>
              <p className="muted" style={{ marginTop: '8px', fontSize: '14px', maxWidth: '75ch' }}>
                {job.description.length > 200 ? `${job.description.substring(0, 200)}…` : job.description}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
