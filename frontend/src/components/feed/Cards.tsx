'use client';
import Link from 'next/link';
import { AdCardData, CallCardData, FeedReason, PersonCardData } from '@/lib/api';
import { track } from '@/lib/activity';
import { shortDate } from '@/lib/dates';
import VerifiedBadge from '../VerifiedBadge';

export function PersonCard({ id, reason, data, onHide }: { id: string; reason: FeedReason; data: PersonCardData; onHide: (id: string) => void }) {
  const place = [data.home_city, data.home_state].filter(Boolean).join(', ');
  return (
    <article className="feed-item" data-feed-item data-item-id={id} data-item-type="person" tabIndex={-1} aria-label={`Person: ${data.full_name}`}>
      <p className="feed-reason">{reason.text}</p>
      <div className="feed-meta">
        <Link href={`/profile/${data.id}`} style={{ fontWeight: 600 }}>{data.full_name}</Link>
        <VerifiedBadge verified={data.verified} />
        {data.craft_name && <span className="muted">{data.craft_name}</span>}
        {place && <span className="muted">{place}</span>}
        <span className="muted">{data.total_raves} Raves</span>
      </div>
      <div className="feed-actions">
        <Link href={`/profile/${data.id}`}><button className="btn-secondary" type="button">View profile</button></Link>
        <button className="btn-link" type="button" onClick={() => onHide(id)}>Not interested</button>
      </div>
    </article>
  );
}

const URGENCY: Record<CallCardData['urgency'], string> = { urgent: 'Urgent', normal: 'Open', planned: 'Planned' };

export function CrewCallCard({ id, reason, data, onHide }: { id: string; reason: FeedReason; data: CallCardData; onHide: (id: string) => void }) {
  const place = [data.location_city, data.location_state].filter(Boolean).join(', ');
  return (
    <article className="feed-item" data-feed-item data-item-id={id} data-item-type="call" tabIndex={-1} aria-label={`Crew call: ${data.title}`}>
      <p className="feed-reason">{reason.text}</p>
      <div className="feed-meta">
        <span className="tag">{URGENCY[data.urgency]}</span>
        <Link href={`/crewcalls/${data.id}`} style={{ fontWeight: 600 }}>{data.title}</Link>
      </div>
      <p className="meta" style={{ marginTop: '6px' }}>
        {data.target_craft && <span>{data.target_craft}</span>}
        {place && <span>{place}</span>}
        <span>{shortDate(data.start_date)} to {shortDate(data.end_date)}</span>
        {data.day_rate && <span>{data.day_rate}</span>}
        <span>{data.application_count} applied</span>
      </p>
      <p className="muted" style={{ fontSize: '13px', marginTop: '4px' }}>Posted by <Link href={`/profile/${data.poster_id}`}>{data.poster_name}</Link></p>
      <div className="feed-actions">
        <Link href={`/crewcalls/${data.id}`}><button className="btn-primary" type="button">See the call</button></Link>
        <button className="btn-link" type="button" onClick={() => onHide(id)}>Not interested</button>
      </div>
    </article>
  );
}

/** House ad. Always labelled "Sponsored" in plain text; no accent colour and no hide action. */
export function SponsoredCard({ id, data }: { id: string; data: AdCardData }) {
  return (
    <article className="feed-item" data-feed-item data-item-id={id} data-item-type="ad" tabIndex={-1} aria-label={`Sponsored: ${data.headline}`}>
      <p className="sponsored-label">Sponsored</p>
      <div className="feed-meta" style={{ marginTop: '4px' }}>
        <span className="muted">{data.advertiser_name}</span>
      </div>
      <p style={{ fontWeight: 600, marginTop: '6px' }}>{data.headline}</p>
      <p className="feed-body" style={{ marginTop: '4px' }}>{data.body}</p>
      <a
        className="sponsored-cta"
        href={data.cta_url}
        target="_blank"
        rel="noopener noreferrer nofollow sponsored"
        onClick={() => track('ad_click', 'ad', id)}
      >
        {data.cta_label}
      </a>
    </article>
  );
}