import { Request, Response, Router } from 'express';
import { getDb } from '../../../db/connection.js';
import { RoleCode } from '../../../shared/domain/actor.vo.js';
import { DomainError } from '../../../shared/domain/domain-error.js';
import { newId, nowIso } from '../../../utils/crypto.js';
import {
  buildAcceptedOutcome,
  executeIdempotentMutation,
} from '../../sync/infrastructure/http-mutation.adapter.js';
import { CreateUserUseCase } from '../application/iam.use-cases.js';
import { requireRoles } from './auth.middleware.js';
import { ScryptPasswordHasher } from './scrypt-hasher.service.js';
import { SqliteIamRepository } from './sqlite-iam.repository.js';

export function createUsersRouter(): Router {
  const router = Router();
  const hasher = new ScryptPasswordHasher();

  router.post('/admin/users', async (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['admin_local', 'dueno']);
    if (!actor) return;

    const { fullName, username, pin, roles } = req.body as {
      fullName: string;
      username: string;
      pin: string;
      roles: Array<{ roleCode: RoleCode; stationId?: string | null }>;
    };

    const prepUseCase = new CreateUserUseCase(new SqliteIamRepository(getDb()), hasher, newId);
    let credentials: { pinHash: string; passwordHash: string };
    try {
      credentials = await prepUseCase.prepareCredentials(actor.activeRole, {
        fullName,
        username,
        pin,
        roles,
      });
    } catch (err) {
      if (err instanceof DomainError) {
        res.status(err.httpStatus).json({ error: err.message });
        return;
      }
      throw err;
    }

    executeIdempotentMutation(req, res, actor, '/api/admin/users', (db, clientMutationId) => {
      const txUseCase = new CreateUserUseCase(new SqliteIamRepository(db), hasher, newId);
      const uid = txUseCase.persistInCurrentTx(
        { fullName, username, roles, ...credentials },
        nowIso()
      );

      return buildAcceptedOutcome(db, clientMutationId, actor, {
        httpStatus: 201,
        incrementKitchenVersion: false,
        currentEntity: { userId: uid },
        audit: {
          action: 'ALTA_PERSONAL',
          entityType: 'user',
          entityId: uid,
          detail: `Alta: ${fullName} (${roles.map((r) => r.roleCode).join(', ')})`,
        },
      });
    });
  });

  return router;
}
