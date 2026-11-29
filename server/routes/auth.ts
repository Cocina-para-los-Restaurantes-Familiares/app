export { createAuthRouter } from '../contexts/iam/infrastructure/auth.router.js';
export { getActorFromRequest as getSessionFromReq } from '../contexts/iam/infrastructure/auth.middleware.js';
export type { ActorContext as AuthSession } from '../shared/domain/actor.vo.js';
