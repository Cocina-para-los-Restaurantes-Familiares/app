# ADR-004: Versionado Optimista Híbrido y Cola Offline Acotada

## Estado
Aceptado

## Contexto
Los dispositivos móviles de mozos y tablets de cocina operan sobre Wi-Fi LAN con posibles micro-cortes o ediciones concurrentes.

## Decisión
- **Contadores monotónicos**: `kitchenVersion` (mutaciones de estado) y `eventSeq` (orden estricto de mensajes WebSocket).
- **Híbrido de concurrencia**:
  - Cambios estructurales exigen `expectedKitchenVersion` y registran conflictos en `sync_conflicts` (`409 Conflict`).
  - Acciones de un toque usan `Idempotency-Key` y pueden encolarse offline con TTL de `5 minutos`.

## Consecuencias
- **Positivas**: Resiliencia ante micro-cortes sin perder trazabilidad ni sobrescribir cambios estructurales.
- **Costos**: Requiere coordinador de mutaciones idempotentes (`sync`) y panel de resolución de conflictos.
