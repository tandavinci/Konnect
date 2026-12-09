'use client';
import { useRef, useState } from 'react';
import { api, MakeFile } from '@/lib/api';
import { errorText } from '@/lib/errors';
import ConfirmDialog from '../ConfirmDialog';
import EmptyState from '../EmptyState';
import ErrorState from '../ErrorState';
import { formatBytes, MakeContext, SkeletonList, useLoad } from './shared';

const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/quicktime,audio/mpeg,audio/mp4,audio/wav';

export default function FilesTab({ ctx }: { ctx: MakeContext }) {
  const { teamId, userId, ownerId } = ctx;
  const files = useLoad(() => api.makeFiles(teamId), ctx.tick, [teamId]);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<MakeFile | null>(null);

  async function upload(file: File) {
    setUploading(file.name);
    setError('');
    try {
      await api.makeUploadFile(teamId, file);
      await files.reload(true);
    } catch (err) {
      setError(errorText(err, "Couldn't upload that file. Try again."));
    } finally {
      setUploading('');
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function open(f: MakeFile) {
    setError('');
    try {
      const { url } = await api.makeFileUrl(teamId, f.id);
      window.open(url, '_blank', 'noopener');
    } catch (err) {
      setError(errorText(err, "Couldn't open that file. Try again."));
    }
  }

  async function remove() {
    if (!deleting) return;
    const id = deleting.id;
    setDeleting(null);
    try {
      await api.makeDeleteFile(teamId, id);
      await files.reload(true);
    } catch (err) {
      setError(errorText(err, "Couldn't delete that file. Try again."));
    }
  }

  if (files.loading) return <SkeletonList label="Loading files" />;
  if (files.error) return <ErrorState message={files.error} onRetry={() => files.reload()} />;
  const list = files.data || [];

  return (
    <section aria-label="Files">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
        <p className="muted" style={{ fontSize: '14px' }}>Images and PDFs up to 25 MB. Video and audio up to 100 MB. Only people on this team can open them.</p>
        <div>
          <input ref={inputRef} id="make-file-input" className="visually-hidden" type="file" accept={ACCEPT} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
          <label htmlFor="make-file-input" className="btn-primary" style={{ display: 'inline-block', padding: '8px 16px', cursor: 'pointer', borderRadius: 'var(--radius)', fontWeight: 600 }}>
            {uploading ? `Uploading ${uploading}` : 'Upload a file'}
          </label>
        </div>
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
      {list.length === 0 ? (
        <EmptyState title="No files shared yet." help="Share a lookbook, a script PDF, a rough cut or a sound recording. It goes into a private bucket and the team gets a link in the chat." />
      ) : (
        <div className="row-list">
          {list.map((f) => (
            <div key={f.id} className="row" data-testid="file-row">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'baseline' }}>
                <button type="button" className="btn-link" onClick={() => open(f)}>{f.name}</button>
                <span className="muted" style={{ fontSize: '13px' }}>{formatBytes(Number(f.bytes))}</span>
              </div>
              <p className="meta" style={{ marginTop: '2px' }}>
                <span>{f.uploader_name || 'Someone'}</span>
                <span>{new Date(f.created_at).toLocaleDateString()}</span>
              </p>
              {(f.uploaded_by === userId || ownerId === userId) && (
                <button type="button" className="btn-link" style={{ fontSize: '13px', marginTop: '4px' }} onClick={() => setDeleting(f)} aria-label={`Delete ${f.name}`}>Delete</button>
              )}
            </div>
          ))}
        </div>
      )}
      {deleting && (
        <ConfirmDialog title="Delete this file?" body={`"${deleting.name}" is removed for everyone on the team.`} confirmLabel="Delete" danger onConfirm={remove} onCancel={() => setDeleting(null)} />
      )}
    </section>
  );
}
