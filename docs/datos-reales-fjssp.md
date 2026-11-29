# Datos reales para el FJSSP de Cocina Flujo

Busca comandas con tiempos por paso de preparación, fichas de recetas y datos de capacidad de las estaciones. Prioriza medir cuánto tarda **cada operación en cada estación que puede realizarla**. Por ejemplo, si sellar un lomo tarda 6 minutos en plancha y 8 en parrilla, el planificador puede evaluar la parrilla como alternativa.

| Datos | Qué registrar | Dónde buscar |
|---|---|---|
| Recetas y pasos | Plato, paso, orden y dependencias. Indica qué pasos pueden ejecutarse en paralelo. | Fichas técnicas y observación en cocina |
| Estaciones y capacidad | Estación principal y alternativa para cada paso, capacidad simultánea y periodos fuera de servicio. | Inventario de equipos y observación durante el turno |
| Tiempos por operación | Plato, paso, estación utilizada, hora real de inicio y fin, y porciones procesadas juntas. Recoge varias observaciones por combinación de paso y estación. | Pantalla de comandas de cocina o cronometraje |
| Comandas | ID de pedido, mesa, hora de ingreso, platos, cantidades, prioridad, orden de servicio y, si existe, intervalo objetivo entre entrada y fondo. | POS o sistema de comandas |
| Recursos compartidos | Pasos que requieren un cocinero, equipo compartido o pase. Registra capacidad y franjas de disponibilidad. | Cuadrantes de personal y observación en cocina |

## Cómo medir

Registra por separado la hora de ingreso de la comanda y las horas de inicio y fin de cada paso. Si la comanda entra a las 12:30 y el sellado va de 12:34 a 12:40, el paso dura **6 minutos** y hubo **4 minutos de espera** antes de empezarlo. Los registros del POS con horas de pedido y entrega sirven para estudiar la demanda y el tiempo total de servicio. Compleméntalos con registros de cocina o cronometraje para estimar las duraciones por paso.

## Qué usa el proyecto

La replanificación habitual lee de SQLite el orden de los pasos, una duración estimada por operación, las estaciones principal y alternativa, la capacidad y el estado de las estaciones, y los datos de la comanda. El experimento controlado también pasa al planificador dependencias explícitas, duraciones distintas por estación y recursos compartidos. La consulta de la replanificación habitual todavía no incluye esos campos adicionales.

- [Planificador FJSSP](../server/contexts/planning/domain/fjssp-planner.service.ts)
- [Consulta SQLite](../server/contexts/planning/infrastructure/sqlite-planning.repository.ts)
- [Experimento controlado](../server/contexts/simulation/domain/controlled-experiment.service.ts)
