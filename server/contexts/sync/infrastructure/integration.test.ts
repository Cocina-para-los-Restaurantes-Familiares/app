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
      body: JSON.stringify({ userId: 'usr-jefe', secret: '4444' }),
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
      body: JSON.stringify({ userId: 'usr-jefe', secret: '4444' }),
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
});
