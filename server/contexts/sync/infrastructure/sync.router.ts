import { Request, Response, Router } from 'express';
import { getDb } from '../../../db/connection.js';
import { getFullStateSnapshot } from './sqlite-state-snapshot.query.js';
import { nowIso } from '../../../utils/crypto.js';
import { filterSnapshotForClient } from './websocket-hub.adapter.js';
import { requireActor, requireRoles } from '../../iam/infrastructure/auth.middleware.js';
import {
  buildAcceptedOutcome,
  executeIdempotentMutation,
} from './http-mutation.adapter.js';

export function createSyncRouter(): Router {
  const router = Router();

  router.get('/state', (req: Request, res: Response) => {
    const actor = requireActor(req, res);
    if (!actor) return;
    const snapshot = getFullStateSnapshot(getDb());
    res.json(filterSnapshotForClient(snapshot, actor.activeRole, actor.activeStationId));
  });

  router.post('/conflicts/:id/resolve', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const conflictId = String(req.params.id);
    const { status, resolutionNote } = req.body as {
      status?: 'resuelto' | 'descartado';
      resolutionNote?: string;
    };

    executeIdempotentMutation(
      req,
      res,
      actor,
      `/api/conflicts/${conflictId}/resolve`,
      (db, clientMutationId) => {
        const resolvedStatus = status ?? 'resuelto';
        db.prepare(
          'UPDATE sync_conflicts SET status = ?, resolved_by_user_id = ?, resolution_note = ?, resolved_at = ? WHERE id = ?'
        ).run(
          resolvedStatus,
          actor.userId,
          resolutionNote ?? 'Resuelto en panel operativo',
          nowIso(),
          conflictId
        );

        return buildAcceptedOutcome(db, clientMutationId, actor, {
          incrementKitchenVersion: false,
          audit: {
            action: 'RESOLVER_CONFLICTO',
            entityType: 'sync_conflict',
            entityId: conflictId,
            detail: resolvedStatus,
          },
        });
      }
    );
  });

  return router;
}
