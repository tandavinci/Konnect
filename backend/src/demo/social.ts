/**
 * Demo mode: posts, comments, reports, the ranked feed and hiding. In memory, stateful until restart.
 * Response shapes match the real API; backend/test/demo-parity.test.ts compares them.
 * Ranking here is deliberately simple (interest overlap, then reactions and age): it is a demo, not the ranker.
 */
import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { validate } from '../middleware/validate';
import { parsePagination, paginatedResponse } from '../utils/pagination';
import { parseSafeHttpsUrl } from '../utils/url';
import { createPostSchema, createPostCommentSchema, reportSchema } from '../validators/posts.validators';
import { feedQuerySchema } from '../validators/feed.validators';
import { eventsBodySchema, FUNCTIONAL_EVENTS } from '../validators/events.validators';
import { demoInterests, demoUserInterests, demoUsers } from './data';

export interface SocialContext {
  requireUser: (req: Request, res: Response) => any;
  isVerified: (userId: string) => boolean;
  isFollowing: (viewerId: string, userId: string) => boolean;
  notify: (userId: string, type: string, title: string, body: string, data: Record<string, unknown>) => void;
  calls: () => any[];
  applicationCount: (callId: string) => number;
  craftName: (craftId: number) => string | null;
  /** Live tracking consent from the demo settings. */
  consent: (userId: string) => boolean;
}

// Sample house ads, same fields as AdCard in feed/ads.ts. Names are invented.
const mkAd = (n: number, advertiser_name: string, headline: string, body: string, cta_label: string, slug: string) => ({
  id: `00000000-0000-4000-8000-0000000000a${n}`, advertiser_name, headline, body, media_url: null as string | null,
  cta_label, cta_url: `https://example.com/${slug}`, label: 'Sponsored' as const,
});
const demoAds = [
  mkAd(1, 'Sample Lens Rentals', 'Cine primes, weekly rates', 'Full-frame primes and a camera package for short shoots. Sample ad.', 'See the kit list', 'sample-lens-rentals'),
  mkAd(2, 'Sample Sound Stage Bengaluru', 'Stage hire by the half day', 'A 2,000 sq ft stage with green screen and a quiet room. Sample ad.', 'Check dates', 'sample-sound-stage'),
  mkAd(3, 'Sample Shoot Insurance', 'Cover for gear and cast', 'Short-term equipment and liability cover for indie shoots. Sample ad.', 'Get a quote', 'sample-shoot-insurance'),
];
// Ad slots in the For you tab: after 5 items, then 8 items between ads, three at most (same rules as the real feed).
const AD_SLOTS = [5, 14, 23];
// Demo-only preview of the disabled paid boost (real constant: feed/weights.ts PAID_BOOST_ENABLED = false).
export const DEMO_BOOST_MULTIPLIER = 1.10;
const demoEvents = new Map<string, number>(); // userId -> stored action count

interface DemoPost { id: string; author_id: string; kind: string; body: string; link_url: string | null; interest_ids: number[]; status: string; created_at: string }
interface DemoComment { id: string; post_id: string; author_id: string; body: string; status: string; created_at: string }

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const tag = (slug: string) => demoInterests.find((i) => i.slug === slug)!.id;

const posts: DemoPost[] = [
  { id: randomUUID(), author_id: demoUsers[1].id, kind: 'text', body: 'Night exterior with two SkyPanels and a bounce. Wrapped at 4am.', link_url: null, interest_ids: [tag('topic-lighting'), tag('genre-short-film')], status: 'active', created_at: hoursAgo(3) },
  { id: randomUUID(), author_id: demoUsers[0].id, kind: 'link', body: 'First cut of our Marathi drama is up. Notes welcome.', link_url: 'https://vimeo.com/123456', interest_ids: [tag('genre-drama'), tag('topic-festivals')], status: 'active', created_at: hoursAgo(9) },
  { id: randomUUID(), author_id: demoUsers[2].id, kind: 'text', body: 'Budget template for a three-day ad shoot, free to use.', link_url: null, interest_ids: [tag('topic-budgeting'), tag('genre-ad-film')], status: 'active', created_at: hoursAgo(30) },
  { id: randomUUID(), author_id: demoUsers[3 % demoUsers.length].id, kind: 'text', body: 'Grading a documentary in Resolve: three things that saved us a day.', link_url: null, interest_ids: [tag('topic-colour-and-grade'), tag('genre-documentary')], status: 'active', created_at: hoursAgo(52) },
  { id: randomUUID(), author_id: demoUsers[5].id, kind: 'text', body: 'Recorded the Bengaluru metro at 5am for a short. Room tone first, always.', link_url: null, interest_ids: [tag('topic-sound-design'), tag('genre-short-film')], status: 'active', created_at: hoursAgo(5) },
  { id: randomUUID(), author_id: demoUsers[7].id, kind: 'text', body: 'Two tungstens through a bedsheet beat a 2 lakh soft light on a tight set. Fight me.', link_url: null, interest_ids: [tag('topic-lighting'), tag('topic-gear'), tag('genre-music-video')], status: 'active', created_at: hoursAgo(11) },
  { id: randomUUID(), author_id: demoUsers[6].id, kind: 'link', body: 'HDR grade breakdown of a festival short, with the node tree.', link_url: 'https://vimeo.com/654321', interest_ids: [tag('topic-colour-and-grade'), tag('topic-festivals')], status: 'active', created_at: hoursAgo(14) },
  { id: randomUUID(), author_id: demoUsers[9].id, kind: 'text', body: 'Clean-up pass on a wire-heavy stunt: before and after on the reel this weekend.', link_url: null, interest_ids: [tag('genre-thriller'), tag('topic-behind-the-scenes')], status: 'active', created_at: hoursAgo(20) },
  { id: randomUUID(), author_id: demoUsers[8].id, kind: 'text', body: 'Built a 1970s Chennai tea shop in two days for under 40,000 rupees. Set photos soon.', link_url: null, interest_ids: [tag('topic-regional-cinema'), tag('genre-drama')], status: 'active', created_at: hoursAgo(26) },
  { id: randomUUID(), author_id: demoUsers[4].id, kind: 'text', body: 'Casting call workshop in Delhi next month. Bring a one-minute monologue in any language.', link_url: null, interest_ids: [tag('topic-casting'), tag('craft-actor')], status: 'active', created_at: hoursAgo(33) },
  { id: randomUUID(), author_id: demoUsers[2].id, kind: 'text', body: 'We are cutting our web series pitch deck to 10 slides. What do you actually read?', link_url: null, interest_ids: [tag('genre-web-series'), tag('topic-budgeting')], status: 'active', created_at: hoursAgo(40) },
  { id: randomUUID(), author_id: demoUsers[1].id, kind: 'text', body: 'Handheld on a 24 mm all day teaches you where your elbows are.', link_url: null, interest_ids: [tag('topic-showreels'), tag('craft-cinematographer')], status: 'active', created_at: hoursAgo(60) },
];
const comments: DemoComment[] = [
  { id: randomUUID(), post_id: posts[0].id, author_id: demoUsers[3].id, body: 'What was the key-to-fill ratio on the bounce?', status: 'active', created_at: hoursAgo(2) },
  { id: randomUUID(), post_id: posts[0].id, author_id: demoUsers[5].id, body: 'Quiet SkyPanels. Thank you. The mics loved it.', status: 'active', created_at: hoursAgo(1) },
  { id: randomUUID(), post_id: posts[1].id, author_id: demoUsers[2].id, body: 'Watched the first act. The kitchen scene works. Send the sound notes to Kavya.', status: 'active', created_at: hoursAgo(6) },
  { id: randomUUID(), post_id: posts[4].id, author_id: demoUsers[3].id, body: 'Same on our last doc. Room tone saved a whole reel.', status: 'active', created_at: hoursAgo(3) },
  { id: randomUUID(), post_id: posts[5].id, author_id: demoUsers[2].id, body: 'We hired a gaffer from a post like this last year. Worth doing.', status: 'active', created_at: hoursAgo(8) },
];
const reactions = new Map<string, Set<string>>([
  [posts[0].id, new Set([demoUsers[3].id, demoUsers[5].id, demoUsers[2].id])],
  [posts[1].id, new Set([demoUsers[2].id, demoUsers[1].id])],
  [posts[4].id, new Set([demoUsers[3].id, demoUsers[1].id, demoUsers[7].id, demoUsers[2].id])],
  [posts[5].id, new Set([demoUsers[2].id, demoUsers[5].id])],
  [posts[7].id, new Set([demoUsers[3].id])],
]);
const hidden = new Map<string, Set<string>>(); // userId -> "type:id"
const reports: { id: string; target_type: string; target_id: string; reporter_id: string; reason: string }[] = [];

export function mountSocialRoutes(router: Router, ctx: SocialContext) {
  const author = (id: string) => demoUsers.find((u) => u.id === id);
  const verifiedFlag = (id: string) => ctx.isVerified(id);
  const commentCount = (postId: string) => comments.filter((c) => c.post_id === postId && c.status === 'active').length;

  function postView(p: DemoPost, viewerId: string) {
    const a = author(p.author_id);
    return {
      id: p.id, author_id: p.author_id, author_name: a?.full_name ?? 'Unknown', author_craft: a?.primary_craft ?? null,
      author_verified: verifiedFlag(p.author_id), kind: p.kind, body: p.body, link_url: p.link_url,
      media: [] as { id: string; position: number; url: string; mime: string }[],
      interests: demoInterests.filter((i) => p.interest_ids.includes(i.id)).map((i) => ({ id: i.id, label: i.label, kind: i.kind })),
      reaction_count: reactions.get(p.id)?.size ?? 0, comment_count: commentCount(p.id),
      reacted: !!reactions.get(p.id)?.has(viewerId), created_at: p.created_at,
    };
  }
  const activePost = (id: string) => posts.find((p) => p.id === id && p.status === 'active');
  const err = (res: Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });

  router.post('/posts', validate(createPostSchema), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const ids: number[] = Array.from(new Set<number>(req.body.interest_ids));
    if (ids.some((id) => !demoInterests.some((i) => i.id === id))) return err(res, 400, 'INVALID_INTEREST', 'One of those interest tags is not on the list.');
    const link = req.body.link_url ? parseSafeHttpsUrl(req.body.link_url) : null;
    const post: DemoPost = { id: randomUUID(), author_id: user.id, kind: link ? 'link' : 'text', body: req.body.body, link_url: link?.url ?? null, interest_ids: ids, status: 'active', created_at: new Date().toISOString() };
    posts.unshift(post);
    res.status(201).json({ data: postView(post, user.id) });
  });

  router.get('/posts/:id', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const p = activePost(req.params.id);
    if (!p) return err(res, 404, 'NOT_FOUND', 'That post was removed or never existed.');
    res.json({ data: postView(p, user.id) });
  });

  router.delete('/posts/:id', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const p = activePost(req.params.id);
    if (!p) return err(res, 404, 'NOT_FOUND', 'That post was removed or never existed.');
    if (p.author_id !== user.id) return err(res, 403, 'FORBIDDEN', 'Only the author can delete this post.');
    p.status = 'removed';
    res.json({ data: { removed: true } });
  });

  const reactionState = (postId: string, userId: string) => ({ reacted: !!reactions.get(postId)?.has(userId), reaction_count: reactions.get(postId)?.size ?? 0 });
  router.post('/posts/:id/react', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    if (!activePost(req.params.id)) return err(res, 404, 'NOT_FOUND', 'That post was removed or never existed.');
    const set = reactions.get(req.params.id) ?? new Set<string>();
    set.add(user.id);
    reactions.set(req.params.id, set);
    res.json({ data: reactionState(req.params.id, user.id) });
  });
  router.delete('/posts/:id/react', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    reactions.get(req.params.id)?.delete(user.id);
    res.json({ data: reactionState(req.params.id, user.id) });
  });

  router.post('/posts/:id/report', validate(reportSchema), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    if (!activePost(req.params.id)) return err(res, 404, 'NOT_FOUND', 'That item was removed or never existed.');
    reports.push({ id: randomUUID(), target_type: 'post', target_id: req.params.id, reporter_id: user.id, reason: req.body.reason });
    res.status(201).json({ data: { reported: true } });
  });

  const commentView = (c: DemoComment) => ({
    id: c.id, post_id: c.post_id, author_id: c.author_id, author_name: author(c.author_id)?.full_name ?? 'Unknown',
    author_verified: verifiedFlag(c.author_id), body: c.body, created_at: c.created_at,
  });
  router.get('/posts/:id/comments', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    if (!activePost(req.params.id)) return err(res, 404, 'NOT_FOUND', 'That post was removed or never existed.');
    const all = comments.filter((c) => c.post_id === req.params.id && c.status === 'active').map(commentView);
    const p = parsePagination(req.query as { page?: string; limit?: string });
    res.json({ data: paginatedResponse(all.slice(p.offset, p.offset + p.limit), all.length, p) });
  });
  router.post('/posts/:id/comments', validate(createPostCommentSchema), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    if (!ctx.isVerified(user.id)) return err(res, 403, 'IDENTITY_VERIFICATION_REQUIRED', 'Verify your identity to do this. It takes about two minutes.');
    const p = activePost(req.params.id);
    if (!p) return err(res, 404, 'NOT_FOUND', 'That post was removed or never existed.');
    const c: DemoComment = { id: randomUUID(), post_id: p.id, author_id: user.id, body: req.body.body, status: 'active', created_at: new Date().toISOString() };
    comments.push(c);
    if (p.author_id !== user.id) ctx.notify(p.author_id, 'POST_COMMENT_RECEIVED', 'New comment on your post', `${user.full_name} commented: ${c.body.slice(0, 80)}`, { post_id: p.id, comment_id: c.id });
    res.status(201).json({ data: commentView(c) });
  });
  router.delete('/posts/:id/comments/:commentId', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const c = comments.find((x) => x.id === req.params.commentId && x.post_id === req.params.id && x.status === 'active');
    const p = activePost(req.params.id);
    if (!c || !p) return err(res, 404, 'NOT_FOUND', 'That comment was removed or never existed.');
    if (c.author_id !== user.id && p.author_id !== user.id) return err(res, 403, 'FORBIDDEN', 'Only the commenter or the post author can remove this comment.');
    c.status = 'removed';
    res.json({ data: { removed: true } });
  });
  router.post('/posts/:id/comments/:commentId/report', validate(reportSchema), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const c = comments.find((x) => x.id === req.params.commentId && x.status === 'active');
    if (!c) return err(res, 404, 'NOT_FOUND', 'That item was removed or never existed.');
    reports.push({ id: randomUUID(), target_type: 'post_comment', target_id: c.id, reporter_id: user.id, reason: req.body.reason });
    res.status(201).json({ data: { reported: true } });
  });

  // ----- feed -----
  const personCard = (id: string) => {
    const u = author(id)!;
    return { id: u.id, full_name: u.full_name, headshot_url: u.headshot_url ?? null, craft_name: u.primary_craft ?? null, home_city: u.home_city ?? null, home_state: u.home_state ?? null, total_raves: u.total_raves, verified: verifiedFlag(u.id) };
  };
  const callCard = (c: any) => ({
    id: c.id, title: c.title, poster_id: c.poster_id, poster_name: author(c.poster_id)?.full_name ?? 'Unknown', target_craft: ctx.craftName(c.target_craft_id),
    start_date: c.start_date, end_date: c.end_date, location_city: c.location_city, location_state: c.location_state,
    day_rate: c.day_rate, urgency: c.urgency, application_count: ctx.applicationCount(c.id),
  });

  router.get('/feed', validate(feedQuerySchema, 'query'), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const q = req.query as unknown as { cursor?: string; limit: number; filter: string };
    const mine = new Set(demoUserInterests.get(user.id) ?? []);
    const hid = hidden.get(user.id) ?? new Set<string>();
    const label = (ids: number[]) => demoInterests.find((i) => mine.has(i.id) && ids.includes(i.id))?.label;

    let ps = posts.filter((p) => p.status === 'active' && p.author_id !== user.id && !hid.has(`post:${p.id}`));
    if (q.filter === 'following') ps = ps.filter((p) => ctx.isFollowing(user.id, p.author_id));
    // Demo only: ?preview_boost=1 ranks with the disabled paid multiplier so the effect can be seen. The real API never reads it.
    const preview = new URL(req.originalUrl, 'http://demo.local').searchParams.get('preview_boost') === '1';
    const boosted = (p: DemoPost) => preview && (author(p.author_id)?.account_tier ?? 0) > 0;
    const score = (p: DemoPost) => {
      const ageH = (Date.now() - new Date(p.created_at).getTime()) / 3_600_000;
      const base = p.interest_ids.filter((i) => mine.has(i)).length * 0.5 + Math.exp(-ageH / 36) * 0.3 + Math.min(reactions.get(p.id)?.size ?? 0, 5) * 0.04;
      return boosted(p) ? base * DEMO_BOOST_MULTIPLIER : base;
    };
    if (q.filter === 'rising') ps = ps.filter((p) => (reactions.get(p.id)?.size ?? 0) > 0).sort((a, b) => (reactions.get(b.id)!.size) - (reactions.get(a.id)!.size));
    else if (preview) ps = [...ps].sort((a, b) => score(b) - score(a));
    else ps = [...ps].sort((a, b) => b.interest_ids.filter((i) => mine.has(i)).length - a.interest_ids.filter((i) => mine.has(i)).length || b.created_at.localeCompare(a.created_at));

    const postItems = ps.map((p) => {
      const l = label(p.interest_ids);
      const following = ctx.isFollowing(user.id, p.author_id);
      const base = l ? { code: 'interest', text: `Matches your interest: ${l}` } : following ? { code: 'following', text: 'You follow them' } : { code: 'new', text: 'New today' };
      const reason = boosted(p) ? { ...base, text: `${base.text} (Preview: boosted)` } : base;
      return { type: 'post' as const, id: p.id, reason, data: postView(p, user.id) };
    });
    let items: any[] = postItems;
    if (q.filter === 'for_you' || q.filter === 'nearby') {
      const callItems = ctx.calls().filter((c) => c.status === 'OPEN' && c.poster_id !== user.id && !hid.has(`call:${c.id}`))
        .map((c) => ({ type: 'call' as const, id: c.id, reason: { code: 'hiring_in_craft', text: 'Hiring in your craft' }, data: callCard(c) }));
      const peopleItems = demoUsers.filter((u) => u.id !== user.id && !hid.has(`person:${u.id}`)).slice(0, 9)
        .map((u) => ({ type: 'person' as const, id: u.id, reason: { code: 'talent_match', text: 'Matches the crafts you hire for' }, data: personCard(u.id) }));
      items = [];
      const lanes = [postItems, callItems, peopleItems];
      for (let i = 0; lanes.some((l) => l.length > i); i++) {
        for (const lane of lanes) if (lane[i]) items.push(lane[i]);
      }
    }
    // One sample house ad after the first 5 items, For you tab only.
    if (q.filter === 'for_you') {
      demoAds.forEach((ad, k) => {
        if (items.length > AD_SLOTS[k]) items.splice(AD_SLOTS[k], 0, { type: 'ad' as const, id: ad.id, reason: { code: 'sponsored', text: 'Sponsored' }, data: ad });
      });
    }
    const offset = q.cursor ? Number(Buffer.from(q.cursor, 'base64url').toString()) || 0 : 0;
    const page = items.slice(offset, offset + q.limit);
    const next = offset + q.limit;
    const hasMore = next < items.length;
    res.json({ data: { items: page, cursor: hasMore ? Buffer.from(String(next)).toString('base64url') : null, filter: q.filter, caught_up: !hasMore } });
  });

  // Activity events: actions are kept; impressions, dwell and skips only with tracking consent.
  router.post('/events', validate(eventsBodySchema), (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const events = req.body.events as { id: string; type: string }[];
    const consent = ctx.consent(user.id);
    const kept = events.filter((e) => (FUNCTIONAL_EVENTS as readonly string[]).includes(e.type) || consent);
    demoEvents.set(user.id, (demoEvents.get(user.id) ?? 0) + kept.filter((e) => (FUNCTIONAL_EVENTS as readonly string[]).includes(e.type)).length);
    res.json({ data: { accepted: kept.length, dropped: events.length - kept.length } });
  });
  router.post('/settings/activity/reset', (req: Request, res: Response) => {
    if (!ctx.requireUser(req, res)) return;
    res.json({ data: { reset: true } });
  });
  router.delete('/settings/activity', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const n = demoEvents.get(user.id) ?? 0;
    demoEvents.delete(user.id);
    res.json({ data: { events_deleted: n } });
  });
  router.post('/feed/hide', (req: Request, res: Response) => {
    const user = ctx.requireUser(req, res);
    if (!user) return;
    const { type, id } = req.body ?? {};
    if (!['post', 'person', 'call'].includes(type) || typeof id !== 'string') return err(res, 400, 'VALIDATION_ERROR', 'Some fields need fixing. Check them and try again.');
    const set = hidden.get(user.id) ?? new Set<string>();
    set.add(`${type}:${id}`);
    hidden.set(user.id, set);
    res.json({ data: { hidden: true } });
  });
}
