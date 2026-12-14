import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import demoRoutes from '../src/demo/routes';
import { errorHandler } from '../src/middleware';
import { API, app as realApp, closeAll, createUser, day, eventually, query, resetAll, setAvailable, tokenFor } from './helpers';

/**
 * Runs one scripted session against the real API (Postgres, Redis) and against the
 * demo router, then compares the shape of every response: same keys, same value
 * types, same status. Values differ (ids, names, dates) and are not compared.
 * A null on either side is treated as "any type", since real rows hold nulls the
 * demo data may fill in, and the other way round.
 */

type Shape = string | Shape[] | { [key: string]: Shape };

function shapeOf(value: unknown): Shape {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return value.length === 0 ? ['empty'] : [shapeOf(value[0])];
  if (typeof value === 'object') {
    const out: { [key: string]: Shape } = {};
    for (const key of Object.keys(value as object).sort()) out[key] = shapeOf((value as any)[key]);
    return out;
  }
  return typeof value;
}

function diff(real: Shape, demo: Shape, path: string, out: string[]): void {
  if (real === 'null' || demo === 'null') return;
  if (Array.isArray(real) || Array.isArray(demo)) {
    if (!Array.isArray(real) || !Array.isArray(demo)) {
      out.push(`${path}: real is ${JSON.stringify(real)}, demo is ${JSON.stringify(demo)}`);
      return;
    }
    if (real[0] === 'empty' || demo[0] === 'empty') return;
    diff(real[0], demo[0], `${path}[]`, out);
    return;
  }
  if (typeof real === 'object' && typeof demo === 'object') {
    for (const key of new Set([...Object.keys(real), ...Object.keys(demo)])) {
      if (!(key in real)) out.push(`${path}.${key}: only in demo`);
      else if (!(key in demo)) out.push(`${path}.${key}: only in real`);
      else diff(real[key], demo[key], `${path}.${key}`, out);
    }
    return;
  }
  if (real !== demo) out.push(`${path}: real is ${JSON.stringify(real)}, demo is ${JSON.stringify(demo)}`);
}

interface Recorded { status: number; shape: Shape }
type Send = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, token?: string, body?: object, file?: Buffer) => Promise<{ status: number; body: any }>;

interface World {
  send: Send;
  directorLogin: { email: string; password: string };
  dopLogin: { email: string; password: string };
  zeroRavesToken: () => Promise<string>;
  craftId: number;
  missingId: string;
  afterApply?: () => Promise<void>;
  /** Make sure the feed has a sample ad to show (the demo always has one). */
  seedAd?: () => Promise<void>;
  notificationsReady: (token: string) => Promise<void>;
}

async function runSession(world: World): Promise<Record<string, Recorded>> {
  const rec: Record<string, Recorded> = {};
  const { send } = world;
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const keep = async (name: string, p: Promise<{ status: number; body: any }>) => {
    const r = await p;
    rec[name] = { status: r.status, shape: shapeOf(r.body) };
    return r.body;
  };

  const loginD = await keep('login', send('post', '/auth/login', undefined, world.directorLogin));
  const dopLogin = await send('post', '/auth/login', undefined, world.dopLogin);
  const dir: string = loginD.data.access_token;
  const dop: string = dopLogin.body.data.access_token;

  await keep('me', send('get', '/auth/me', dir));
  await keep('settings_get', send('get', '/settings', dir));
  await keep('settings_update', send('put', '/settings', dir, { theme: 'dark', intent: 'recruiter', tracking_consent: true }));
  await keep('err_settings_validation', send('put', '/settings', dir, { theme: 'neon' }));
  await keep('interests_list', send('get', '/interests'));
  await keep('interests_put', send('put', '/interests/me', dir, { interest_ids: [1, 25, 37] }));
  await keep('interests_mine', send('get', '/interests/me', dir));
  await keep('err_interests_validation', send('put', '/interests/me', dir, { interest_ids: [1] }));
  await keep('interests_skip', send('post', '/interests/skip', dop));
  await keep('verification_status_none', send('get', '/verification/status', dir));
  await keep('err_verification_consent', send('post', '/verification/start', dir, {}));
  await keep('err_verification_pending', send('post', '/verification/stub/complete', dir, {}));
  await keep('verification_start', send('post', '/verification/start', dir, { consent: true }));
  await keep('verification_complete', send('post', '/verification/stub/complete', dir, {}));
  await keep('err_verification_again', send('post', '/verification/start', dir, { consent: true }));
  await keep('me_verified', send('get', '/auth/me', dir));
  const dopId = (dopLogin.body.data.user as { id: string }).id;
  await keep('err_follow_unverified', send('post', `/follows/${loginD.data.user.id}`, dop));
  await keep('err_follow_self', send('post', `/follows/${loginD.data.user.id}`, dir));
  await keep('follow', send('post', `/follows/${dopId}`, dir));
  await keep('follow_state', send('get', `/follows/${dopId}`, dir));
  await keep('profile_after_follow', send('get', `/profiles/${dopId}`));
  await keep('unfollow', send('delete', `/follows/${dopId}`, dir));
  // Posts, comments, reports and the feed
  const tagIds = [1, 25, 37];
  await keep('err_post_validation', send('post', '/posts', dop, { body: '', interest_ids: [] }));
  const post = await keep('post_create', send('post', '/posts', dop, { body: 'Wrapped a night shoot on the Alexa Mini.', interest_ids: tagIds, link_url: 'https://vimeo.com/987' }));
  const postId: string = post.data.id;
  await keep('post_get', send('get', `/posts/${postId}`, dir));
  await keep('post_react', send('post', `/posts/${postId}/react`, dir));
  await keep('post_unreact', send('delete', `/posts/${postId}/react`, dir));
  await keep('post_report', send('post', `/posts/${postId}/report`, dir, { reason: 'Looks like spam' }));
  const verifiedComment = await keep('post_comment_create', send('post', `/posts/${postId}/comments`, dir, { body: 'Love the grade.' }));
  await keep('err_post_comment_unverified', send('post', `/posts/${postId}/comments`, dop, { body: 'Nice' }));
  await keep('post_comments_list', send('get', `/posts/${postId}/comments`, dop));
  await keep('post_comment_report', send('post', `/posts/${postId}/comments/${verifiedComment.data.id}/report`, dop, { reason: 'Rude' }));
  await keep('post_comment_delete', send('delete', `/posts/${postId}/comments/${verifiedComment.data.id}`, dop));
  await keep('feed_for_you', send('get', '/feed?limit=5', dir));
  await keep('feed_following', send('get', '/feed?filter=following', dir));
  await keep('err_feed_validation', send('get', '/feed?limit=0', dir));
  // Activity events, activity settings and a feed with a Sponsored card
  await keep('events_ingest', send('post', '/events', dir, { events: [
    { id: randomUUID(), type: 'react', target_type: 'post', target_id: postId },
    { id: randomUUID(), type: 'impression', target_type: 'post', target_id: postId },
  ] }));
  await keep('err_events_validation', send('post', '/events', dir, { events: [] }));
  await keep('settings_activity_reset', send('post', '/settings/activity/reset', dir));
  await keep('settings_activity_delete', send('delete', '/settings/activity', dir));
  for (let i = 0; i < 7; i++) await send('post', '/posts', dop, { body: `Parity post ${i}`, interest_ids: tagIds });
  await world.seedAd?.();
  const adFeed = await keep('feed_with_ad', send('get', '/feed?limit=50', dir));
  rec['feed_has_ad'] = { status: 200, shape: (adFeed.data.items as { type: string }[]).some((i) => i.type === 'ad') ? 'yes' : 'no' };
  await keep('post_delete', send('delete', `/posts/${postId}`, dop));
  await keep('profile_update', send('put', '/profiles/me', dir, { bio: 'Directs shorts out of Mumbai.', primary_craft_id: world.craftId }));
  await keep('links_put', send('put', '/profiles/me/links', dir, { links: [{ label: 'IMDb', url: 'https://www.imdb.com/name/nm0000001/' }, { label: 'Reel', url: 'https://vimeo.com/123' }] }));
  await keep('links_get', send('get', '/profiles/me/links', dir));
  await keep('err_links_validation', send('put', '/profiles/me/links', dir, { links: [{ label: 'x', url: 'http://example.com' }] }));
  // Profile media: stills, the video start and the error paths (the file itself is not uploaded in this test)
  const myId: string = loginD.data.user.id;
  await keep('media_still_put', send('post', '/profile-media/stills/1', dir, undefined, PNG));
  await keep('err_media_slot', send('post', '/profile-media/stills/5', dir, undefined, PNG));
  await keep('err_media_slot_video', send('post', '/profile-media/stills/4', dir, undefined, PNG));
  await keep('media_list', send('get', '/profile-media', dir));
  await keep('media_video_init', send('post', '/profile-media/video/init', dir, { mime: 'video/mp4', bytes: 1000 }));
  await keep('err_media_video_size', send('post', '/profile-media/video/init', dir, { mime: 'video/mp4', bytes: 50 * 1024 * 1024 }));
  await keep('err_media_video_missing', send('post', '/profile-media/video/complete', dir, { key: `profile-media/${myId}/pending/${world.missingId}.mp4` }));
  await keep('media_delete', send('delete', '/profile-media/1', dir));
  await keep('err_media_delete_empty', send('delete', '/profile-media/1', dir));
  await keep('profile_get', send('get', `/profiles/${loginD.data.user.id}`));
  // Another person's profile as the showcase shows it: links, a still and verification fields
  await keep('links_put_other', send('put', '/profiles/me/links', dop, { links: [{ label: 'YouTube', url: 'https://www.youtube.com/@priyanair' }] }));
  await keep('media_still_put_other', send('post', '/profile-media/stills/2', dop, undefined, PNG));
  await keep('profile_get_other', send('get', `/profiles/${dopId}`));
  await keep('feed_boost_flag', send('get', '/feed?limit=10&preview_boost=1', dir));

  const job = await keep('job_create', send('post', '/jobs', dir, {
    title: 'Editor for a two-week short', description: 'Footage is shot and synced. Rough cut in a week.',
    target_craft_id: world.craftId, location: 'Remote', budget_range: 'Rs 50,000',
    project_type: 'Short', shift_hours: 8, overtime_policy: 'Paid by the hour', perks: ['food'],
  }));
  await keep('jobs_list', send('get', '/jobs'));
  await keep('job_detail', send('get', `/jobs/${job.data.id}`));

  const call = await keep('crewcall_create', send('post', '/crew-calls', dir, {
    title: 'Cinematographer for a two-day ad shoot', description: 'Studio in Andheri, 12-hour days.',
    target_craft_id: world.craftId, required_skills: ['Natural Light'], required_equipment: ['RED Komodo'],
    start_date: day(10), end_date: day(12), location_city: 'Mumbai', location_state: 'Maharashtra',
    radius_km: 40, day_rate: '9000 INR', urgency: 'normal',
    project_type: 'Commercial', shift_hours: 12, overtime_policy: '1.5x after 12 hours', perks: ['travel', 'food'],
    production_gear: ['Grip truck'], screening_questions: [{ text: 'Do you own the kit?' }, { text: 'Can you travel on 24h notice?' }],
  }));
  const callId: string = call.data.id;
  await keep('crewcall_list', send('get', '/crew-calls'));
  await keep('crewcall_detail', send('get', `/crew-calls/${callId}`));
  await keep('crewcall_update', send('put', `/crew-calls/${callId}`, dir, { day_rate: '9500 INR', shift_hours: 8, perks: ['stay'] }));
  await keep('err_crewcall_questions_max', send('put', `/crew-calls/${callId}`, dir, { screening_questions: [1, 2, 3, 4].map((n) => ({ text: `Question ${n}` })) }));

  // Profile tags for the applicant (also feed the matching preview)
  await keep('skill_add', send('post', '/crew-calls/profile/skills', dop, { skill_name: 'Gimbal Operation', category: 'technical' }));
  await keep('skills_list', send('get', '/crew-calls/profile/skills', dop));
  await keep('gear_add', send('post', '/crew-calls/profile/equipment', dop, { equipment_name: 'Cooke S4/i Primes', brand: 'Cooke', category: 'lens' }));
  await keep('gear_list', send('get', '/crew-calls/profile/equipment', dop));
  await keep('availability_add', send('post', '/crew-calls/profile/availability', dop, {
    available_from: day(1), available_to: day(60), day_rate: '9000 INR',
  }));
  await keep('availability_list', send('get', '/crew-calls/profile/availability', dop));

  await keep('brief_init', send('post', `/crew-calls/${callId}/brief/init`, dir, { name: 'lookbook.pdf', mime: 'application/pdf', bytes: 1000 }));
  await keep('err_brief_type', send('post', `/crew-calls/${callId}/brief/init`, dir, { name: 'clip.mp4', mime: 'video/mp4', bytes: 1000 }));
  await keep('err_brief_forbidden', send('post', `/crew-calls/${callId}/brief/init`, dop, { name: 'lookbook.pdf', mime: 'application/pdf', bytes: 1000 }));
  await keep('err_brief_missing', send('post', `/crew-calls/${callId}/brief/complete`, dir, { key: `briefs/${callId}/${world.missingId}.pdf`, name: 'lookbook.pdf', mime: 'application/pdf' }));
  await keep('err_brief_url_none', send('get', `/crew-calls/${callId}/brief/url`, dop));
  // Crew packages: the director publishes a tier, the DOP invites them
  const pkg = await keep('package_create', send('post', '/packages', dir, { title: 'Director + monitor', tier_type: 'crew_only', day_rate: 25000, shift_hours: 12, gear_included: ['Monitor'] }));
  await keep('err_package_duplicate', send('post', '/packages', dir, { title: 'Again', tier_type: 'crew_only', day_rate: 26000 }));
  await keep('err_package_validation', send('post', '/packages', dir, { title: 'Bad', tier_type: 'platinum', day_rate: 1 }));
  await keep('package_update', send('patch', `/packages/${pkg.data.id}`, dir, { day_rate: 27000 }));
  await keep('err_package_forbidden', send('patch', `/packages/${pkg.data.id}`, dop, { day_rate: 1 }));
  await keep('packages_mine', send('get', '/packages/mine', dir));
  await keep('package_invite', send('post', `/packages/${pkg.data.id}/invite`, dop, { message: 'Two days in Mumbai' }));
  await keep('err_package_invite_repeat', send('post', `/packages/${pkg.data.id}/invite`, dop, { message: 'Again' }));
  await keep('err_package_invite_self', send('post', `/packages/${pkg.data.id}/invite`, dir, {}));
  await keep('package_delete', send('delete', `/packages/${pkg.data.id}`, dir));
  await keep('matches', send('get', `/crew-calls/${callId}/matches`, dir));

  await keep('err_apply_answers_required', send('post', `/crew-calls/${callId}/apply`, dop, { note: 'No answers' }));
  const applied = await keep('apply', send('post', `/crew-calls/${callId}/apply`, dop, {
    day_rate: '9000 INR', note: 'I own the kit.',
    answers: [{ question_id: 'q1', answer: 'Yes, full kit.' }, { question_id: 'q2', answer: 'Yes.' }],
  }));
  await keep('my_applications', send('get', '/crew-calls/my/applications', dop));
  const apps = await keep('applications', send('get', `/crew-calls/${callId}/applications`, dir));
  await keep('respond', send('patch', `/crew-calls/applications/${applied.data.id}`, dir, { accept: true }));
  expect(apps.data.length).toBe(1);

  const team = await keep('team_from_call', send('post', '/teams/from-crew-call', dir, { crew_call_id: callId, team_name: 'Ad shoot crew' }));
  await keep('teams_list', send('get', '/teams', dop));
  await keep('team_detail', send('get', `/teams/${team.data.id}`, dop));
  await keep('team_message_post', send('post', `/teams/${team.data.id}/messages`, dop, { message_text: 'Call time is 7am.' }));
  await keep('team_messages', send('get', `/teams/${team.data.id}/messages`, dop));

  // Make: channels, tasks, schedule, call sheets, calls, .ics
  const tid: string = team.data.id;
  const dirId: string = loginD.data.user.id;
  const chans = await keep('make_channels', send('get', `/make/teams/${tid}/channels`, dop));
  const announcements = chans.data.find((c: any) => c.kind === 'announcements').id;
  await keep('make_channel_create', send('post', `/make/teams/${tid}/channels`, dir, { name: 'Wardrobe' }));
  await keep('err_make_channel_member', send('post', `/make/teams/${tid}/channels`, dop, { name: 'Props' }));
  await keep('make_message_post', send('post', `/make/teams/${tid}/messages`, dop, { message_text: 'Lens list is up.', channel_id: chans.data[0].id }));
  await keep('make_messages', send('get', `/make/teams/${tid}/messages?channel_id=${chans.data[0].id}`, dop));
  await keep('err_make_announcements', send('post', `/make/teams/${tid}/messages`, dop, { message_text: 'hi', channel_id: announcements }));
  await keep('make_channel_read', send('post', `/make/teams/${tid}/channels/${chans.data[0].id}/read`, dop));
  // Workspaces: department channels, set cards, acknowledgments, slash commands
  const sheetChan = chans.data.find((c: any) => c.slug === 'call-sheets-and-locations').id;
  const gearChan = chans.data.find((c: any) => c.slug === 'camera-and-lighting').id;
  const slash = (token: string, text: string, channel: string) => send('post', `/make/teams/${tid}/messages`, token, { message_text: text, channel_id: channel });
  const card = await keep('ws_callsheet', slash(dir, '/callsheet 06:30 Film City Gate 2 @19.1663,72.8526', sheetChan));
  await keep('err_ws_callsheet_member', slash(dop, '/callsheet 06:30 Gate', sheetChan));
  await keep('err_ws_callsheet_format', slash(dir, '/callsheet soon', sheetChan));
  await keep('ws_ack', send('post', `/teams/${tid}/messages/${card.data.id}/ack`, dop));
  await keep('ws_ack_again', send('post', `/teams/${tid}/messages/${card.data.id}/ack`, dop));
  await keep('err_ws_ack_not_member', send('post', `/teams/${tid}/messages/${card.data.id}/ack`, await world.zeroRavesToken()));
  await keep('ws_sheet_messages', send('get', `/make/teams/${tid}/messages?channel_id=${sheetChan}`, dop));
  await keep('ws_gear', slash(dop, '/gear 2 C-stands and a 4x4 floppy', gearChan));
  await keep('err_ws_gear_empty', slash(dop, '/gear', gearChan));
  await keep('err_ws_wrap_member', slash(dop, '/wrap', sheetChan));
  await keep('ws_wrap', slash(dir, '/wrap', sheetChan));
  const task = await keep('make_task_create', send('post', `/make/teams/${tid}/tasks`, dop, { title: 'Book the lens kit', assignee_id: dirId, priority: 'high', due_date: day(3) }));
  await keep('make_tasks', send('get', `/make/teams/${tid}/tasks?status=todo`, dop));
  await keep('make_task_update', send('patch', `/make/teams/${tid}/tasks/${task.data.id}`, dir, { status: 'doing' }));
  await keep('err_make_task_validation', send('post', `/make/teams/${tid}/tasks`, dop, { title: '' }));
  await keep('make_task_delete', send('delete', `/make/teams/${tid}/tasks/${task.data.id}`, dop));
  await keep('err_make_day_member', send('post', `/make/teams/${tid}/shoot-days`, dop, { shoot_date: day(5), title: 'Day 1' }));
  const shootDay = await keep('make_day_create', send('post', `/make/teams/${tid}/shoot-days`, dir, { shoot_date: day(5), title: 'Day 1: Rooftop', call_time: '06:30', location_name: 'Dadar' }));
  await keep('make_day_update', send('patch', `/make/teams/${tid}/shoot-days/${shootDay.data.id}`, dir, { call_time: '07:00' }));
  await keep('make_days', send('get', `/make/teams/${tid}/shoot-days`, dop));
  const sheet = await keep('make_sheet_save', send('put', `/make/teams/${tid}/shoot-days/${shootDay.data.id}/call-sheet`, dir, {
    general_call_time: '06:30', hospital_name: 'Lilavati', scenes: [{ scene_no: '1', set: 'Roof' }], entries: [{ user_id: dopId, display_name: 'Priya Nair', role: 'DoP', call_time: '06:00' }],
  }));
  await keep('make_sheet_draft_for_member', send('get', `/make/teams/${tid}/shoot-days/${shootDay.data.id}/call-sheet`, dop));
  await keep('err_make_sheet_publish_member', send('post', `/make/teams/${tid}/call-sheets/${sheet.data.id}/publish`, dop));
  await keep('make_sheet_publish', send('post', `/make/teams/${tid}/call-sheets/${sheet.data.id}/publish`, dir));
  await keep('make_sheet_republish', send('post', `/make/teams/${tid}/call-sheets/${sheet.data.id}/publish`, dir));
  await keep('make_sheets', send('get', `/make/teams/${tid}/call-sheets`, dop));
  await keep('make_sheet_get', send('get', `/make/teams/${tid}/call-sheets/${sheet.data.id}`, dop));
  const startsAt = new Date(Date.now() + 86_400_000).toISOString();
  const callRes = await keep('make_call_create', send('post', `/make/teams/${tid}/calls`, dop, { title: 'Recce call', starts_at: startsAt, duration_min: 45, join_url: 'https://meet.google.com/abc-defg-hij' }));
  await keep('err_make_call_http', send('post', `/make/teams/${tid}/calls`, dop, { title: 'Bad', starts_at: startsAt, duration_min: 45, join_url: 'http://zoom.us/j/1' }));
  await keep('make_calls', send('get', `/make/teams/${tid}/calls?upcoming=true`, dir));
  await keep('make_call_update', send('patch', `/make/teams/${tid}/calls/${callRes.data.id}`, dop, { duration_min: 60 }));
  await keep('make_call_ics', send('get', `/make/teams/${tid}/calls/${callRes.data.id}/ics`, dir));
  await keep('make_call_ics_link', send('post', `/make/teams/${tid}/calls/${callRes.data.id}/ics-link`, dir));
  await keep('make_call_cancel', send('delete', `/make/teams/${tid}/calls/${callRes.data.id}`, dir));
  await keep('make_files', send('get', `/make/teams/${tid}/files`, dop));
  await keep('make_calendar_status', send('get', '/calendar/status', dop));
  await keep('err_make_calendar_connect', send('post', '/calendar/google/connect', dop, {}));
  await keep('err_make_not_member', send('get', `/make/teams/${tid}/tasks`, await world.zeroRavesToken()));
  // Verified Shoot Raves: dop and the director share a team whose day was wrapped above.
  await keep('rave_give_verified', send('post', `/raves/${dirId}`, dop, {}));
  await keep('rave_list_verified', send('get', `/raves/user/${dirId}`, dop));
  // Available Today and emergency dispatch
  await keep('available_today_on', send('put', '/crew-calls/profile/availability/today', dop, { available: true }));
  await keep('available_today_get', send('get', '/crew-calls/profile/availability/today', dop));
  await keep('err_available_today_validation', send('put', '/crew-calls/profile/availability/today', dop, { available: 'yes' }));
  const urgentCall = await keep('crewcall_urgent_create', send('post', '/crew-calls', dir, {
    title: 'DoP needed tomorrow', target_craft_id: world.craftId, start_date: day(0), end_date: day(1),
    latitude: 19.076, longitude: 72.8777, urgency: 'urgent',
  }));
  await keep('dispatch', send('post', `/crew-calls/${urgentCall.data.id}/dispatch`, dir, {}));
  await keep('err_dispatch_forbidden', send('post', `/crew-calls/${urgentCall.data.id}/dispatch`, dop, {}));
  await keep('err_dispatch_not_urgent', send('post', `/crew-calls/${callId}/dispatch`, dir, {}));
  await keep('available_today_off', send('put', '/crew-calls/profile/availability/today', dop, { available: false }));
  await world.notificationsReady(dop);
  await keep('notifications', send('get', '/notifications', dop));
  await keep('unread_count', send('get', '/notifications/unread-count', dop));

  await keep('err_not_found', send('get', `/crew-calls/${world.missingId}`));
  await keep('err_validation', send('post', '/crew-calls', dir, {}));
  await keep('err_unauthorized', send('get', '/teams'));
  await keep('err_forbidden_matches', send('get', `/crew-calls/${callId}/matches`, dop));
  const zero = await world.zeroRavesToken();
  await keep('err_shield', send('post', '/jobs', zero, {
    title: 'Gaffer needed for a short', description: 'Three shoot days in Mumbai, night interiors.', target_craft_id: world.craftId,
  }));
  return rec;
}

describe('demo mode matches the real API', () => {
  let real: Record<string, Recorded>;
  let demo: Record<string, Recorded>;

  beforeAll(async () => {
    await resetAll();
    const [cin] = (await query(`SELECT id FROM crafts_taxonomy WHERE craft_name = 'Cinematographer'`)).rows;
    const craftId: number = cin.id;

    // Real side: two users with known passwords. The director has 8 Raves (passes the Shield Check).
    const hash = bcrypt.hashSync('demo123456', 4);
    const director = await createUser({ name: 'Arun Sharma', raves: 8 });
    const dop = await createUser({ name: 'Priya Nair', tier: 1, raves: 15, craftId });
    await query(`UPDATE users SET password_hash = $1, email = 'director@parity.test' WHERE id = $2`, [hash, director.id]);
    await query(`UPDATE users SET password_hash = $1, email = 'dop@parity.test' WHERE id = $2`, [hash, dop.id]);
    await setAvailable(dop.id, day(1), day(60));

    const realWorld: World = {
      send: async (method, path, token, body, file) => {
        let r = (request(realApp) as any)[method](API + path);
        if (token) r = r.set('Authorization', `Bearer ${token}`);
        if (file) return r.attach('file', file, 'p.png');
        return body ? r.send(body) : r;
      },
      seedAd: async () => {
        await query(`INSERT INTO ad_campaigns (advertiser_name, headline, body, cta_label, cta_url) VALUES ('Sample Co', 'Headline', 'Body', 'Open', 'https://example.com/x')`);
      },
      directorLogin: { email: 'director@parity.test', password: 'demo123456' },
      dopLogin: { email: 'dop@parity.test', password: 'demo123456' },
      zeroRavesToken: async () => (await createUser({ name: 'Newcomer' })).token,
      craftId,
      missingId: randomUUID(),
      notificationsReady: async (token) => {
        // Notifications are written after the response; wait for both
        await eventually(async () => {
          const r = await request(realApp).get(`${API}/notifications`).set('Authorization', `Bearer ${token}`);
          const types = (r.body.data?.data || []).map((n: any) => n.type);
          return types.includes('CREW_CALL_ACCEPTED') && types.includes('TEAM_FORMED');
        });
      },
    };

    // Demo side: the router on its own app, with the real error handler
    const demoApp = express();
    demoApp.use(express.json());
    demoApp.use(API, demoRoutes);
    demoApp.use(errorHandler);
    const demoWorld: World = {
      send: async (method, path, token, body, file) => {
        let r = (request(demoApp) as any)[method](API + path);
        if (token) r = r.set('Authorization', `Bearer ${token}`);
        if (file) return r.attach('file', file, 'p.png');
        return body ? r.send(body) : r;
      },
      directorLogin: { email: 'director@demo.com', password: 'demo123456' },
      dopLogin: { email: 'dop@demo.com', password: 'demo123456' },
      zeroRavesToken: async () => {
        const r = await request(demoApp).post(`${API}/auth/register`).send({
          email: `new-${randomUUID().slice(0, 6)}@demo.com`, password: 'demo123456', full_name: 'Newcomer',
        });
        return r.body.data.access_token;
      },
      craftId: 3,
      missingId: randomUUID(),
      notificationsReady: async () => {},
    };

    real = await runSession(realWorld);
    demo = await runSession(demoWorld);
    void tokenFor;
  });

  afterAll(closeAll);

  it('records the same set of steps on both sides', () => {
    expect(Object.keys(demo).sort()).toEqual(Object.keys(real).sort());
  });

  it('returns the same status for every step', () => {
    const mismatches = Object.keys(real)
      .filter((k) => real[k].status !== demo[k]?.status)
      .map((k) => `${k}: real ${real[k].status}, demo ${demo[k]?.status}`);
    expect(mismatches).toEqual([]);
  });

  it('returns the same keys and value types for every step', () => {
    const problems: string[] = [];
    for (const step of Object.keys(real)) diff(real[step].shape, demo[step]?.shape ?? 'missing', step, problems);
    expect(problems).toEqual([]);
  });
});
