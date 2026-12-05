import { ActorContext, RoleCode } from '../../../shared/domain/actor.vo.js';
import { ForbiddenError, ValidationError } from '../../../shared/domain/domain-error.js';
import { IamRepository, PasswordHasher } from '../domain/iam.repository.js';
import { resolveStationForRole } from '../domain/session.entity.js';
import { RolePolicy, UserRoleInfo } from '../domain/user.entity.js';

export interface LoginInput {
  userId?: string;
  username?: string;
  secret?: string;
  deviceLabel?: string;
}

export interface LoginOutput {
  session: ActorContext;
  roles: UserRoleInfo[];
  needsProfileSelection: boolean;
}

export class AuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export class LoginUseCase {
  constructor(
    private readonly repo: IamRepository,
    private readonly hasher: PasswordHasher,
    private readonly idGen: () => string,
    private readonly runInTx: <T>(fn: () => T) => T
  ) {}

  async execute(input: LoginInput): Promise<LoginOutput> {
    if (!input.secret || (!input.userId && !input.username)) {
      throw new ValidationError('Usuario y PIN/contraseña requeridos');
    }

    const user = input.userId
      ? this.repo.findActiveUserById(input.userId)
      : this.repo.findActiveUserByUsername(input.username ?? '');

    if (!user) {
      throw new AuthenticationError('Credenciales inválidas');
    }

    const validPin = await this.hasher.verify(input.secret, user.pinHash);
    const validPass = user.passwordHash
      ? await this.hasher.verify(input.secret, user.passwordHash)
      : false;
    if (!validPin && !validPass) {
      throw new AuthenticationError('PIN o contraseña incorrectos');
    }

    const roles = this.repo.getUserRoles(user.id);
    const firstRole = roles[0];
    if (!firstRole) {
      throw new ForbiddenError('El usuario no tiene cargos asignados');
    }

    const stationId = resolveStationForRole(
      firstRole.roleCode, undefined, firstRole.assignedStationId, user.defaultStationId
    );
    const sessionId = this.idGen();
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 16).toISOString();

    this.runInTx(() => {
      this.repo.createSession({
        sessionId,
        userId: user.id,
        activeRole: firstRole.roleCode,
        activeStationId: stationId,
        deviceLabel: input.deviceLabel ?? 'LAN Device',
        expiresAt,
        now,
      });
    });

    return {
      session: {
        sessionId,
        userId: user.id,
        fullName: user.fullName,
        username: user.username,
        activeRole: firstRole.roleCode,
        activeStationId: stationId,
        defaultStationId: user.defaultStationId,
      },
      roles,
      needsProfileSelection: roles.length > 1,
    };
  }
}

export class SelectProfileUseCase {
  constructor(
    private readonly repo: IamRepository,
    private readonly runInTx: <T>(fn: () => T) => T
  ) {}

  execute(actor: ActorContext, roleCode?: RoleCode, stationId?: string | null): ActorContext {
    if (!roleCode) {
      throw new ValidationError('roleCode requerido');
    }

    const roleRow = this.repo.getUserRole(actor.userId, roleCode);
    if (!roleRow) {
      throw new ForbiddenError('No tiene asignado ese cargo');
    }

    const resolvedStation = resolveStationForRole(
      roleCode,
      stationId,
      roleRow.assignedStationId,
      actor.defaultStationId
    );

    this.runInTx(() => {
      this.repo.updateSessionProfile(
        actor.sessionId,
        roleCode,
        resolvedStation,
        new Date().toISOString()
      );
    });

    return {
      ...actor,
      activeRole: roleCode,
      activeStationId: resolvedStation,
    };
  }
}

export class CreateUserUseCase {
  constructor(
    private readonly repo: IamRepository,
    private readonly hasher: PasswordHasher,
    private readonly idGen: () => string
  ) {}

  async prepareCredentials(
    actorRole: RoleCode,
    input: {
      fullName: string;
      username: string;
      pin: string;
      roles: Array<{ roleCode: RoleCode; stationId?: string | null }>;
    }
  ): Promise<{ pinHash: string; passwordHash: string }> {
    if (!input.fullName || !input.username || !input.pin || !Array.isArray(input.roles) || input.roles.length === 0) {
      throw new ValidationError('Datos de personal incompletos');
    }
    RolePolicy.assertCanGrantRoles(actorRole, input.roles);
    const [pinHash, passwordHash] = await Promise.all([
      this.hasher.hash(input.pin),
      this.hasher.hash(`cocina${input.pin}`),
    ]);
    return { pinHash, passwordHash };
  }

  persistInCurrentTx(
    input: {
      fullName: string;
      username: string;
      roles: Array<{ roleCode: RoleCode; stationId?: string | null }>;
      pinHash: string;
      passwordHash: string;
    },
    now: string
  ): string {
    const userId = this.idGen();
    this.repo.createUserWithRoles({
      userId,
      fullName: input.fullName,
      username: input.username,
      pinHash: input.pinHash,
      passwordHash: input.passwordHash,
      roles: input.roles,
      now,
    });
    return userId;
  }
}
