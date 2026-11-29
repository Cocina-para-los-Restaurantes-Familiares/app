# CONSTRAINTS.md — Contrato de Arquitectura y Calidad de Cocina Flujo

Este documento define las restricciones técnicas no negociables del proyecto. Ningún cambio debe relajar estas reglas.

## 1. Regla de Dependencias (Clean Architecture)
- Dirección estricta por Bounded Context:
  ```text
  infrastructure/ ──▶ application/ ──▶ domain/ ◀── shared/
  ```
- **Prohibición en `domain/` y `application/`**: Ningún archivo bajo `server/contexts/*/domain/`, `server/contexts/*/application/` ni `server/shared/domain/` puede importar `express`, `node:sqlite` o `ws`.
- La comunicación entre contextos dentro de una misma transacción se realiza mediante puertos/interfaces de aplicación o eventos de dominio en memoria.

## 2. Convención de Nombres
- Archivos en `kebab-case` con sufijo de rol:
  - Backend: `.entity.ts`, `.vo.ts`, `.repository.ts`, `.port.ts`, `.use-case.ts`, `.service.ts`, `.router.ts`, `.adapter.ts`, `.middleware.ts`, `.test.ts`.
  - Frontend: `.context.tsx`, `.util.ts`, `.config.ts`, `.fixture.ts`.

## 3. Tipado Estricto
- `tsconfig.json` y `tsconfig.server.json` mantienen `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true` y `noUncheckedIndexedAccess: true`.
- Prohibido introducir `@ts-ignore`, `@ts-expect-error` o `any` implícitos para silenciar errores.

## 4. Concurrencia, Idempotencia y WebSocket
- Toda mutación de escritura se ejecuta dentro de `BEGIN IMMEDIATE` (`runImmediateTx`) bajo política **primera escritura gana**.
- El cálculo de snapshot completo y el broadcast WebSocket (`/ws`) ocurren **después** del `COMMIT`.
- Contrato `ACK`: `{ clientMutationId, status: 'accepted' | 'duplicate' | 'conflict' | 'rejected', kitchenVersion, eventSeq, serverTime, reason?, currentEntity? }`.
- Mutaciones estructurales (`stations/:id/status`, `orders/:id/priority`, `exceptions/:id/resolve`) validan `expectedKitchenVersion` y registran choques en `sync_conflicts` (`409 Conflict`).
- Cola offline del cliente: TTL por defecto `5 minutos` (`DEFAULT_OFFLINE_MAX_AGE_MS`).

## 5. Motores Algorítmicos (`planning.config.ts`)
- **FM 2.º orden**: `latentDimK = 6`, `maxEpochs = 85`, `earlyStopPatience = 8`, `minR2Threshold = 0.45`. Si `R² < 0.45`, fallback obligatorio a `baseDurationMinutes` (`source: 'base'`).
- **FJSSP**: Operaciones `en_curso` permanecen bloqueadas (`isLockedInProgress`), continuidad por `batchKey` (`fjsspBatchScoreBonus = -1.5`), brecha objetivo entre oleadas `targetWaveGapMinutes = 5`, presupuesto máximo `120 ms`.

## 6. Portabilidad SQLite ↔ Cloudflare D1
- Claves primarias `TEXT` (UUID v4 generado en aplicación).
- Booleanos como `INTEGER` (`0` / `1`).
- Fechas en formato ISO-8601 UTC (`TEXT`).
