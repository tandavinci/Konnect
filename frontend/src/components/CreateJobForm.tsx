'use client';

import { useState, useEffect, useRef } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';

export default function CreateJobForm({ onCreated, onClose }: { onCreated: () => void; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [craftId, setCraftId] = useState(0);
  const [crafts, setCrafts] = useState<{ id: number; craft_name: string; department: string }[]>([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    api.getCrafts().then((data) => {
      setCrafts(data.crafts || []);
      if (data.crafts?.length > 0) setCraftId(data.crafts[0].id);
    }).catch(() => {
      setError("Couldn't load the craft list. Close this form and try again.");
    });
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.createJob({ title, description, target_craft_id: craftId });
      onCreated();
    } catch (err) {
      setError(errorText(err, "Couldn't post the job. Check the details and try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card" style={{ marginBottom: '32px' }} role="dialog" aria-label="Post a job">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '16px' }}>
        <h2>Post a job</h2>
        <span className="muted" style={{ fontSize: '12px' }}><span className="kbd">Esc</span> to close</span>
      </div>
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '14px' }}>
          <label htmlFor="job-title" className="field-label">Title</label>
          <input id="job-title" ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Gaffer for 3-day ad shoot, Mumbai" required />
        </div>
        <div style={{ marginBottom: '14px' }}>
          <label htmlFor="job-craft" className="field-label">Craft you need</label>
          <select id="job-craft" value={craftId} onChange={(e) => setCraftId(Number(e.target.value))}>
            {crafts.map((craft) => (
              <option key={craft.id} value={craft.id}>
                {craft.department}: {craft.craft_name}
              </option>
            ))}
          </select>
        </div>
        <div style={{ marginBottom: '14px' }}>
          <label htmlFor="job-desc" className="field-label">Details</label>
          <textarea id="job-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Dates, location, gear on the package, day rate" required rows={4} style={{ resize: 'vertical' }} />
        </div>
        {error && <p role="alert" className="field-error" style={{ marginBottom: '12px' }}>{error}</p>}
        <div style={{ display: 'flex', gap: '12px' }}>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Posting' : 'Post job'}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
