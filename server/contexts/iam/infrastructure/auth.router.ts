import { Request, Response, Router } from 'express';
import { getDb, runImmediateTx } from '../../../db/connection.js';
import { DomainError } from '../../../shared/domain/domain-error.js';
import { RoleCode } from '../../../shared/domain/actor.vo.js';
import { newId } from '../../../utils/crypto.js';
import { generateMobileQrDataUrl, getLanInfo, MOBILE_ACCESS_URL } from '../../../utils/lan.js';
import {
  AuthenticationError,
  LoginUseCase,
  SelectProfileUseCase,
} from '../application/iam.use-cases.js';
import { UserRoleInfo } from '../domain/user.entity.js';
import { getActorFromRequest } from './auth.middleware.js';
import { ScryptPasswordHasher } from './scrypt-hasher.service.js';
import { SqliteIamRepository } from './sqlite-iam.repository.js';

function mapRolesToDto(roles: UserRoleInfo[]) {
  return roles.map((r) => ({
    role_code: r.roleCode,
    assigned_station_id: r.assignedStationId,
    station_name: r.stationName,
  }));
}

export function createAuthRouter(port: number): Router {
  const router = Router();
  const hasher = new ScryptPasswordHasher();

  router.get('/profiles', async (_req: Request, res: Response) => {
    const repo = new SqliteIamRepository(getDb());
    const profiles = repo.listActiveProfiles();
    const lan = getLanInfo(port);
    const qrDataUrl = await generateMobileQrDataUrl();

    res.json({
      users: profiles.map((u) => ({
        id: u.id,
        full_name: u.fullName,
        username: u.username,
        default_station_id: u.defaultStationId,
        roles: mapRolesToDto(u.roles),
      })),
      lan: {
        ...lan,
        qrUrl: MOBILE_ACCESS_URL,
        qrDataUrl,
      },
    });
  });

  router.post('/login', async (req: Request, res: Response) => {
    const db = getDb();
    const repo = new SqliteIamRepository(db);
    const useCase = new LoginUseCase(repo, hasher, newId, (fn) => runImmediateTx(() => fn()));

    try {
      const result = await useCase.execute(req.body ?? {});
      res.cookie('cf_session', result.session.sessionId, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 1000 * 60 * 60 * 16,
      });

      res.json({
        session: result.session,
        roles: mapRolesToDto(result.roles),
        needsProfileSelection: result.needsProfileSelection,
      });
    } catch (err) {
      if (err instanceof AuthenticationError) {
        res.status(401).json({ error: err.message });
        return;
      }
      if (err instanceof DomainError) {
        res.status(err.httpStatus).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.post('/select-profile', (req: Request, res: Response) => {
    const actor = getActorFromRequest(req);
    if (!actor) {
      res.status(401).json({ error: 'Sesión no iniciada' });
      return;
    }

    const { roleCode, stationId } = req.body as {
      roleCode?: RoleCode;
      stationId?: string | null;
    };

    const repo = new SqliteIamRepository(getDb());
    const useCase = new SelectProfileUseCase(repo, (fn) => runImmediateTx(() => fn()));

    try {
      const updated = useCase.execute(actor, roleCode, stationId);
      res.json({ session: updated });
    } catch (err) {
      if (err instanceof DomainError) {
        res.status(err.httpStatus).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.get('/me', (req: Request, res: Response) => {
    const actor = getActorFromRequest(req);
    if (!actor) {
      res.status(401).json({ error: 'No autenticado' });
      return;
    }

    const repo = new SqliteIamRepository(getDb());
    const roles = repo.getUserRoles(actor.userId);
    res.json({ session: actor, roles: mapRolesToDto(roles) });
  });

  router.post('/logout', (req: Request, res: Response) => {
    const actor = getActorFromRequest(req);
    if (actor) {
      runImmediateTx((txDb) => {
        new SqliteIamRepository(txDb).deleteSession(actor.sessionId);
      });
    }
    res.clearCookie('cf_session', { path: '/' });
    res.json({ ok: true });
  });

  return router;
}
