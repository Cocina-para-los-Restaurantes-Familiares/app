# Línea Base Congelada — Cocina Flujo (Iteración 1)

Fecha de registro: 2026-11-28

Este documento congela la configuración y resultados de referencia previos a las correcciones de FM, FJSSP, simulador y modelado de recetas.

## 1. Semilla sintética de regresión (240 filas)
- **Origen:** `server/db/seed.ts` (`createSeededRng(20261127)`)
- **Filas generadas:** `240` registros en `fm_training_records` (`data_origin = 'sintetico_reproducible'`)
- **Catálogo base (6 platos):** `dish-causa`, `dish-ceviche`, `dish-lomo`, `dish-milanesa`, `dish-parrillada`, `dish-postre`

## 2. Configuración de motores (`planning.config.ts`)
- **FM 2.º orden (`FM_CONFIG`):**
  - `latentDimK`: `6`
  - `maxEpochs`: `85`
  - `earlyStopPatience`: `8`
  - `minImprovementDelta`: `0.001`
  - `learningRate`: `0.018`
  - `regW`: `0.008`
  - `regV`: `0.012`
  - `minR2Threshold`: `0.45`
- **Planificador (`SCHEDULER_CONFIG`):**
  - `batchTieBreakerBonusMin`: `-0.05`
  - `fjsspBatchScoreBonus`: `-1.5`
  - `fallbackStationPenalty`: `1.2`
  - `targetWaveGapMinutes`: `5`
  - `peakSaturationThreshold`: `0.55`
  - `defaultReplanBudgetMs`: `120`

## 3. Resultados de referencia (Escenario 4 mesas / 43 operaciones)
Ejecutado con `LoadRushHourDemoUseCase` sobre base en memoria recién sembrada:

- **FM (`fm-v1.0`):**
  - `trainingRowsCount`: `240`
  - `maeMin`: `0.724`
  - `mapePct`: `13.31`
  - `r2`: `0.9021`
  - `baselineMaeMin`: `1.524`
  - `epochsTrained`: `85`
  - `beatsBaseline`: `true`
- **Escenario operativo (`demo_turno_hora_punta`):**
  - Mesas activas: `4` (`tbl-1`, `tbl-2`, `tbl-3`, `tbl-4`)
  - Operaciones generadas: `43`
  - `fjsspMakespanMin`: `77.01`
  - `fifoMakespanMin`: `71.06`
  - `fjsspTableDispersionMin`: `16.39`
  - `fifoTableDispersionMin`: `41.19`
