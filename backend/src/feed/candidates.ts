import { query } from '../config/database';
import { crewCallService } from '../services/crewcall.service';
import { Candidate, Intent, ViewerContext, ViewerInterest } from './types';
import { AFFINITY_DAILY_DECAY, applyAffinity } from './affinity';

/**
 * Candidate generation. Each generator is one fixed-text query with a hard LIMIT and
 * only bound parameters ($1, $2, ...). Nothing from a request is spliced into SQL.
 */

const DEFAULT_RADIUS_KM = 50;

interface ViewerRow {
  primary_craft_id: number | null;
  secondary_craft_id: number | null;
  department: string | null;
  home_city: string | null;
  home_state: string | null;
  lng: number | null;
  lat: number | null;
  intent: Intent | null;
}

export interface LoadedViewer {
  viewer: ViewerContext;
  lng: number | null;
  lat: number | null;
  hidden: { post: string[]; person: string[]; call: string[] };
}

export async function loadViewer(userId: string): Promise<LoadedViewer> {
  const base = await query(
    `SELECT up.primary_craft_id, up.secondary_craft_id, ct.department, ul.home_city, ul.home_state,
            ST_X(ul.live_coordinates::geometry) AS lng, ST_Y(ul.live_coordinates::geometry) AS lat, us.intent
     FROM users u
     LEFT JOIN user_profiles up ON up.user_id = u.id
     LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
     LEFT JOIN user_locations ul ON ul.user_id = u.id
     LEFT JOIN user_settings us ON us.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );
  const row: ViewerRow = base.rows[0] ?? {
    primary_craft_id: null, secondary_craft_id: null, department: null, home_city: null, home_state: null, lng: null, lat: null, intent: null,
  };

  // Existing members start with their craft as an inferred interest (weight 0.8), created on the first feed request.
  const crafts = [row.primary_craft_id, row.secondary_craft_id].filter((x): x is number => typeof x === 'number');
  if (crafts.length > 0) {
    const has = await query(`SELECT 1 FROM user_interests WHERE user_id = $1 LIMIT 1`, [userId]);
    if (has.rows.length === 0) {
      await query(
        `INSERT INTO user_interests (user_id, interest_id, weight, source)
         SELECT $1, i.id, 0.8, 'profile' FROM interests i WHERE i.craft_id = ANY($2::int[])
         ON CONFLICT (user_id, interest_id) DO NOTHING`,
        [userId, crafts]
      );
    }
  }

  const interestRows = await query(
    `SELECT i.id, i.label, ui.weight, ui.source,
            EXTRACT(EPOCH FROM (NOW() - ui.created_at)) / 86400 AS age_days
     FROM user_interests ui JOIN interests i ON i.id = ui.interest_id
     WHERE ui.user_id = $1`,
    [userId]
  );
  const picked: ViewerInterest[] = interestRows.rows.map((r: any) => ({
    id: r.id, label: r.label, weight: Number(r.weight), source: r.source, ageDays: Number(r.age_days),
  }));
  // Learned affinity (decayed to today) moves picked interests and adds inferred ones.
  const affinityRows = await query(
    `SELECT a.interest_id, i.label, a.score * POWER($2::real, EXTRACT(EPOCH FROM (NOW() - a.updated_at)) / 86400) AS score
     FROM user_interest_affinity a JOIN interests i ON i.id = a.interest_id
     WHERE a.user_id = $1`,
    [userId, AFFINITY_DAILY_DECAY]
  );
  const interests = applyAffinity(
    picked,
    affinityRows.rows.map((r: any) => ({ interest_id: r.interest_id, label: r.label, score: Number(r.score) }))
  ) as ViewerInterest[];

  // Adjacent: craft interests in the departments of the picked crafts (or the member's own) that were not picked.
  const adjacent = await query(
    `SELECT i.id FROM interests i JOIN crafts_taxonomy c ON c.id = i.craft_id
     WHERE i.kind = 'craft'
       AND c.department = ANY(
         ARRAY(SELECT DISTINCT c2.department::text FROM interests i2 JOIN crafts_taxonomy c2 ON c2.id = i2.craft_id
               WHERE i2.id = ANY($1::int[]))
         || COALESCE($3::text[], '{}'::text[]))
       AND NOT (i.id = ANY($1::int[]))
       AND (i.craft_id IS NULL OR i.craft_id <> ALL($2::int[]))`,
    [interests.map((i) => i.id), crafts.length ? crafts : [0], row.department ? [row.department] : []]
  );

  const [following, teammates, raves, peers, hidden] = await Promise.all([
    query(`SELECT followee_id AS id FROM follows WHERE follower_id = $1`, [userId]),
    query(
      `SELECT DISTINCT b.user_id AS id FROM team_members a
       JOIN team_members b ON b.team_id = a.team_id AND b.user_id <> a.user_id
       WHERE a.user_id = $1 AND a.status = 'active' AND b.status = 'active'`,
      [userId]
    ),
    query(
      `SELECT receiver_id AS id FROM raves_log WHERE giver_id = $1
       UNION SELECT giver_id FROM raves_log WHERE receiver_id = $1`,
      [userId]
    ),
    query(
      `SELECT c.poster_id AS id FROM crew_call_applications a JOIN crew_calls c ON c.id = a.crew_call_id WHERE a.applicant_id = $1
       UNION SELECT a.applicant_id FROM crew_call_applications a JOIN crew_calls c ON c.id = a.crew_call_id WHERE c.poster_id = $1`,
      [userId]
    ),
    query(`SELECT item_type, item_id FROM feed_hidden WHERE user_id = $1`, [userId]),
  ]);
  const ids = (r: { rows: { id: string }[] }) => r.rows.map((x) => x.id).filter(Boolean);
  const hiddenBy = { post: [] as string[], person: [] as string[], call: [] as string[] };
  for (const h of hidden.rows) (hiddenBy as any)[h.item_type].push(h.item_id);

  return {
    lng: row.lng, lat: row.lat, hidden: hiddenBy,
    viewer: {
      id: userId,
      intent: row.intent ?? 'both',
      primaryCraftId: row.primary_craft_id,
      secondaryCraftId: row.secondary_craft_id,
      department: row.department,
      city: row.home_city,
      state: row.home_state,
      radiusKm: DEFAULT_RADIUS_KM,
      interests,
      adjacentInterestIds: adjacent.rows.map((r: { id: number }) => r.id),
      following: ids(following), teammates: ids(teammates), raveLinks: ids(raves), callPeers: ids(peers),
    },
  };
}

const POST_SELECT = `
  SELECT p.id, p.author_id, p.created_at, u.account_tier,
         up.primary_craft_id AS craft_id, ct.craft_name, ct.department, ul.home_city, ul.home_state,
         COALESCE((SELECT ARRAY_AGG(pi.interest_id) FROM post_interests pi WHERE pi.post_id = p.id), '{}') AS interest_ids,
         (SELECT COUNT(*)::int FROM post_reactions r WHERE r.post_id = p.id)
           + 2 * (SELECT COUNT(*)::int FROM post_comments c WHERE c.post_id = p.id AND c.status = 'active') AS engagement,
         CASE WHEN $2::float8 IS NOT NULL AND $3::float8 IS NOT NULL AND ul.live_coordinates IS NOT NULL
              THEN ST_Distance(ul.live_coordinates, ST_SetSRID(ST_MakePoint($2::float8, $3::float8), 4326)::geography) / 1000
         END AS distance_km
  FROM posts p
  JOIN users u ON u.id = p.author_id
  LEFT JOIN user_profiles up ON up.user_id = u.id
  LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
  LEFT JOIN user_locations ul ON ul.user_id = u.id
  WHERE p.status = 'active' AND p.author_id <> $1 AND NOT (p.id = ANY($4::uuid[]))`;

function toPost(r: any): Candidate {
  return {
    type: 'post', id: r.id, ownerId: r.author_id, createdAt: new Date(r.created_at).toISOString(),
    interestIds: r.interest_ids ?? [], craftId: r.craft_id, craftName: r.craft_name, department: r.department,
    city: r.home_city, state: r.home_state, distanceKm: r.distance_km == null ? null : Number(r.distance_km),
    engagement: Number(r.engagement), skillOverlap: 0, tier: r.account_tier,
  };
}

async function postCandidates(v: LoadedViewer): Promise<Candidate[]> {
  const topInterests = [...v.viewer.interests].sort((a, b) => b.weight - a.weight).slice(0, 12).map((i) => i.id);
  const interestPool = Array.from(new Set([...topInterests, ...v.viewer.adjacentInterestIds]));
  const crafts = [v.viewer.primaryCraftId, v.viewer.secondaryCraftId].filter((x): x is number => typeof x === 'number');
  const common = (extra: any[]) => [v.viewer.id, v.lng, v.lat, v.hidden.post, ...extra];

  const [byInterest, rising, followed, byCraft] = await Promise.all([
    query(
      `${POST_SELECT}
         AND p.created_at > NOW() - INTERVAL '14 days'
         AND EXISTS (SELECT 1 FROM post_interests pi WHERE pi.post_id = p.id AND pi.interest_id = ANY($5::int[]))
       ORDER BY p.created_at DESC LIMIT 300`,
      common([interestPool])
    ),
    query(
      `${POST_SELECT} AND p.created_at > NOW() - INTERVAL '7 days'
       ORDER BY engagement DESC, p.created_at DESC LIMIT 100`,
      common([])
    ),
    query(
      `${POST_SELECT} AND p.created_at > NOW() - INTERVAL '30 days' AND p.author_id = ANY($5::uuid[])
       ORDER BY p.created_at DESC LIMIT 100`,
      common([v.viewer.following])
    ),
    query(
      `${POST_SELECT} AND p.created_at > NOW() - INTERVAL '14 days' AND up.primary_craft_id = ANY($5::int[])
       ORDER BY p.created_at DESC LIMIT 100`,
      common([crafts])
    ),
  ]);
  return [...byInterest.rows, ...rising.rows, ...followed.rows, ...byCraft.rows].map(toPost);
}

const MS_PER_DAY = 86_400_000;

async function callCandidates(v: LoadedViewer): Promise<Candidate[]> {
  const rows = await crewCallService.findCallsForUser(v.viewer.id, 100);
  const hidden = new Set(v.hidden.call);
  const mySkills = await query(`SELECT LOWER(skill_name) AS s FROM user_skills WHERE user_id = $1`, [v.viewer.id]);
  const have = new Set<string>(mySkills.rows.map((r: { s: string }) => r.s));
  const interestByCraft = await query(`SELECT id, craft_id FROM interests WHERE kind = 'craft'`);
  const craftInterest = new Map<number, number>(interestByCraft.rows.map((r: { id: number; craft_id: number }) => [r.craft_id, r.id]));
  return rows
    .filter((r: any) => !hidden.has(r.id))
    .map((r: any): Candidate => {
      const required: string[] = (r.required_skills ?? []).map((s: string) => s.toLowerCase());
      const overlap = required.length === 0 ? 0 : required.filter((s) => have.has(s)).length / required.length;
      const start = new Date(r.start_date).getTime();
      return {
        type: 'call', id: r.id, ownerId: r.poster_id, createdAt: new Date(r.created_at).toISOString(),
        interestIds: craftInterest.has(r.craft_id) ? [craftInterest.get(r.craft_id)!] : [],
        craftId: r.craft_id, craftName: r.craft_name, department: r.department,
        city: r.location_city, state: r.location_state,
        distanceKm: r.distance_km == null ? null : Number(r.distance_km), radiusKm: r.radius_km,
        engagement: Number(r.application_count), skillOverlap: overlap,
        urgency: r.urgency, startsInDays: Math.max(0, Math.floor((start - Date.now()) / MS_PER_DAY)),
        tier: 0, label: r.title,
      };
    });
}

const PERSON_SELECT = `
  SELECT u.id, u.account_tier, u.created_at, up.primary_craft_id AS craft_id, ct.craft_name, ct.department,
         ul.home_city, ul.home_state,
         ((up.bio IS NOT NULL AND up.bio <> '') OR up.headshot_url IS NOT NULL) AS has_profile_content,
         COALESCE((SELECT ARRAY_AGG(ui.interest_id) FROM user_interests ui WHERE ui.user_id = u.id), '{}') AS interest_ids,
         COALESCE((SELECT ARRAY_AGG(LOWER(us.skill_name)) FROM user_skills us WHERE us.user_id = u.id), '{}') AS skills,
         (SELECT COUNT(*)::int FROM raves_log r WHERE r.receiver_id = u.id AND r.created_at > NOW() - INTERVAL '14 days') AS engagement,
         CASE WHEN $2::float8 IS NOT NULL AND $3::float8 IS NOT NULL AND ul.live_coordinates IS NOT NULL
              THEN ST_Distance(ul.live_coordinates, ST_SetSRID(ST_MakePoint($2::float8, $3::float8), 4326)::geography) / 1000
         END AS distance_km
  FROM users u
  JOIN user_profiles up ON up.user_id = u.id
  LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
  LEFT JOIN user_locations ul ON ul.user_id = u.id
  WHERE u.id <> $1 AND NOT (u.id = ANY($4::uuid[]))`;

function toPerson(r: any, extra: Partial<Candidate>): Candidate {
  return {
    type: 'person', id: r.id, ownerId: r.id, createdAt: new Date(r.created_at).toISOString(),
    interestIds: r.interest_ids ?? [], craftId: r.craft_id, craftName: r.craft_name, department: r.department,
    city: r.home_city, state: r.home_state, distanceKm: r.distance_km == null ? null : Number(r.distance_km),
    engagement: Number(r.engagement), skillOverlap: 0, hasProfileContent: !!r.has_profile_content, tier: r.account_tier,
    ...extra,
  };
}

/** People who fit what the viewer hires for (talent) and, for crew, the people hiring in the viewer's craft (recruiters). */
async function personCandidates(v: LoadedViewer, callRows: Candidate[]): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const intent = v.viewer.intent;
  const common = (extra: any[]) => [v.viewer.id, v.lng, v.lat, v.hidden.person, ...extra];

  if (intent === 'recruiter' || intent === 'both') {
    const mine = await query(
      `SELECT target_craft_id AS craft_id, title, required_skills FROM crew_calls WHERE poster_id = $1 AND target_craft_id IS NOT NULL
       ORDER BY created_at DESC LIMIT 5`,
      [v.viewer.id]
    );
    const jobs = await query(
      `SELECT target_craft_id AS craft_id, title FROM job_postings WHERE poster_id = $1 AND target_craft_id IS NOT NULL
       ORDER BY created_at DESC LIMIT 5`,
      [v.viewer.id]
    );
    const targets = new Map<number, string>();
    for (const r of [...mine.rows, ...jobs.rows]) if (!targets.has(r.craft_id)) targets.set(r.craft_id, r.title);
    const targetIds = [...targets.keys()];
    const topInterests = [...v.viewer.interests].sort((a, b) => b.weight - a.weight).slice(0, 12).map((i) => i.id);
    const wanted: string[][] = mine.rows.map((r: any) => (r.required_skills ?? []).map((s: string) => s.toLowerCase()));
    const rows = await query(
      `${PERSON_SELECT}
         AND (up.primary_craft_id = ANY($5::int[])
              OR EXISTS (SELECT 1 FROM user_interests ui WHERE ui.user_id = u.id AND ui.interest_id = ANY($6::int[])))
       ORDER BY (up.primary_craft_id = ANY($5::int[])) DESC, u.total_raves DESC, u.id
       LIMIT 100`,
      common([targetIds.length ? targetIds : [0], topInterests.length ? topInterests : [0]])
    );
    for (const r of rows.rows) {
      const have = new Set<string>(r.skills ?? []);
      const overlap = wanted.reduce((best, req) => (req.length ? Math.max(best, req.filter((s) => have.has(s)).length / req.length) : best), 0);
      const onTarget = targets.has(r.craft_id);
      out.push(toPerson(r, { role: 'talent', craftMatch: onTarget ? 1.0 : 0.3, skillOverlap: overlap, label: onTarget ? targets.get(r.craft_id) : null }));
    }
  }

  if (intent === 'crew' || intent === 'both') {
    const crafts = [v.viewer.primaryCraftId, v.viewer.secondaryCraftId].filter((x): x is number => typeof x === 'number');
    const posterIds = new Set<string>(callRows.map((c) => c.ownerId));
    const jobPosters = await query(
      `SELECT DISTINCT poster_id AS id FROM job_postings
       WHERE target_craft_id = ANY($1::int[]) AND status = 'OPEN' AND created_at > NOW() - INTERVAL '30 days' AND poster_id <> $2
       LIMIT 50`,
      [crafts.length ? crafts : [0], v.viewer.id]
    );
    for (const r of jobPosters.rows) posterIds.add(r.id);
    if (posterIds.size > 0) {
      const rows = await query(`${PERSON_SELECT} AND u.id = ANY($5::uuid[]) LIMIT 100`, common([[...posterIds]]));
      const bestOverlap = new Map<string, number>();
      for (const c of callRows) bestOverlap.set(c.ownerId, Math.max(bestOverlap.get(c.ownerId) ?? 0, c.skillOverlap));
      for (const r of rows.rows) out.push(toPerson(r, { role: 'recruiter', craftMatch: 1.0, skillOverlap: bestOverlap.get(r.id) ?? 0 }));
    }
  }

  // A person can be both a talent match and a recruiter. Keep the first (talent) entry.
  const seen = new Set<string>();
  return out.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
}

export async function generateCandidates(v: LoadedViewer): Promise<Candidate[]> {
  const intent = v.viewer.intent;
  const [posts, calls] = await Promise.all([
    postCandidates(v),
    intent === 'recruiter' ? Promise.resolve([] as Candidate[]) : callCandidates(v),
  ]);
  const people = await personCandidates(v, calls);
  return [...posts, ...calls, ...people];
}
