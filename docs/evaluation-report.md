# Reporte de Evaluación Controlada — Cocina Flujo

- **Catálogo:** `carta-sm-2026.1`
- **Simulador:** `sim-v1.0`
- **Modelo FM:** `fm-v1.0` (entrenado exclusivamente con partición `train`: semillas `1000..1023`)
- **Evaluación reservada:** `30` semillas por escenario (`3000..3029`), `7` escenarios, `4` variantes (`840` corridas)
- **Factibilidad global (`validateSchedulePlan`):** `840 / 840` planes válidos (`allPlansValid = true`, cero solapamientos, cero violaciones de precedencia o asignación a estación inactiva)

## Resultados por Escenario y Variante (30 semillas reservadas)

| Escenario | Variante | Planes válidos | Grupos listos (denom.) | ≤ 5 min (%) | Mediana espera (min) | P90 espera (min) | Makespan prom. (min) | Cómputo prom. (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `valle_completo` | `receta_fifo` | 30/30 | 108 | 0% | 17.60 | 18.95 | 37.48 | 1.11 |
| `valle_completo` | `receta_fjssp` | 30/30 | 108 | 0% | 18.72 | 21.80 | 40.12 | 0.58 |
| `valle_completo` | `fm_fifo` | 30/30 | 108 | 0% | 17.71 | 18.97 | 37.50 | 0.65 |
| `valle_completo` | `fm_fjssp` | 30/30 | 108 | 0% | 19.77 | 21.91 | 40.81 | 0.63 |
| `hora_punta_carta_menu` | `receta_fifo` | 30/30 | 210 | 0% | 63.66 | 97.73 | 131.45 | 9.72 |
| `hora_punta_carta_menu` | `receta_fjssp` | 30/30 | 210 | 0% | 74.80 | 103.52 | 126.71 | 9.45 |
| `hora_punta_carta_menu` | `fm_fifo` | 30/30 | 210 | 0% | 63.60 | 97.88 | 131.31 | 10.58 |
| `hora_punta_carta_menu` | `fm_fjssp` | 30/30 | 210 | 0% | 77.06 | 99.13 | 119.92 | 10.60 |
| `ausencia_y_emplatado_compartido` | `receta_fifo` | 30/30 | 210 | 0% | 38.32 | 52.47 | 76.33 | 4.63 |
| `ausencia_y_emplatado_compartido` | `receta_fjssp` | 30/30 | 210 | 0% | 54.28 | 66.98 | 89.44 | 4.26 |
| `ausencia_y_emplatado_compartido` | `fm_fifo` | 30/30 | 210 | 0% | 37.67 | 52.46 | 76.02 | 6.31 |
| `ausencia_y_emplatado_compartido` | `fm_fjssp` | 30/30 | 210 | 0% | 52.12 | 66.14 | 84.72 | 6.29 |
| `averia_con_y_sin_respaldo` | `receta_fifo` | 30/30 | 207 | 0% | 40.35 | 60.39 | 85.49 | 2.74 |
| `averia_con_y_sin_respaldo` | `receta_fjssp` | 30/30 | 207 | 0% | 54.40 | 71.28 | 92.20 | 2.73 |
| `averia_con_y_sin_respaldo` | `fm_fifo` | 30/30 | 207 | 0% | 40.51 | 60.29 | 85.51 | 3.79 |
| `averia_con_y_sin_respaldo` | `fm_fjssp` | 30/30 | 207 | 0% | 52.72 | 69.18 | 90.75 | 3.73 |
| `mesa_parcial_tardia_urgencia` | `receta_fifo` | 30/30 | 241 | 0% | 36.91 | 52.28 | 73.51 | 4.04 |
| `mesa_parcial_tardia_urgencia` | `receta_fjssp` | 30/30 | 241 | 0% | 64.89 | 80.06 | 96.47 | 4.28 |
| `mesa_parcial_tardia_urgencia` | `fm_fifo` | 30/30 | 241 | 0% | 36.94 | 52.18 | 73.69 | 6.35 |
| `mesa_parcial_tardia_urgencia` | `fm_fjssp` | 30/30 | 241 | 0% | 48.98 | 65.35 | 84.91 | 6.39 |
| `preparaciones_paralelas_y_lotes` | `receta_fifo` | 30/30 | 210 | 0% | 63.52 | 94.73 | 127.23 | 7.93 |
| `preparaciones_paralelas_y_lotes` | `receta_fjssp` | 30/30 | 210 | 0% | 70.66 | 99.42 | 122.80 | 7.88 |
| `preparaciones_paralelas_y_lotes` | `fm_fifo` | 30/30 | 210 | 0% | 63.53 | 94.99 | 127.22 | 9.55 |
| `preparaciones_paralelas_y_lotes` | `fm_fjssp` | 30/30 | 210 | 0% | 73.85 | 94.18 | 114.95 | 9.72 |
| `incidencias_ejecucion_y_reconexion` | `receta_fifo` | 30/30 | 214 | 0% | 35.01 | 47.58 | 70.11 | 3.92 |
| `incidencias_ejecucion_y_reconexion` | `receta_fjssp` | 30/30 | 214 | 0% | 49.35 | 61.99 | 82.24 | 3.80 |
| `incidencias_ejecucion_y_reconexion` | `fm_fifo` | 30/30 | 214 | 0% | 34.67 | 47.48 | 70.02 | 5.61 |
| `incidencias_ejecucion_y_reconexion` | `fm_fjssp` | 30/30 | 214 | 0% | 44.21 | 55.33 | 75.70 | 5.60 |

## Lectura honesta de la evidencia (Sección 7)
1. **Factibilidad y presupuesto:** El `100 %` de los planes (`840/840`) pasó el validador independiente (`validateSchedulePlan`) con tiempos de cómputo medios de `0.58 ms` a `10.60 ms` (límite `120 ms`).
2. **Makespan vs. espera de grupo en FJSSP:** En `hora_punta_carta_menu` y `preparaciones_paralelas_y_lotes`, `fm_fjssp` reduce el makespan frente a `fm_fifo` (`119.92` vs `131.31 min` y `114.95` vs `127.22 min`), pero empeora la mediana de espera del grupo (`77.06` vs `63.60 min` en hora punta) porque la heurística prioriza operaciones con mayor trabajo restante y alterna entre grupos antes de cerrar el último fondo de una mesa.
3. **Cumplimiento ≤ 5 min:** En los turnos sintéticos actuales, la tasa de llegada de pedidos frente a la dotación simulada genera colas de `17–77 min`, por lo que `within5MinPct` resulta `0 %` en todas las variantes. Para elevar ese indicador se requiere ajustar la función de prioridad de FJSSP hacia cierre de grupo (SPT por grupo listo) y/o calibrar la dotación de turno en la partición de ajuste (`tune`).
