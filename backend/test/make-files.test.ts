import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, authed, closeAll, createUser, eventually, query, resetAll, TestUser } from './helpers';
import { getStorage } from '../src/storage';
import { buildIcs, escapeText, foldLine, providerForUrl } from '../src/utils/ics';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

async function postToStorage(init: { upload: { url: string; fields: Record<string, string> } }, body: Buffer, type: string) {
  const form = new FormData();
  for (const [k, v] of Object.entries(init.upload.fields)) form.append(k, v);
  form.append('file', new Blob([new Uint8Array(body)], { type }), 'f');
  return fetch(init.upload.url, { method: 'POST', body: form });
}

describe('Make release 2: files, calls, ICS', () => {
  let owner: TestUser;
  let member: TestUser;
  let outsider: TestUser;
  let teamId: string;

  beforeAll(async () => {
    await resetAll();
    owner = await createUser({ name: 'Maya Owner', tier: 1 });
    member = await createUser({ name: 'Ravi Member' });
    outsider = await createUser({ name: 'Out Sider' });
    teamId = (await authed(owner.token).post('/teams').send({ name: 'Monsoon unit' })).body.data.id;
    await authed(owner.token).post(`/teams/${teamId}/members`).send({ user_id: member.id, role: 'DoP' });
  });
  afterAll(closeAll);

  const base = () => `/make/teams/${teamId}`;

  describe('files in the private bucket', () => {
    let fileId: string;
    let key: string;

    it('uploads through a presigned POST, completes, and lists the file', async () => {
      const init = await authed(member.token).post(`${base()}/files/init`).send({ name: 'lookbook.pdf', mime: 'application/pdf', bytes: PDF.length });
      expect(init.status).toBe(201);
      fileId = init.body.data.file_id;
      key = init.body.data.key;
      expect(key.startsWith(`make/${teamId}/`)).toBe(true);
      expect((await postToStorage(init.body.data, PDF, 'application/pdf')).status).toBeLessThan(300);
      const done = await authed(member.token).post(`${base()}/files/complete`).send({ file_id: fileId });
      expect(done.status).toBe(201);
      expect(done.body.data).toMatchObject({ status: 'ready', name: 'lookbook.pdf' });
      expect(done.body.data.storage_key).toBeUndefined();
      const list = await authed(owner.token).get(`${base()}/files`);
      expect(list.body.data.map((f: any) => f.id)).toEqual([fileId]);
      expect(list.body.data[0].uploader_name).toBe('Ravi Member');
      const note = await eventually(async () => (await query(`SELECT * FROM notifications WHERE user_id = $1 AND type = 'MAKE_FILE_SHARED'`, [owner.id])).rows[0]);
      expect(note.body).toBe('lookbook.pdf');
      const chat = await authed(owner.token).get(`${base()}/messages`);
      expect(chat.body.data.some((m: any) => m.message_type === 'file')).toBe(true);
    });

    it('keeps the object unreachable without a signed URL', async () => {
      const bucketUrl = `${process.env.S3_ENDPOINT}/${getStorage('private').bucket}/${key}`;
      expect((await fetch(bucketUrl)).status).toBe(403);
    });

    it('gives an active member a signed URL that works, and nobody else', async () => {
      const ok = await authed(owner.token).get(`${base()}/files/${fileId}/url`);
      expect(ok.status).toBe(200);
      const got = await fetch(ok.body.data.url);
      expect(got.status).toBe(200);
      expect(Buffer.from(await got.arrayBuffer()).subarray(0, 4).toString()).toBe('%PDF');
      expect((await authed(outsider.token).get(`${base()}/files/${fileId}/url`)).status).toBe(403);
      // a member who left loses access at once
      await authed(owner.token).delete(`/teams/${teamId}/members/${member.id}`);
      expect((await authed(member.token).get(`${base()}/files/${fileId}/url`)).status).toBe(403);
      await authed(owner.token).post(`/teams/${teamId}/members`).send({ user_id: member.id, role: 'DoP' });
    });

    it('refuses wrong types and sizes, and a file that is not what it claims', async () => {
      expect((await authed(member.token).post(`${base()}/files/init`).send({ name: 'x.exe', mime: 'application/x-msdownload', bytes: 10 })).status).toBe(400);
      const big = await authed(member.token).post(`${base()}/files/init`).send({ name: 'x.pdf', mime: 'application/pdf', bytes: 26 * 1024 * 1024 });
      expect(big.status).toBe(400);
      expect(big.body.error.code).toBe('FILE_TOO_LARGE');
      expect((await authed(member.token).post(`${base()}/files/init`).send({ name: 'clip.mp4', mime: 'video/mp4', bytes: 90 * 1024 * 1024 })).status).toBe(201);
      const init = await authed(member.token).post(`${base()}/files/init`).send({ name: 'fake.pdf', mime: 'application/pdf', bytes: 20 });
      await postToStorage(init.body.data, Buffer.from('this is plain text!'), 'application/pdf');
      const done = await authed(member.token).post(`${base()}/files/complete`).send({ file_id: init.body.data.file_id });
      expect(done.status).toBe(400);
      expect(done.body.error.code).toBe('INVALID_FILE_TYPE');
      expect((await getStorage('private').head(init.body.data.key))).toBeNull();
    });

    it('stops at 2 GB per team', async () => {
      await query(`INSERT INTO make_files (team_id, uploaded_by, name, storage_key, mime, bytes, status) VALUES ($1, $2, 'big', 'make/fake/big', 'video/mp4', $3, 'ready')`,
        [teamId, owner.id, 2 * 1024 * 1024 * 1024 - 1000]);
      const res = await authed(member.token).post(`${base()}/files/init`).send({ name: 'a.pdf', mime: 'application/pdf', bytes: 5000 });
      expect(res.status).toBe(409);
      await query(`DELETE FROM make_files WHERE storage_key = 'make/fake/big'`);
    });

    it('lets the uploader or the owner delete, and no one else', async () => {
      expect((await authed(outsider.token).delete(`${base()}/files/${fileId}`)).status).toBe(403);
      expect((await authed(member.token).delete(`${base()}/files/${fileId}`)).status).toBe(200);
      expect(await getStorage('private').head(key)).toBeNull();
    });
  });

  describe('scheduled calls (nothing is hosted)', () => {
    let callId: string;
    const startsAt = new Date(Date.now() + 86_400_000).toISOString();

    it('derives the provider from the pasted https link and refuses anything else', async () => {
      const meet = await authed(member.token).post(`${base()}/calls`).send({ title: 'Recce, plan', starts_at: startsAt, duration_min: 45, join_url: 'https://meet.google.com/abc-defg-hij', notes: 'Bring; the "map"' });
      expect(meet.status).toBe(201);
      expect(meet.body.data).toMatchObject({ provider: 'google_meet', sequence: 0, status: 'scheduled' });
      expect(meet.body.data.google_add_url).toContain('https://calendar.google.com/calendar/render?action=TEMPLATE');
      callId = meet.body.data.id;
      const zoom = await authed(owner.token).post(`${base()}/calls`).send({ title: 'Grade review', starts_at: startsAt, duration_min: 30, join_url: 'https://us02web.zoom.us/j/123456789' });
      expect(zoom.body.data.provider).toBe('zoom');
      const other = await authed(owner.token).post(`${base()}/calls`).send({ title: 'Other', starts_at: startsAt, duration_min: 30, join_url: 'https://whereby.com/konnect' });
      expect(other.body.data.provider).toBe('external');
      for (const bad of ['http://meet.google.com/x', 'javascript:alert(1)', 'ftp://zoom.us/j/1', 'not a url']) {
        const res = await authed(owner.token).post(`${base()}/calls`).send({ title: 'Bad', starts_at: startsAt, duration_min: 30, join_url: bad });
        expect(res.status, bad).toBe(400);
      }
      const note = await eventually(async () => (await query(`SELECT * FROM notifications WHERE user_id = $1 AND type = 'MAKE_CALL_SCHEDULED'`, [owner.id])).rows[0]);
      expect(note.title).toContain('scheduled a call');
    });

    it('serves a valid .ics to members only', async () => {
      const res = await authed(owner.token).get(`${base()}/calls/${callId}/ics`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/calendar');
      const text = res.text;
      expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
      for (const line of ['VERSION:2.0', 'METHOD:PUBLISH', 'BEGIN:VEVENT', 'SEQUENCE:0', 'STATUS:CONFIRMED', 'URL:https://meet.google.com/abc-defg-hij', 'END:VEVENT', 'END:VCALENDAR']) {
        expect(text).toContain(`${line}\r\n`);
      }
      expect(text).toContain('SUMMARY:Recce\\, plan\r\n');
      expect(text).toMatch(/UID:[0-9a-f-]{36}@konnect\r\n/);
      expect(text).toMatch(/DTSTART:\d{8}T\d{6}Z\r\n/);
      expect((await authed(outsider.token).get(`${base()}/calls/${callId}/ics`)).status).toBe(403);
    });

    it('bumps SEQUENCE on a change and marks a cancelled call CANCELLED with the same UID', async () => {
      const before = (await authed(owner.token).get(`${base()}/calls/${callId}/ics`)).text.match(/UID:(.*)\r\n/)![1];
      expect((await authed(outsider.token).patch(`${base()}/calls/${callId}`).send({ title: 'x' })).status).toBe(403);
      const moved = await authed(member.token).patch(`${base()}/calls/${callId}`).send({ duration_min: 60 });
      expect(moved.body.data.sequence).toBe(1);
      const ics = (await authed(owner.token).get(`${base()}/calls/${callId}/ics`)).text;
      expect(ics).toContain('SEQUENCE:1\r\n');
      expect(ics.match(/UID:(.*)\r\n/)![1]).toBe(before);
      const cancelled = await authed(owner.token).delete(`${base()}/calls/${callId}`);
      expect(cancelled.body.data).toMatchObject({ status: 'cancelled', sequence: 2 });
      const last = (await authed(owner.token).get(`${base()}/calls/${callId}/ics`)).text;
      expect(last).toContain('STATUS:CANCELLED\r\n');
      expect((await authed(member.token).patch(`${base()}/calls/${callId}`).send({ title: 'again' })).status).toBe(409);
    });

    it('issues a 5-minute signed link that works without a Bearer header, and rejects tampering and ex-members', async () => {
      const link = await authed(member.token).post(`${base()}/calls/${callId}/ics-link`);
      expect(link.status).toBe(200);
      const url = new URL(link.body.data.url);
      const path = url.pathname + url.search;
      const ok = await request(app).get(path);
      expect(ok.status).toBe(200);
      expect(ok.text).toContain('BEGIN:VCALENDAR');
      expect((await request(app).get(path.replace(/sig=./, 'sig=x'))).status).toBe(403);
      expect((await request(app).get(path.replace(/exp=\d+/, `exp=${Math.floor(Date.now() / 1000) - 5}`))).status).toBe(403);
      await authed(owner.token).delete(`/teams/${teamId}/members/${member.id}`);
      expect((await request(app).get(path)).status).toBe(403);
    });
  });

  describe('ICS and link helpers', () => {
    it('escapes TEXT values', () => {
      expect(escapeText('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne');
    });
    it('folds lines at 75 octets including multibyte characters', () => {
      const line = 'SUMMARY:' + 'é'.repeat(80);
      const folded = foldLine(line).split('\r\n');
      expect(folded.length).toBeGreaterThan(1);
      for (const part of folded) expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(75);
      expect(folded.slice(1).every((p) => p.startsWith(' '))).toBe(true);
      expect(folded.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(line);
    });
    it('builds CRLF lines only', () => {
      const ics = buildIcs({ uid: 'u@konnect', title: 'T', startsAt: new Date('2030-01-02T03:04:05Z'), durationMin: 30, joinUrl: 'https://zoom.us/j/1', sequence: 3 });
      expect(ics).toContain('DTSTART:20300102T030405Z\r\n');
      expect(ics).toContain('DTEND:20300102T033405Z\r\n');
      expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    });
    it('classifies hosts', () => {
      expect(providerForUrl('https://meet.google.com/a')).toBe('google_meet');
      expect(providerForUrl('https://zoom.us/j/1')).toBe('zoom');
      expect(providerForUrl('https://evilzoom.us/j/1')).toBe('external');
      expect(providerForUrl('https://user:pw@zoom.us/j/1')).toBeNull();
      expect(providerForUrl('http://zoom.us/j/1')).toBeNull();
    });
  });
});
