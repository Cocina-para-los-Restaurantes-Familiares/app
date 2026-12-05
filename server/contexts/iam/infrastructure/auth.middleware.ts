import { Request, Response } from 'express';
import { getDb, runImmediateTx } from '../../../db/connection.js';
import { ActorContext, RoleCode } from '../../../shared/domain/actor.vo.js';
import { nowIso } from '../../../utils/crypto.js';
import { SqliteIamRepository } from './sqlite-iam.repository.js';

export function getActorForSession(sessionId: string | undefined): ActorContext | null {
  if (!sessionId) return null;

  const repo = new SqliteIamRepository(getDb());
  const session = repo.findSessionById(sessionId);
  if (!session || !session.isActive || Date.parse(session.expiresAt) < Date.now()) {
    return null;
  }

  return session.actor;
}

export function getActorFromRequest(req: Request): ActorContext | null {
  const actor = getActorForSession(req.cookies?.cf_session);
  if (actor) {
    runImmediateTx((db) => new SqliteIamRepository(db).touchSession(actor.sessionId, nowIso()));
  }
  return actor;
}

export function requireActor(req: Request, res: Response): ActorContext | null {
  const actor = getActorFromRequest(req);
  if (!actor) {
    res.status(401).json({ error: 'No autenticado' });
    return null;
  }
  return actor;
}

export function requireRoles(
  req: Request,
  res: Response,
  allowedRoles: RoleCode[]
): ActorContext | null {
  const actor = requireActor(req, res);
  if (!actor) return null;
  if (!allowedRoles.includes(actor.activeRole)) {
    res.status(403).json({ error: `Rol '${actor.activeRole}' no autorizado para esta acción` });
    return null;
  }
  return actor;
}
