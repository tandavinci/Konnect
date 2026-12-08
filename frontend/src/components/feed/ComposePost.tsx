'use client';
import { useEffect, useRef, useState } from 'react';
import { api, Post } from '@/lib/api';
import { errorText } from '@/lib/errors';
import InterestChips from '../InterestChips';

const MAX_IMAGES = 4;

/** New post: structured fields only (text, chips, up to 4 photos, one link). Esc closes. */
export default function ComposePost({ onPosted, onClose }: { onPosted: (p: Post) => void; onClose: () => void }) {
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<number[]>([]);
  const [link, setLink] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { bodyRef.current?.focus(); }, []);
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const ready = body.trim().length > 0 && tags.length >= 1 && tags.length <= 5;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      const post = await api.createPost({ body: body.trim(), interestIds: tags, linkUrl: link.trim() || undefined, images: files });
      onPosted(post);
    } catch (err) {
      setError(errorText(err, "Couldn't publish your post. Try again."));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label="New post" style={{ display: 'grid', gap: '16px', padding: '16px 0 24px', borderBottom: '1px solid var(--border-strong)', marginBottom: '8px' }}>
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>New post</h2>
      <div>
        <label htmlFor="post-body" className="field-label">What did you work on?</label>
        <textarea id="post-body" ref={bodyRef} value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={2000} placeholder="A scene you lit, a cut you finished, a day on set" />
      </div>
      <div>
        <label htmlFor="post-photos" className="field-label">Photos (up to {MAX_IMAGES}, 5 MB each)</label>
        <input
          id="post-photos"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, MAX_IMAGES))}
        />
        {previews.length > 0 && (
          <div className="thumb-row">
            {previews.map((u, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={u} src={u} alt={`Selected photo ${i + 1}`} />
            ))}
          </div>
        )}
      </div>
      <div>
        <label htmlFor="post-link" className="field-label">Link (optional, https only)</label>
        <input id="post-link" value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="https://vimeo.com/..." maxLength={500} />
      </div>
      <div>
        <p className="field-label">Tag 1 to 5 interests so the right people see it</p>
        <InterestChips selected={tags} onChange={setTags} max={5} groups={['genre', 'topic', 'craft']} />
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
      <div style={{ display: 'flex', gap: '12px' }}>
        <button type="submit" className="btn-primary" disabled={!ready || busy}>{busy ? 'Posting' : 'Post'}</button>
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
