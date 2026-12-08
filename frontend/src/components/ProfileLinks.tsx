'use client';
import type { ProfileLink } from '@/lib/api';

const PLATFORM_LABEL: Record<ProfileLink['platform'], string> = {
  imdb: 'IMDb', youtube: 'YouTube', instagram: 'Instagram', vimeo: 'Vimeo', website: 'Website',
};

/** Public list of a member's links. rel keeps referrer and search weight away from user-supplied URLs. */
export default function ProfileLinks({ links }: { links: ProfileLink[] }) {
  if (links.length === 0) return <p className="muted">No links yet.</p>;
  return (
    <ul style={{ listStyle: 'none', display: 'grid', gap: '8px' }}>
      {links.map((l) => (
        <li key={l.id} style={{ display: 'flex', gap: '10px', alignItems: 'baseline' }}>
          <span className="tag">{PLATFORM_LABEL[l.platform]}</span>
          <a href={l.url} target="_blank" rel="noopener noreferrer nofollow">{l.label}</a>
        </li>
      ))}
    </ul>
  );
}
