import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { getDb, getSystemState } from '../../../db/connection.js';
import { getFullStateSnapshot } from './sqlite-state-snapshot.query.js';

import { getActorForSession } from '../../iam/infrastructure/auth.middleware.js';

interface ExtWebSocket extends WebSocket {
  isAlive: boolean;
  sessionId?: string;
  userName?: string;
  activeRole?: string;
  activeStationId?: string | null;
}

let wss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

function refreshClientSession(ws: ExtWebSocket): boolean {
  const actor = getActorForSession(ws.sessionId);
  if (!actor) {
    ws.close(1008, 'Sesión no válida');
    return false;
  }
  ws.activeRole = actor.activeRole;
  ws.activeStationId = actor.activeStationId;
  ws.userName = actor.fullName;
  return true;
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

    extWs.sessionId = req.headers.cookie?.match(/(?:^|;\s*)cf_session=([^;]+)/)?.[1];
    if (!refreshClientSession(extWs)) return;

    extWs.on('pong', () => {
      extWs.isAlive = true;
    });

    extWs.on('message', (raw) => {
      try {
        if (!refreshClientSession(extWs)) return;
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
      if (ext.readyState !== WebSocket.OPEN || !refreshClientSession(ext)) continue;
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
    if (client.readyState === WebSocket.OPEN && refreshClientSession(client as ExtWebSocket)) {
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
    if (!refreshClientSession(ext)) continue;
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
