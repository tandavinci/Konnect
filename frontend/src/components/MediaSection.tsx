'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, MediaItem } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SkeletonBlock } from './Skeleton';
import ErrorState from './ErrorState';
import ConfirmDialog from './ConfirmDialog';

const MAX_VIDEO_MB = 40;
const MAX_STILL_MB = 5;
const MAX_SECONDS = 60;

/** Read the length of a local video so a too-long file is refused before it uploads. Null when the browser cannot tell. */
function videoSeconds(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    const done = (n: number | null) => { URL.revokeObjectURL(url); resolve(n); };
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}

/** Profile > Photos and video. Slots 1-3 are photos, slot 4 is one video of up to 60 seconds. */
export default function MediaSection() {
  const [media, setMedia] = useState<MediaItem[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [slotError, setSlotError] = useState<Record<number, string>>({});
  const [confirmSlot, setConfirmSlot] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const stillInputs = useRef<Record<number, HTMLInputElement | null>>({});
  const videoInput = useRef<HTMLInputElement | null>(null);

  const load = useCallback(() => {
    setLoadError('');
    api.getMyMedia().then(setMedia).catch((err) => setLoadError(errorText(err, "Couldn't load your photos and video. Try again.")));
  }, []);
  useEffect(load, [load]);

  const bySlot = (slot: number) => media?.find((m) => m.slot === slot);
  const setError = (slot: number, text: string) => setSlotError((e) => ({ ...e, [slot]: text }));

  async function chooseStill(slot: number, file: File | undefined) {
    if (!file) return;
    setError(slot, '');
    setMessage('');
    if (file.size > MAX_STILL_MB * 1024 * 1024) {
      setError(slot, `That photo is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${MAX_STILL_MB} MB.`);
      return;
    }
    setBusySlot(slot);
    try {
      const item = await api.uploadStill(slot, file);
      setMedia((m) => [...(m ?? []).filter((x) => x.slot !== slot), item]);
      setMessage(`Photo ${slot} saved.`);
    } catch (err) {
      setError(slot, errorText(err, "Couldn't upload that photo. Try again."));
    } finally {
      setBusySlot(null);
      const input = stillInputs.current[slot];
      if (input) input.value = '';
    }
  }

  async function chooseVideo(file: File | undefined) {
    if (!file) return;
    setError(4, '');
    setMessage('');
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setError(4, `That video is ${Math.ceil(file.size / 1024 / 1024)} MB. The limit is ${MAX_VIDEO_MB} MB.`);
      return;
    }
    const seconds = await videoSeconds(file);
    if (seconds !== null && seconds > MAX_SECONDS + 0.5) {
      setError(4, `That video is ${Math.round(seconds)} seconds. The limit is ${MAX_SECONDS}.`);
      return;
    }
    setBusySlot(4);
    setProgress(0);
    try {
      const item = await api.uploadVideo(file, setProgress);
      setMedia((m) => [...(m ?? []).filter((x) => x.slot !== 4), item]);
      setMessage('Video saved.');
    } catch (err) {
      setError(4, errorText(err, "Couldn't upload that video. Try again."));
    } finally {
      setBusySlot(null);
      setProgress(null);
      if (videoInput.current) videoInput.current.value = '';
    }
  }

  async function remove(slot: number) {
    setConfirmSlot(null);
    setError(slot, '');
    setBusySlot(slot);
    try {
      await api.deleteMedia(slot);
      setMedia((m) => (m ?? []).filter((x) => x.slot !== slot));
      setMessage(slot === 4 ? 'Video removed.' : `Photo ${slot} removed.`);
    } catch (err) {
      setError(slot, errorText(err, "Couldn't remove that. Try again."));
    } finally {
      setBusySlot(null);
    }
  }

  const filled = media?.length ?? 0;
  return (
    <section aria-labelledby="media-heading">
      <h2 id="media-heading" style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>Photos and video</h2>
      <p className="muted" style={{ margin: '8px 0 14px', fontSize: '14px' }}>
        Three photos and one video make a complete profile. Photos: JPEG, PNG or WebP, up to {MAX_STILL_MB} MB. Location data in photos is removed.
        Video: MP4 in H.264, up to {MAX_SECONDS} seconds and {MAX_VIDEO_MB} MB. Any length up to 60 seconds is fine.
      </p>
      {loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : media === null ? (
        <div role="status" aria-label="Loading your photos and video" className="media-grid">
          <SkeletonBlock height={140} /><SkeletonBlock height={140} /><SkeletonBlock height={140} />
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '16px' }}>
          <p role="status" style={{ fontSize: '14px', fontWeight: 600 }}>{filled} of 4 filled</p>
          <div className="media-grid">
            {[1, 2, 3].map((slot) => {
              const item = bySlot(slot);
              return (
                <div key={slot} className="media-slot">
                  {item ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.thumb_url ?? item.url} alt={`Photo ${slot}`} />
                  ) : (
                    <div className="media-empty">Photo {slot} is empty</div>
                  )}
                  <div className="media-actions">
                    <input
                      ref={(el) => { stillInputs.current[slot] = el; }}
                      id={`still-${slot}`}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="visually-hidden"
                      onChange={(e) => chooseStill(slot, e.target.files?.[0])}
                      disabled={busySlot !== null}
                    />
                    <label htmlFor={`still-${slot}`} className="btn-secondary" aria-disabled={busySlot !== null} style={{ cursor: 'pointer' }}>
                      {busySlot === slot ? 'Uploading...' : item ? 'Replace' : 'Add photo'}
                    </label>
                    {item && <button type="button" className="btn-link" onClick={() => setConfirmSlot(slot)} disabled={busySlot !== null}>Remove</button>}
                  </div>
                  {slotError[slot] && <p role="alert" className="field-error">{slotError[slot]}</p>}
                </div>
              );
            })}
          </div>
          <div className="media-slot" style={{ maxWidth: '520px' }}>
            {bySlot(4) ? (
              <video className="media-video" controls preload="none" playsInline poster={bySlot(4)!.poster_url ?? undefined} aria-label="Your profile video">
                <source src={bySlot(4)!.url} type="video/mp4" />
              </video>
            ) : (
              <div className="media-empty">No video yet</div>
            )}
            {progress !== null && (
              <div>
                <progress value={progress} max={1} aria-label="Video upload progress" style={{ width: '100%' }} />
                <p className="muted" style={{ fontSize: '13px' }}>
                  {progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : 'Checking the video...'}
                </p>
              </div>
            )}
            <div className="media-actions">
              <input
                ref={videoInput}
                id="video-file"
                type="file"
                accept="video/mp4,video/quicktime"
                className="visually-hidden"
                onChange={(e) => chooseVideo(e.target.files?.[0])}
                disabled={busySlot !== null}
              />
              <label htmlFor="video-file" className="btn-secondary" aria-disabled={busySlot !== null} style={{ cursor: 'pointer' }}>
                {busySlot === 4 ? 'Working...' : bySlot(4) ? 'Replace video' : 'Add video'}
              </label>
              {bySlot(4) && <button type="button" className="btn-link" onClick={() => setConfirmSlot(4)} disabled={busySlot !== null}>Remove</button>}
            </div>
            {slotError[4] && <p role="alert" className="field-error">{slotError[4]}</p>}
          </div>
          {message && <p role="status" className="muted" style={{ fontSize: '14px' }}>{message}</p>}
        </div>
      )}
      {confirmSlot !== null && (
        <ConfirmDialog
          title={confirmSlot === 4 ? 'Remove your video?' : `Remove photo ${confirmSlot}?`}
          body="It disappears from your profile at once."
          confirmLabel="Remove"
          danger
          onCancel={() => setConfirmSlot(null)}
          onConfirm={() => remove(confirmSlot)}
        />
      )}
    </section>
  );
}
