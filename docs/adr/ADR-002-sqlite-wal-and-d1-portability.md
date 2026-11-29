# ADR-002: SQLite en Modo WAL y Portabilidad a Cloudflare D1

## Estado
Aceptado

## Contexto
El sistema requiere persistencia local inmediata en LAN con serialización estricta de escrituras y posibilidad futura de despliegue en Cloudflare D1.

## Decisión
- Usar `node:sqlite` (`DatabaseSync`) con `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON` y `PRAGMA busy_timeout = 5000`.
- Serializar escrituras mediante `BEGIN IMMEDIATE` (*primera escritura gana*).
- Restringir el esquema (`server/db/schema.sql`) a tipos portables: `TEXT` para UUIDs y fechas ISO-8601 UTC, `INTEGER` (`0`/`1`) para booleanos y `REAL` para métricas numéricas.

## Consecuencias
- **Positivas**: Cero latencia de red en LAN, portabilidad directa a D1 y consistencia transaccional estricta.
- **Costos**: Un único escritor concurrente en SQLite (mitigado manteniendo transacciones cortas y calculando snapshots fuera del lock).
