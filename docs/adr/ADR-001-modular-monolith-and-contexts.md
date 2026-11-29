# ADR-001: Monolito Modular por Bounded Contexts

## Estado
Aceptado

## Contexto
Cocina Flujo opera en LAN local (`0.0.0.0:3000`) sin dependencias externas en tiempo de ejecución. El crecimiento inicial concentró rutas, SQL y lógica de negocio en archivos monolíticos (`kitchen.ts`, `KitchenContext.tsx`).

## Decisión
Adoptar un **Monolito Modular** organizado en **7 Bounded Contexts** + **Shared Kernel** en `server/`:
- `iam`, `catalog`, `orders`, `execution`, `planning`, `sync`, `simulation`.
En el frontend (`src/`), organizar por **Feature-Sliced Modules** (`src/modules/*`) y **Providers enfocados** (`src/app/providers/*`).

## Consecuencias
- **Positivas**: Fronteras explícitas, dominio testeable sin Express/SQLite, menor acoplamiento y evolución incremental.
- **Costos**: Mayor cantidad de archivos pequeños y necesidad de adaptadores explícitos en `infrastructure/`.
