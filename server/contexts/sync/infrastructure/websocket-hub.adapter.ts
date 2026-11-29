import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { getDb, getSystemState } from '../../../db/connection.js';
import { getFullStateSnapshot } from './sqlite-state-snapshot.query.js';

interface ExtWebSocket extends WebSocket {
  isAlive: boolean;
  sessionId?: string;
  userName?: string;
  activeRole?: string;
  activeStationId?: string | null;
}

let wss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function refreshClientSession(extWs: ExtWebSocket): void {
  if (!extWs.sessionId) return;
  try {
    const db = getDb();
    const sess = db
      .prepare(
        `SELECT s.active_role, s.active_station_id, u.full_name
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`
      )
      .get(extWs.sessionId) as
      | { active_role: string; active_station_id: string | null; full_name: string }
      | undefined;
    if (sess) {
      extWs.activeRole = sess.active_role;
      extWs.activeStationId = sess.active_station_id;
      extWs.userName = sess.full_name;
    }
  } catch {
    // ignore lookup error
  }
}

export function filterSnapshotForClient(
  snapshot: ReturnType<typeof getFullStateSnapshot>,
  activeRole?: string,
  activeStationId?: string | null
): ReturnType<typeof getFullStateSnapshot> {
  if (
    !activeRole ||
    activeRole === 'dueno' ||
    activeRole === 'admin_local' ||
    activeRole === 'jefe_cocina' ||
    activeRole === 'chef_ejecutivo'
  ) {
    return snapshot;
  }

  if (activeRole === 'cocinero') {
    const filteredOps = activeStationId
      ? snapshot.operations.filter((op) => String(op.assigned_station_id) === activeStationId)
      : snapshot.operations;
    return {
      ...snapshot,
      operations: filteredOps,
      auditLogs: [],
      conflicts: [],
    };
  }

  if (activeRole === 'mozo') {
    return {
      ...snapshot,
      auditLogs: [],
      conflicts: [],
    };
  }

  return snapshot;
}

export function initWebSocketHub(server: http.Server): WebSocketServer {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket, req) => {
    const extWs = ws as ExtWebSocket;
    extWs.isAlive = true;

    const cookies = parseCookies(req.headers.cookie);
    const sessionId = cookies['cf_session'];
    if (sessionId) {
      extWs.sessionId = sessionId;
      refreshClientSession(extWs);
    }

    extWs.on('pong', () => {
      extWs.isAlive = true;
    });

    extWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          entityType?: string;
          entityId?: string;
          userName?: string;
        };
        if (msg.type === 'PING') {
          extWs.send(JSON.stringify({ type: 'PONG', serverTime: new Date().toISOString() }));
          return;
        }
        if (msg.type === 'SYNC_REQUEST') {
          refreshClientSession(extWs);
          const db = getDb();
          const snapshot = getFullStateSnapshot(db);
          const filtered = filterSnapshotForClient(snapshot, extWs.activeRole, extWs.activeStationId);
          extWs.send(
            JSON.stringify({
              type: 'SYNC_SNAPSHOT',
              eventSeq: filtered.eventSeq,
              kitchenVersion: filtered.kitchenVersion,
              payload: filtered,
            })
          );
          return;
        }
        if (msg.type === 'ENTITY_LOCK' || msg.type === 'ENTITY_UNLOCK') {
          const db = getDb();
          const state = getSystemState(db);
          broadcastEvent(
            msg.type,
            {
              entityType: msg.entityType,
              entityId: msg.entityId,
              lockedBy: extWs.userName ?? msg.userName ?? 'Usuario',
            },
            state.event_seq,
            state.kitchen_version
          );
        }
      } catch {
        // ignore malformed client messages
      }
    });

    try {
      const db = getDb();
      const state = getSystemState(db);
      extWs.send(
        JSON.stringify({
          type: 'WS_CONNECTED',
          kitchenVersion: state.kitchen_version,
          eventSeq: state.event_seq,
          serverTime: new Date().toISOString(),
        })
      );
    } catch {
      // ignore
    }
  });

  heartbeatTimer = setInterval(() => {
    if (!wss) return;
    for (const client of wss.clients) {
      const ext = client as ExtWebSocket;
      if (!ext.isAlive) {
        ext.terminate();
        continue;
      }
      ext.isAlive = false;
      ext.ping();
    }
  }, 15000);

  wss.on('close', () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  });

  return wss;
}

export function broadcastEvent(
  type: string,
  payload: unknown,
  eventSeq: number,
  kitchenVersion: number
): void {
  if (!wss) return;
  const envelope = JSON.stringify({
    type,
    eventSeq,
    kitchenVersion,
    serverTime: new Date().toISOString(),
    payload,
  });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(envelope);
    }
  }
}

export function broadcastStateSnapshot(
  snapshot: ReturnType<typeof getFullStateSnapshot>,
  eventSeq: number,
  kitchenVersion: number
): void {
  if (!wss) return;
  const serverTime = new Date().toISOString();
  const cache = new Map<string, string>();

  for (const client of wss.clients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    const ext = client as ExtWebSocket;
    refreshClientSession(ext);
    const cacheKey = `${ext.activeRole ?? 'all'}:${ext.activeStationId ?? 'all'}`;
    let serialized = cache.get(cacheKey);
    if (!serialized) {
      const filtered = filterSnapshotForClient(snapshot, ext.activeRole, ext.activeStationId);
      serialized = JSON.stringify({
        type: 'STATE_UPDATED',
        eventSeq,
        kitchenVersion,
        serverTime,
        payload: filtered,
      });
      cache.set(cacheKey, serialized);
    }
    client.send(serialized);
  }
}
