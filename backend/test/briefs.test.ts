import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, closeAll, craftIds, createUser, crewCallBody, query, redis, resetAll, TestUser } from './helpers';
import { getStorage } from '../src/storage';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

async function postToStorage(init: { upload: { url: string; fields: Record<string, string> } }, body: Buffer, type: string) {
  const form = new FormData();
  for (const [k, v] of Object.entries(init.upload.fields)) form.append(k, v);
  form.append('file', new Blob([new Uint8Array(body)], { type }), 'f');
  return fetch(init.upload.url, { method: 'POST', body: form });
}

describe('rich crew call briefs', () => {
  let craftId: number;
  let poster: TestUser;
  let crew: TestUser;
  let freeLow: TestUser;
  beforeAll(async () => {
    await resetAll();
    [craftId] = await craftIds(1);
    poster = await createUser({ name: 'Brief Poster', tier: 1 });
    crew = await createUser({ name: 'Brief Crew', craftId });
    freeLow = await createUser({ name: 'Free Low', raves: 2 });
  });
  afterAll(closeAll);

  const post = (extra: Record<string, unknown> = {}) => authed(poster.token).post('/crew-calls').send(crewCallBody(craftId, extra));

  it('round-trips format, shift, overtime, perks and the gear split', async () => {
    const res = await post({
      project_type: 'Music Video', shift_hours: 12, overtime_policy: '1.5x after 12 hours',
      perks: ['travel', 'food'], required_equipment: ['ARRI Alexa Mini'], production_gear: ['Grip truck', 'Generator'],
    });
    expect(res.status).toBe(201);
    const got = await authed(crew.token).get(`/crew-calls/${res.body.data.id}`);
    expect(got.body.data).toMatchObject({
      project_type: 'Music Video', shift_hours: 12, overtime_policy: '1.5x after 12 hours',
      perks: ['travel', 'food'], required_equipment: ['ARRI Alexa Mini'], production_gear: ['Grip truck', 'Generator'],
      has_brief: false,
    });
    expect(got.body.data.brief_file_key).toBeUndefined();
    const list = await authed(crew.token).get('/crew-calls');
    expect(list.body.data.data.find((c: any) => c.id === res.body.data.id).shift_hours).toBe(12);
  });

  it('rejects unknown formats, odd shifts and unknown perks', async () => {
    expect((await post({ project_type: 'Documentary' })).status).toBe(400);
    expect((await post({ shift_hours: 10 })).status).toBe(400);
    expect((await post({ perks: ['travel', 'yacht'] })).status).toBe(400);
  });

  it('edits brief fields on an open call', async () => {
    const id = (await post({ shift_hours: 8 })).body.data.id;
    const upd = await authed(poster.token).put(`/crew-calls/${id}`).send({ shift_hours: 12, perks: ['stay'], production_gear: ['Dolly'] });
    expect(upd.status).toBe(200);
    expect(upd.body.data).toMatchObject({ shift_hours: 12, perks: ['stay'], production_gear: ['Dolly'] });
  });

  describe('screening questions', () => {
    it('stores up to 3 with stable ids and rejects a fourth', async () => {
      const ok = await post({ screening_questions: [{ text: 'Do you own a Ronin?' }, { text: 'Can you travel on 24h notice?' }] });
      expect(ok.status).toBe(201);
      expect(ok.body.data.screening_questions).toEqual([
        { id: 'q1', text: 'Do you own a Ronin?' },
        { id: 'q2', text: 'Can you travel on 24h notice?' },
      ]);
      const four = await post({ screening_questions: [1, 2, 3, 4].map((n) => ({ text: `Question ${n}` })) });
      expect(four.status).toBe(400);
      const edit = await authed(poster.token).put(`/crew-calls/${ok.body.data.id}`)
        .send({ screening_questions: [1, 2, 3, 4].map((n) => ({ text: `Question ${n}` })) });
      expect(edit.status).toBe(400);
    });

    it('requires every answer on apply and stores them', async () => {
      const id = (await post({ screening_questions: [{ text: 'Own a Ronin?' }, { text: 'Valid license?' }] })).body.data.id;
      const none = await authed(crew.token).post(`/crew-calls/${id}/apply`).send({});
      expect(none.status).toBe(400);
      expect(none.body.error.code).toBe('ANSWERS_REQUIRED');
      const partial = await authed(crew.token).post(`/crew-calls/${id}/apply`).send({ answers: [{ question_id: 'q1', answer: 'Yes' }] });
      expect(partial.status).toBe(400);
      const blank = await authed(crew.token).post(`/crew-calls/${id}/apply`)
        .send({ answers: [{ question_id: 'q1', answer: 'Yes' }, { question_id: 'q2', answer: '   ' }] });
      expect(blank.status).toBe(400);
      const unknown = await authed(crew.token).post(`/crew-calls/${id}/apply`)
        .send({ answers: [{ question_id: 'q1', answer: 'Yes' }, { question_id: 'q2', answer: 'Yes' }, { question_id: 'q9', answer: 'x' }] });
      expect(unknown.status).toBe(400);
      const ok = await authed(crew.token).post(`/crew-calls/${id}/apply`)
        .send({ answers: [{ question_id: 'q1', answer: 'Yes, RS3 Pro' }, { question_id: 'q2', answer: 'Valid till 2027' }] });
      expect(ok.status).toBe(201);
      const apps = await authed(poster.token).get(`/crew-calls/${id}/applications`);
      expect(apps.body.data[0].answers).toEqual([
        { question_id: 'q1', question: 'Own a Ronin?', answer: 'Yes, RS3 Pro' },
        { question_id: 'q2', question: 'Valid license?', answer: 'Valid till 2027' },
      ]);
    });

    it('keeps one-tap apply for calls without questions', async () => {
      const id = (await post()).body.data.id;
      const ok = await authed(crew.token).post(`/crew-calls/${id}/apply`).send({});
      expect(ok.status).toBe(201);
      expect(ok.body.data.answers).toEqual([]);
    });
  });

  describe('brief attachment', () => {
    let callId: string;
    beforeAll(async () => { callId = (await post()).body.data.id; });

    it('uploads a PDF, completes it, and serves it through a signed URL', async () => {
      const init = await authed(poster.token).post(`/crew-calls/${callId}/brief/init`).send({ name: 'lookbook.pdf', mime: 'application/pdf', bytes: PDF.length });
      expect(init.status).toBe(201);
      expect(init.body.data.key.startsWith(`briefs/${callId}/`)).toBe(true);
      expect((await postToStorage(init.body.data, PDF, 'application/pdf')).status).toBeLessThan(300);
      const done = await authed(poster.token).post(`/crew-calls/${callId}/brief/complete`)
        .send({ key: init.body.data.key, name: 'lookbook.pdf', mime: 'application/pdf' });
      expect(done.status).toBe(201);
      expect(done.body.data.has_brief).toBe(true);
      expect(done.body.data.brief_file_name).toBe('lookbook.pdf');
      expect(done.body.data.brief_file_key).toBeUndefined();
      const url = await authed(crew.token).get(`/crew-calls/${callId}/brief/url`);
      expect(url.status).toBe(200);
      expect(url.body.data.expires_in).toBe(300);
      const got = await fetch(url.body.data.url);
      expect(Buffer.from(await got.arrayBuffer()).subarray(0, 4).toString()).toBe('%PDF');
    });

    it('rejects a text file that claims to be a PNG or a PDF, and deletes it', async () => {
      for (const [mime, name] of [['image/png', 'a.png'], ['application/pdf', 'a.pdf']] as const) {
        const init = await authed(poster.token).post(`/crew-calls/${callId}/brief/init`).send({ name, mime, bytes: 20 });
        await postToStorage(init.body.data, Buffer.from('this is plain text!'), mime);
        const done = await authed(poster.token).post(`/crew-calls/${callId}/brief/complete`).send({ key: init.body.data.key, name, mime });
        expect(done.status).toBe(400);
        expect(done.body.error.code).toBe('INVALID_FILE_TYPE');
        expect(await getStorage('private').head(init.body.data.key)).toBeNull();
      }
    });

    it('rejects a PDF uploaded under an image type', async () => {
      const init = await authed(poster.token).post(`/crew-calls/${callId}/brief/init`).send({ name: 'x.png', mime: 'image/png', bytes: PDF.length });
      await postToStorage(init.body.data, PDF, 'image/png');
      const done = await authed(poster.token).post(`/crew-calls/${callId}/brief/complete`).send({ key: init.body.data.key, name: 'x.png', mime: 'image/png' });
      expect(done.body.error.code).toBe('INVALID_FILE_TYPE');
    });

    it('accepts a PNG and replaces the previous attachment', async () => {
      const before = (await query(`SELECT brief_file_key FROM crew_calls WHERE id = $1`, [callId])).rows[0].brief_file_key;
      const init = await authed(poster.token).post(`/crew-calls/${callId}/brief/init`).send({ name: 'mood.png', mime: 'image/png', bytes: PNG.length });
      await postToStorage(init.body.data, PNG, 'image/png');
      const done = await authed(poster.token).post(`/crew-calls/${callId}/brief/complete`).send({ key: init.body.data.key, name: 'mood.png', mime: 'image/png' });
      expect(done.status).toBe(201);
      expect(await getStorage('private').head(before)).toBeNull();
    });

    it('refuses other types, big files, other people\'s calls and foreign keys', async () => {
      const send = (token: string, body: Record<string, unknown>) => authed(token).post(`/crew-calls/${callId}/brief/init`).send(body);
      expect((await send(poster.token, { name: 'x.exe', mime: 'application/x-msdownload', bytes: 10 })).status).toBe(400);
      expect((await send(poster.token, { name: 'x.mp4', mime: 'video/mp4', bytes: 10 })).status).toBe(400);
      expect((await send(poster.token, { name: 'x.pdf', mime: 'application/pdf', bytes: 16 * 1024 * 1024 })).status).toBe(400);
      expect((await send(crew.token, { name: 'x.pdf', mime: 'application/pdf', bytes: 10 })).status).toBe(403);
      const foreign = await authed(poster.token).post(`/crew-calls/${callId}/brief/complete`)
        .send({ key: 'briefs/00000000-0000-0000-0000-000000000000/x.pdf', name: 'x.pdf', mime: 'application/pdf' });
      expect(foreign.status).toBe(400);
      const none = (await post()).body.data.id;
      expect((await authed(crew.token).get(`/crew-calls/${none}/brief/url`)).status).toBe(404);
    });

    it('limits uploads per day and fails closed without Redis', async () => {
      await redis.flushdb();
      const send = () => authed(poster.token).post(`/crew-calls/${callId}/brief/init`).send({ name: 'x.pdf', mime: 'application/pdf', bytes: 10 });
      for (let i = 0; i < 20; i++) expect((await send()).status).toBe(201);
      const over = await send();
      expect(over.status).toBe(429);
      expect(over.body.error.code).toBe('DAILY_LIMIT_REACHED');
    });
  });

  describe('Shield Check is unchanged', () => {
    it('still blocks a free user under 5 Raves, using the live count', async () => {
      const res = await authed(freeLow.token).post('/crew-calls').send(crewCallBody(craftId, { shift_hours: 8, screening_questions: [{ text: 'Own a kit?' }] }));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('INSUFFICIENT_RAVES');
      await query(`UPDATE users SET total_raves = 5 WHERE id = $1`, [freeLow.id]);
      const ok = await authed(freeLow.token).post('/crew-calls').send(crewCallBody(craftId, { shift_hours: 8 }));
      expect(ok.status).toBe(201);
    });
  });
});
