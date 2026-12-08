import http from 'http';
import { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, authed, closeAll, craftIds, createUser, crewCallBody, eventually, query, resetAll, TestUser } from './helpers';

const TOKEN = 'ExponentPushToken[abcdefghijklmnopqrstuv]';

describe('push notifications', () => {
  let stub: http.Server;
  let received: any[][] = [];
  let ticketReply: (n: number) => object[] = (n) => Array.from({ length: n }, (_, i) => ({ status: 'ok', id: `ticket-${i}` }));
  let craftId: number;
  let poster: TestUser;
  let applicant: TestUser;

  beforeAll(async () => {
    await resetAll();
    stub = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const messages = JSON.parse(body);
        received.push(messages);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ data: ticketReply(messages.length) }));
      });
    });
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve));
    process.env.EXPO_PUSH_URL = `http://127.0.0.1:${(stub.address() as AddressInfo).port}/push`;

    [craftId] = await craftIds(1);
    poster = await createUser({ name: 'Poster', tier: 1 });
    applicant = await createUser({ name: 'Applicant', craftId });
  });
  afterAll(async () => {
    await new Promise((r) => stub.close(r));
    await closeAll();
  });

  it('validates and stores a device token, and upserts a repeat', async () => {
    expect((await authed(poster.token).post('/notifications/token').send({ token: 'abc' })).status).toBe(400);
    const noAuth = await request(app).post('/api/v1/notifications/token').send({ token: TOKEN });
    expect(noAuth.status).toBe(401);

    expect((await authed(poster.token).post('/notifications/token').send({ token: TOKEN, platform: 'android' })).status).toBe(200);
    expect((await authed(poster.token).post('/notifications/token').send({ token: TOKEN, platform: 'ios' })).status).toBe(200);
    const rows = await query(`SELECT platform FROM push_tokens WHERE user_id = $1`, [poster.id]);
    expect(rows.rows).toEqual([{ platform: 'ios' }]);
  });

  it('sends a CREW_CALL_APPLICATION push to the poster and records the ticket', async () => {
    const callId = (await authed(poster.token).post('/crew-calls').send(crewCallBody(craftId))).body.data.id;
    received = [];
    expect((await authed(applicant.token).post(`/crew-calls/${callId}/apply`).send({})).status).toBe(201);

    const delivery = await eventually(async () => {
      const r = await query(`SELECT status, ticket_id, token, notification_id FROM push_deliveries WHERE user_id = $1`, [poster.id]);
      return r.rows[0];
    });
    expect(delivery.status).toBe('ok');
    expect(delivery.ticket_id).toBe('ticket-0');
    expect(delivery.token).toBe(TOKEN);
    expect(delivery.notification_id).toBeTruthy();

    const message = received[0][0];
    expect(message.to).toBe(TOKEN);
    expect(message.data.type).toBe('CREW_CALL_APPLICATION');
    expect(message.data.crew_call_id).toBe(callId);
  });

  it('removes a token that Expo reports as DeviceNotRegistered', async () => {
    ticketReply = (n) => Array.from({ length: n }, () => ({ status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } }));
    const callId = (await authed(poster.token).post('/crew-calls').send(crewCallBody(craftId, { title: 'Second call' }))).body.data.id;
    await authed(applicant.token).post(`/crew-calls/${callId}/apply`).send({});

    await eventually(async () => {
      const r = await query(`SELECT 1 FROM push_tokens WHERE user_id = $1`, [poster.id]);
      return r.rows.length === 0;
    });
    const failed = await query(`SELECT status, error FROM push_deliveries WHERE user_id = $1 AND status = 'error'`, [poster.id]);
    expect(failed.rows[0].error).toBe('DeviceNotRegistered');
  });

  it('records an error row, and does not fail the request, when Expo is unreachable', async () => {
    await authed(poster.token).post('/notifications/token').send({ token: TOKEN });
    process.env.EXPO_PUSH_URL = 'http://127.0.0.1:9/unreachable';
    const callId = (await authed(poster.token).post('/crew-calls').send(crewCallBody(craftId, { title: 'Third call' }))).body.data.id;
    const res = await authed(applicant.token).post(`/crew-calls/${callId}/apply`).send({});
    expect(res.status).toBe(201);
    const row = await eventually(async () => {
      const r = await query(`SELECT error FROM push_deliveries WHERE user_id = $1 AND error LIKE 'Expo push API unreachable%'`, [poster.id]);
      return r.rows[0];
    });
    expect(row.error).toContain('unreachable');
  });
});
