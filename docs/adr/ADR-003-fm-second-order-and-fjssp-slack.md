# ADR-003: Factorization Machines de 2.º Orden y Planificador FJSSP con SLACK

## Estado
Aceptado

## Contexto
La duración real de preparación varía según carga concurrente de estación, saturación de cocina y oleada de servicio; además, una mesa familiar requiere sincronización entre entradas, fondos y postres.

## Decisión
- **Predicción ETA**: Factorization Machines de 2.º orden entrenado con SGD y *early stopping*. Si `R² < 0.45`, se usa `baseDurationMinutes` (`source: 'base'`).
- **Planificación**: FJSSP con bloqueo de operaciones `en_curso`, bono por continuidad de lote (`batchKey`), penalización por estación alternativa y ventana objetivo de `5 minutos` entre oleadas consecutivas de la misma mesa.

## Consecuencias
- **Positivas**: Menor dispersión por mesa y mejor aprovechamiento de lotes frente a FIFO.
- **Costos**: Requiere mantener `planning.config.ts` calibrado y presupuesto de cómputo acotado (`120 ms`).
