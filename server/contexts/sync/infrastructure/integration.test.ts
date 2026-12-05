import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import cookieParser from 'cookie-parser';
import express from 'express';
import WebSocket from 'ws';
import { once } from 'node:events';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cocina-flujo-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.sqlite');

describe('HTTP & WebSocket Integration — Auth, Idempotency, Conflict & WS', () => {
  let db: DatabaseSync | undefined;
  let server: http.Server;
  let wss: import('ws').WebSocketServer;
  let baseUrl = '';
  let wsUrl = '';

  before(async () => {
    const { getDb } = await import('../../../db/connection.js');
    const { seedDatabaseIfEmpty } = await import('../../../db/seed.js');
    const { createAuthRouter } = await import('../../iam/infrastructure/auth.router.js');
    const { createKitchenRouter } = await import('../../../routes/kitchen.js');
    const { initWebSocketHub } = await import('./websocket-hub.adapter.js');

    db = getDb();
    await seedDatabaseIfEmpty(db);

    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use('/api/auth', createAuthRouter(0));
    app.use('/api', createKitchenRouter());

    server = http.createServer(app);
    wss = initWebSocketHub(server);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
          wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    for (const client of wss.clients) client.terminate();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db?.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects unauthenticated /api/state with 401', async () => {
    const res = await fetch(`${baseUrl}/api/state`);
    assert.equal(res.status, 401);
  });

  it('logs in with PIN, creates order with Idempotency-Key, detects duplicate, and detects 409 version conflict', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'usr-chef-carlos', secret: '4444' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie')?.split(';')[0] ?? '';
    assert.ok(cookie.includes('cf_session='));

    const idemKey = 'test-idem-order-1';
    const orderPayload = {
      tableId: 'tbl-1',
      dinersCount: 2,
      items: [{ dishId: 'dish-ceviche', quantity: 1 }],
    };

    const createRes1 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'Idempotency-Key': idemKey },
      body: JSON.stringify(orderPayload),
    });
    assert.equal(createRes1.status, 201);
    const ack1 = (await createRes1.json()) as { status: string; kitchenVersion: number };
    assert.equal(ack1.status, 'accepted');

    const createRes2 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'Idempotency-Key': idemKey },
      body: JSON.stringify(orderPayload),
    });
    assert.equal(createRes2.status, 200);
    const ack2 = (await createRes2.json()) as { status: string };
    assert.equal(ack2.status, 'duplicate');

    const conflictRes = await fetch(`${baseUrl}/api/stations/st-parrilla/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        status: 'fuera_servicio',
        reason: 'Prueba conflicto',
        expectedKitchenVersion: 0,
      }),
    });
    assert.equal(conflictRes.status, 409);
    const conflictAck = (await conflictRes.json()) as { status: string };
    assert.equal(conflictAck.status, 'conflict');
  });

  it('connects to /ws, receives SYNC_SNAPSHOT on SYNC_REQUEST, and receives STATE_UPDATED on mutation', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'usr-chef-carlos', secret: '4444' }),
    });
    const cookie = loginRes.headers.get('set-cookie')?.split(';')[0] ?? '';

    const ws = new WebSocket(wsUrl, { headers: { Cookie: cookie } });
    const receivedTypes: string[] = [];

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timeout waiting for WS messages')), 4000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string };
        receivedTypes.push(msg.type);
        if (msg.type === 'WS_CONNECTED') {
          ws.send(JSON.stringify({ type: 'SYNC_REQUEST' }));
        } else if (msg.type === 'SYNC_SNAPSHOT') {
          fetch(`${baseUrl}/api/orders`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Cookie: cookie,
              'Idempotency-Key': 'ws-trigger-order-1',
            },
            body: JSON.stringify({
              tableId: 'tbl-2',
              dinersCount: 2,
              items: [{ dishId: 'dish-ceviche', quantity: 1 }],
            }),
          }).catch(reject);
        } else if (msg.type === 'STATE_UPDATED') {
          clearTimeout(timeout);
          resolve();
        }
      });
      ws.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    ws.close();
    assert.ok(receivedTypes.includes('WS_CONNECTED'));
    assert.ok(receivedTypes.includes('SYNC_SNAPSHOT'));
    assert.ok(receivedTypes.includes('STATE_UPDATED'));
  });

  function post(route: string, body: unknown, cookie = '', key?: string): Promise<Response> {
    return fetch(`${baseUrl}/api${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, ...(key ? { 'Idempotency-Key': key } : {}) },
      body: JSON.stringify(body),
    });
  }

  async function login(userId: string, secret: string): Promise<string> {
    const response = await post('/auth/login', { userId, secret });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    return cookie;
  }

  it('records structural conflicts once and preserves 409 on an offline replay', async () => {
    const cookie = await login('usr-chef-carlos', '4444');
    const order = db!.prepare('SELECT id FROM orders LIMIT 1').get() as { id: string };
    const exception = await post('/exceptions', {
      orderId: order.id, requestType: 'urgencia', reason: 'Prueba de excepción',
    }, cookie);
    assert.equal(exception.status, 201);
    const ex = db!.prepare('SELECT id FROM exception_requests WHERE order_id = ?').get(order.id) as { id: string };

    const routes = [
      { route: '/stations/st-parrilla/status', body: { status: 'fuera_servicio', reason: 'Prueba' } },
      { route: `/orders/${order.id}/priority`, body: { priorityLevel: 3, reason: 'Prueba' } },
      { route: `/exceptions/${ex.id}/resolve`, body: { decision: 'rechazada' } },
    ];
    for (const { route, body } of routes) {
      const absent = await post(route, body, cookie);
      assert.equal(absent.status, 400);
      const key = `stale:${route}`;
      const payload = { ...body, expectedKitchenVersion: 0, clientMutationId: key };
      const response = await post(route, payload, cookie, key);
      const ack = await response.json();
      assert.equal(response.status, 409);
      assert.equal(ack.status, 'conflict');
      assert.equal(ack.clientMutationId, key);
      assert.ok(ack.currentEntity);
      const replay = await post(route, payload, cookie, key);
      assert.equal(replay.status, 409);
      assert.deepEqual(await replay.json(), ack);
      const row = db!.prepare('SELECT COUNT(*) AS count FROM sync_conflicts WHERE client_mutation_id = ?').get(key);
      assert.equal(row?.count, 1);
    }

    const version = db!.prepare('SELECT kitchen_version FROM system_state WHERE id = 1').get()?.kitchen_version;
    const resolve = `/exceptions/${ex.id}/resolve`;
    const accepted = await post(resolve, { decision: 'rechazada', expectedKitchenVersion: version }, cookie);
    assert.equal(accepted.status, 200);
    const ack = await accepted.json();
    const second = await post(resolve, { decision: 'aprobada', expectedKitchenVersion: ack.kitchenVersion }, cookie);
    assert.equal(second.status, 409);
    assert.equal(db!.prepare('SELECT status FROM exception_requests WHERE id = ?').get(ex.id)?.status, 'rechazada');
  });

  it('rejects empty orders and idempotency keys already used by another user', async () => {
    const cookie = await login('usr-mozo-1', '6666');
    const valid = { tableId: 'tbl-3', items: [{ dishId: 'dish-ceviche', quantity: 1 }] };
    const countOrders = () => db!.prepare('SELECT COUNT(*) AS count FROM orders').get()?.count;
    const before = countOrders();
    assert.equal((await post('/orders', { ...valid, items: [...valid.items, { dishId: 'missing', quantity: 1 }] }, cookie)).status, 400);
    assert.equal(countOrders(), before);
    const key = 'scoped-order-key';
    const accepted = await post('/orders', valid, cookie, key);
    assert.equal(accepted.status, 201);
    const retry = await post('/orders', valid, cookie, key);
    assert.equal((await retry.json()).status, 'duplicate');
    const other = await login('usr-mozo-2', '6667');
    const collision = await post('/orders', valid, other, key);
    assert.equal(collision.status, 400);
    assert.equal(countOrders(), Number(before) + 1);
  });

  it('applies the cook station and capacity to individual and batch starts', async () => {
    const cook = await login('usr-cook-frios', '5558');
    const otherCook = await login('usr-cook-parrilla', '5555');
    const chef = await login('usr-chef-carlos', '4444');
    const op = db!.prepare("SELECT id, batch_key FROM kitchen_operations WHERE assigned_station_id = 'st-frios' AND step_order = 1 LIMIT 1").get() as { id: string; batch_key: string };
    const start = `/operations/${op.id}/start`;
    const batch = { stationId: 'st-frios', batchKey: op.batch_key };
    assert.equal((await post(start, {}, otherCook)).status, 403);
    assert.equal((await post('/operations/batch-start', batch, otherCook)).status, 403);
    const version = db!.prepare('SELECT kitchen_version FROM system_state WHERE id = 1').get()?.kitchen_version;
    assert.equal((await post('/stations/st-frios/status', {
      status: 'fuera_servicio', reason: 'Mantenimiento', expectedKitchenVersion: version,
    }, chef)).status, 200);
    assert.equal((await post(start, {}, cook)).status, 409);
    const batchResponse = await post('/operations/batch-start', batch, cook);
    assert.deepEqual((await batchResponse.json()).currentEntity, { startedIds: [] });
    assert.equal(db!.prepare('SELECT status FROM kitchen_operations WHERE id = ?').get(op.id)?.status, 'pendiente');
  });

  it('closes anonymous sockets and prevents a logged-out socket from recovering state', { timeout: 4000 }, async () => {
    const anonymous = new WebSocket(wsUrl);
    const anonymousMessages: string[] = [];
    anonymous.on('message', raw => anonymousMessages.push(raw.toString()));
    const [anonymousCode] = await once(anonymous, 'close');
    assert.equal(anonymousCode, 1008);
    assert.deepEqual(anonymousMessages, []);

    const cookie = await login('usr-chef-carlos', '4444');
    const ws = new WebSocket(wsUrl, { headers: { Cookie: cookie } });
    const [initial] = await once(ws, 'message');
    assert.equal(JSON.parse(initial.toString()).type, 'WS_CONNECTED');
    assert.equal((await post('/auth/logout', {}, cookie)).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } })).status, 401);
    const messages: string[] = [];
    ws.on('message', raw => messages.push(raw.toString()));
    const closed = once(ws, 'close');
    ws.send(JSON.stringify({ type: 'SYNC_REQUEST' }));
    assert.equal((await closed)[0], 1008);
    assert.deepEqual(messages, []);
  });

  it('returns a conflict on duplicate staff usernames and still serves the next request', async () => {
    const admin = await login('usr-admin', '2222');
    const body = {
      fullName: 'Personal de prueba',
      username: 'test.personal',
      pin: '2183',
      roles: [{ roleCode: 'mozo' }],
    };
    const first = await post('/admin/users', body, admin, 'create-staff');
    assert.equal(first.status, 201);
    assert.equal((await post('/admin/users', body, admin, 'create-staff')).status, 200);
    const second = await post('/admin/users', body, admin, 'duplicate-staff');
    assert.equal(second.status, 409);
    assert.equal((await second.json()).status, 'conflict');
    const cookie = await login((await first.json()).currentEntity.userId, body.pin);
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } })).status, 200);
  });
});
