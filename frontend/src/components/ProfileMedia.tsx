'use client';
import Link from 'next/link';
import type { MediaItem } from '@/lib/api';

export const MEDIA_SLOTS = 4;

/** Public view of a member's media: three stills in a fixed row, then the video. Nothing autoplays. */
export default function ProfileMedia({ media, own }: { media: MediaItem[]; own?: boolean }) {
  const stills = media.filter((m) => m.kind === 'still').sort((a, b) => a.slot - b.slot);
  const video = media.find((m) => m.kind === 'video');
  if (media.length === 0) {
    return (
      <p className="muted">
        {own ? (
          <>No photos or video yet. <Link href="/profile/edit">Add up to three photos and a video of up to 60 seconds.</Link></>
        ) : (
          'No photos or video yet.'
        )}
      </p>
    );
  }
  return (
    <div style={{ display: 'grid', gap: '12px' }}>
      {stills.length > 0 && (
        <div className="media-grid" aria-label="Photos">
          {stills.map((s) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={s.slot}
              src={s.url}
              srcSet={s.thumb_url ? `${s.thumb_url} 400w, ${s.url} 1080w` : undefined}
              sizes="(max-width: 700px) 33vw, 230px"
              alt={`Photo ${s.slot}`}
              loading="lazy"
              width={s.width ?? undefined}
              height={s.height ?? undefined}
            />
          ))}
        </div>
      )}
      {video && (
        <video
          className="media-video"
          controls
          preload="none"
          playsInline
          poster={video.poster_url ?? undefined}
          aria-label="Profile video"
        >
          <source src={video.url} type="video/mp4" />
          Your browser cannot play this video.
        </video>
      )}
      {own && media.length < MEDIA_SLOTS && (
        <p className="muted" style={{ fontSize: '14px' }}>
          {media.length} of {MEDIA_SLOTS} filled. <Link href="/profile/edit">Add the rest</Link>
        </p>
      )}
    </div>
  );
}
