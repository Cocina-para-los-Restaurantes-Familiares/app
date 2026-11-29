import { DatabaseSync } from 'node:sqlite';
import { hashSecret, nowIso } from '../utils/crypto.js';

export const STATION_IDS = {
  PARRILLA: 'st-parrilla',
  FREIDORA: 'st-freidora',
  PLANCHA: 'st-plancha',
  FRIOS: 'st-frios',
} as const;

export const DISH_IDS = {
  CAUSA: 'dish-causa',
  CEVICHE: 'dish-ceviche',
  LOMO: 'dish-lomo',
  MILANESA: 'dish-milanesa',
  PARRILLADA: 'dish-parrillada',
  POSTRE: 'dish-postre',
} as const;

/** PRNG determinístico Mulberry32 para dataset reproducible */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function seedDatabaseIfEmpty(db: DatabaseSync): Promise<void> {
  const existingUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
  if (Number(existingUsers.cnt) > 0) {
    return;
  }

  const now = nowIso();
    const seedStations = () => {
      // 1. Estaciones
    const stations = [
      { id: STATION_IDS.PARRILLA, code: 'PARRILLA', name: 'Parrilla', cap: 2 },
      { id: STATION_IDS.FREIDORA, code: 'FREIDORA', name: 'Freidora', cap: 2 },
      { id: STATION_IDS.PLANCHA, code: 'PLANCHA', name: 'Plancha', cap: 2 },
      { id: STATION_IDS.FRIOS, code: 'FRIOS', name: 'Fríos/Emplatado', cap: 3 },
    ];
    const insertStation = db.prepare(
      'INSERT INTO stations (id, code, name, parallel_capacity, status, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
      for (const s of stations) {
        insertStation.run(s.id, s.code, s.name, s.cap, 'operativa', now);
      }
    };

    const userSpecs = [
      {
        id: 'usr-dueno',
        fullName: 'Rosa Elena Quispe',
        username: 'rosa.dueno',
        pin: '1111',
        pass: 'cocina1111',
        defaultStation: null,
        roles: [{ role: 'dueno', station: null }],
      },
      {
        id: 'usr-admin',
        fullName: 'Mateo Vargas',
        username: 'mateo.admin',
        pin: '2222',
        pass: 'cocina2222',
        defaultStation: null,
        roles: [{ role: 'admin_local', station: null }],
      },
      {
        id: 'usr-chef',
        fullName: 'Gastón Paredes',
        username: 'gaston.chef',
        pin: '3333',
        pass: 'cocina3333',
        defaultStation: null,
        roles: [{ role: 'chef_ejecutivo', station: null }],
      },
      {
        id: 'usr-jefe',
        fullName: 'Carlos Mendoza',
        username: 'carlos.jefe',
        pin: '4444',
        pass: 'cocina4444',
        defaultStation: STATION_IDS.PARRILLA,
        roles: [
          { role: 'jefe_cocina', station: null },
          { role: 'chef_ejecutivo', station: null },
          { role: 'cocinero', station: STATION_IDS.PARRILLA },
        ],
      },
      {
        id: 'usr-cook-parrilla',
        fullName: 'Lucía Huamán',
        username: 'lucia.parrilla',
        pin: '5555',
        pass: 'cocina5555',
        defaultStation: STATION_IDS.PARRILLA,
        roles: [{ role: 'cocinero', station: STATION_IDS.PARRILLA }],
      },
      {
        id: 'usr-cook-freidora',
        fullName: 'Diego Rojas',
        username: 'diego.freidora',
        pin: '5556',
        pass: 'cocina5556',
        defaultStation: STATION_IDS.FREIDORA,
        roles: [{ role: 'cocinero', station: STATION_IDS.FREIDORA }],
      },
      {
        id: 'usr-cook-plancha',
        fullName: 'Sofía Torres',
        username: 'sofia.plancha',
        pin: '5557',
        pass: 'cocina5557',
        defaultStation: STATION_IDS.PLANCHA,
        roles: [{ role: 'cocinero', station: STATION_IDS.PLANCHA }],
      },
      {
        id: 'usr-cook-frios',
        fullName: 'Andrés Vega',
        username: 'andres.frios',
        pin: '5558',
        pass: 'cocina5558',
        defaultStation: STATION_IDS.FRIOS,
        roles: [{ role: 'cocinero', station: STATION_IDS.FRIOS }],
      },
      {
        id: 'usr-mozo-1',
        fullName: 'Valeria Castro',
        username: 'valeria.mozo',
        pin: '6666',
        pass: 'cocina6666',
        defaultStation: null,
        roles: [{ role: 'mozo', station: null }],
      },
      {
        id: 'usr-mozo-2',
        fullName: 'Javier Díaz',
        username: 'javier.mozo',
        pin: '6667',
        pass: 'cocina6667',
        defaultStation: null,
        roles: [
          { role: 'mozo', station: null },
          { role: 'cocinero', station: STATION_IDS.FRIOS },
        ],
      },
    ];

    const hashedUsers = await Promise.all(
      userSpecs.map(async (u) => ({
        ...u,
        pinHash: await hashSecret(u.pin),
        passHash: await hashSecret(u.pass),
      }))
    );

    db.exec('BEGIN IMMEDIATE;');
    try {
      seedStations();

      const insertUser = db.prepare(
        'INSERT INTO users (id, full_name, username, pin_hash, password_hash, default_station_id, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)'
      );
      const insertRole = db.prepare(
        'INSERT INTO user_roles (id, user_id, role_code, assigned_station_id, created_at) VALUES (?, ?, ?, ?, ?)'
      );

      for (const u of hashedUsers) {
        insertUser.run(
          u.id,
          u.fullName,
          u.username,
          u.pinHash,
          u.passHash,
          u.defaultStation,
          now,
          now
        );
        u.roles.forEach((r, idx) => {
          insertRole.run(`ur-${u.id}-${idx}`, u.id, r.role, r.station, now);
        });
      }

    // 3. Menú Familiar Peruano
    const dishes = [
      {
        id: DISH_IDS.CAUSA,
        code: 'CAUSA',
        name: 'Entrada / Causa Limeña',
        category: 'Entradas',
        wave: 1,
        price: 22.0,
      },
      {
        id: DISH_IDS.CEVICHE,
        code: 'CEVICHE',
        name: 'Ceviche Clásico',
        category: 'Entradas y Fríos',
        wave: 1,
        price: 36.0,
      },
      {
        id: DISH_IDS.LOMO,
        code: 'LOMO_SALTADO',
        name: 'Lomo Saltado',
        category: 'Fondos Criollos',
        wave: 2,
        price: 42.0,
      },
      {
        id: DISH_IDS.MILANESA,
        code: 'MILANESA_PAPAS',
        name: 'Milanesa con Papas',
        category: 'Fondos Familiares',
        wave: 2,
        price: 34.0,
      },
      {
        id: DISH_IDS.PARRILLADA,
        code: 'PARRILLADA_FAM',
        name: 'Parrillada Familiar',
        category: 'Parrillas',
        wave: 2,
        price: 88.0,
      },
      {
        id: DISH_IDS.POSTRE,
        code: 'POSTRE_SUSPIRO',
        name: 'Postre (Suspiro Limeño)',
        category: 'Postres',
        wave: 3,
        price: 18.0,
      },
    ];

    const insertDish = db.prepare(
      'INSERT INTO dishes (id, code, name, category, default_course_wave, price_pen, is_active, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)'
    );
    for (const d of dishes) {
      insertDish.run(d.id, d.code, d.name, d.category, d.wave, d.price, 'usr-chef', now);
    }

    // 4. Recetas con stepOrder paralelo y secuencial
    const steps = [
      // Causa
      {
        id: 'rs-causa-1',
        dishId: DISH_IDS.CAUSA,
        order: 1,
        op: 'Armado de papa amarilla y relleno de pollo',
        batch: 'causa_armado',
        primary: STATION_IDS.FRIOS,
        fallback: null,
        dur: 4.0,
        ing: 'Papa amarilla, ají amarillo, limón, pollo deshilachado, mayonesa',
        inst: 'Prensar papa sazonada en molde, rellenar con pollo y sellar.',
      },
      {
        id: 'rs-causa-2',
        dishId: DISH_IDS.CAUSA,
        order: 2,
        op: 'Emplatado frío con palta y aceituna',
        batch: 'emplatado_frio',
        primary: STATION_IDS.FRIOS,
        fallback: null,
        dur: 2.0,
        ing: 'Palta, huevo cocido, aceituna botija, perejil',
        inst: 'Desmoldar sobre plato frío y decorar con láminas de palta.',
      },
      // Ceviche
      {
        id: 'rs-ceviche-1',
        dishId: DISH_IDS.CEVICHE,
        order: 1,
        op: 'Corte de pesca del día y marinado leche de tigre',
        batch: 'ceviche_marinado',
        primary: STATION_IDS.FRIOS,
        fallback: null,
        dur: 5.0,
        ing: 'Pesca blanca 200g, limón sutil, ají limo, cebolla roja, culantro',
        inst: 'Cortar en cubos de 2 cm, salar, integrar limón recién exprimido y leche de tigre.',
      },
      {
        id: 'rs-ceviche-2',
        dishId: DISH_IDS.CEVICHE,
        order: 2,
        op: 'Emplatado con camote glaseado, choclo y cancha',
        batch: 'emplatado_frio',
        primary: STATION_IDS.FRIOS,
        fallback: null,
        dur: 2.0,
        ing: 'Camote, choclo desgranado, cancha chulpi, lechuga',
        inst: 'Servir en plato hondo frío con guarniciones al costado.',
      },
      // Lomo Saltado (Step 1 paralelo: Plancha + Freidora, Step 2: Fríos/Emplatado)
      {
        id: 'rs-lomo-1a',
        dishId: DISH_IDS.LOMO,
        order: 1,
        op: 'Salteado de lomo fino con cebolla y tomate',
        batch: 'salteado_lomo',
        primary: STATION_IDS.PLANCHA,
        fallback: STATION_IDS.PARRILLA,
        dur: 6.0,
        ing: 'Lomo fino 220g, cebolla roja, tomate, sillao, vinagre, culantro',
        inst: 'Sellar carne a fuego alto, flambear y saltear vegetales al dente.',
      },
      {
        id: 'rs-lomo-1b',
        dishId: DISH_IDS.LOMO,
        order: 1,
        op: 'Fritura de papas amarillas bastón',
        batch: 'papas_fritas',
        primary: STATION_IDS.FREIDORA,
        fallback: null,
        dur: 5.5,
        ing: 'Papa amarilla 200g, aceite vegetal, sal',
        inst: 'Freír a 175°C hasta lograr exterior crujiente.',
      },
      {
        id: 'rs-lomo-2',
        dishId: DISH_IDS.LOMO,
        order: 2,
        op: 'Integración con arroz blanco y emplatado',
        batch: 'emplatado_caliente',
        primary: STATION_IDS.FRIOS,
        fallback: null,
        dur: 2.0,
        ing: 'Arroz blanco graneado, perejil picado',
        inst: 'Integrar papas al salto o servir al costado con molde de arroz caliente.',
      },
      // Milanesa con papas (Step 1 paralelo: Plancha + Freidora, Step 2: Emplatado)
      {
        id: 'rs-mila-1a',
        dishId: DISH_IDS.MILANESA,
        order: 1,
        op: 'Dorado de milanesa apanada en plancha',
        batch: 'milanesa_plancha',
        primary: STATION_IDS.PLANCHA,
        fallback: STATION_IDS.FREIDORA,
        dur: 6.5,
        ing: 'Filete apanado 220g, huevo, pan rallado, aceite',
        inst: 'Cocinar 3 min por lado hasta dorado uniforme.',
      },
      {
        id: 'rs-mila-1b',
        dishId: DISH_IDS.MILANESA,
        order: 1,
        op: 'Fritura de papas crujientes',
        batch: 'papas_fritas',
        primary: STATION_IDS.FREIDORA,
        fallback: null,
        dur: 5.5,
        ing: 'Papa blanca 200g, sal',
        inst: 'Freír hasta punto dorado y escurrir.',
      },
      {
        id: 'rs-mila-2',
        dishId: DISH_IDS.MILANESA,
        order: 2,
        op: 'Emplatado con ensalada criolla y limón',
        batch: 'emplatado_caliente',
        primary: STATION_IDS.FRIOS,
        fallback: null,
        dur: 1.5,
        ing: 'Lechuga, tomate, limón',
        inst: 'Montar milanesa, papas y guarnición fresca.',
      },
      // Parrillada Familiar (Step 1 paralelo: Parrilla + Freidora, Step 2: Emplatado)
      {
        id: 'rs-parr-1a',
        dishId: DISH_IDS.PARRILLADA,
        order: 1,
        op: 'Asado de cortes familiares a la brasa',
        batch: 'parrillada_brasas',
        primary: STATION_IDS.PARRILLA,
        fallback: STATION_IDS.PLANCHA,
        dur: 12.0,
        ing: 'Bife, chuleta, chorizo parrillero, anticucho de corazón',
        inst: 'Sellar a la brasa según término, rotar embutidos y reposar 2 min.',
      },
      {
        id: 'rs-parr-1b',
        dishId: DISH_IDS.PARRILLADA,
        order: 1,
        op: 'Fritura de porción familiar de papas',
        batch: 'papas_fritas',
        primary: STATION_IDS.FREIDORA,
        fallback: null,
        dur: 7.0,
        ing: 'Papa amarilla/blanca 450g, sal fina',
        inst: 'Freír en canastilla doble hasta dorar.',
      },
      {
        id: 'rs-parr-2',
        dishId: DISH_IDS.PARRILLADA,
        order: 2,
        op: 'Corte en tabla y emplatado con chimichurri',
        batch: 'emplatado_caliente',
        primary: STATION_IDS.FRIOS,
        fallback: null,
        dur: 3.0,
        ing: 'Chimichurri artesanal, ají de la casa',
        inst: 'Trinchar cortes en tabla caliente y acompañar con salsas.',
      },
      // Postre
      {
        id: 'rs-postre-1',
        dishId: DISH_IDS.POSTRE,
        order: 1,
        op: 'Servido de suspiro limeño con merengue y canela',
        batch: 'postre_frio',
        primary: STATION_IDS.FRIOS,
        fallback: null,
        dur: 2.5,
        ing: 'Manjar blanco de yemas, merengue al oporto, canela en polvo',
        inst: 'Servir en copa fría, manguear merengue y espolvorear canela.',
      },
    ];

    const insertStep = db.prepare(
      'INSERT INTO recipe_steps (id, dish_id, step_order, operation_name, batch_key, primary_station_id, fallback_station_id, base_duration_minutes, ingredients_summary, instructions, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const st of steps) {
      insertStep.run(
        st.id,
        st.dishId,
        st.order,
        st.op,
        st.batch,
        st.primary,
        st.fallback,
        st.dur,
        st.ing,
        st.inst,
        'usr-chef',
        now
      );
    }

    // 5. Mesas
    const insertTable = db.prepare(
      'INSERT INTO dining_tables (id, table_number, label, seats, status) VALUES (?, ?, ?, ?, ?)'
    );
    for (let i = 1; i <= 8; i++) {
      const seats = i >= 6 ? 6 : 4;
      insertTable.run(`tbl-${i}`, i, `Mesa ${i}`, seats, 'libre');
    }

    // 6. Dataset sintético reproducible para entrenamiento FM de 2.º orden (240 registros)
    const rng = createSeededRng(20261127);
    const insertFmRow = db.prepare(
      'INSERT INTO fm_training_records (id, dish_id, station_id, course_wave, concurrent_station_load, kitchen_saturation_ratio, peak_period, actual_duration_minutes, data_origin, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    const dishWaveMap: Record<string, number> = {
      [DISH_IDS.CAUSA]: 1,
      [DISH_IDS.CEVICHE]: 1,
      [DISH_IDS.LOMO]: 2,
      [DISH_IDS.MILANESA]: 2,
      [DISH_IDS.PARRILLADA]: 2,
      [DISH_IDS.POSTRE]: 3,
    };

    for (let i = 0; i < 240; i++) {
      const step = steps[i % steps.length];
      if (!step) continue;
      const wave = dishWaveMap[step.dishId] ?? 2;
      const peak = rng() > 0.45 ? 'hora_punta' : 'valle';
      const concurrentLoad = peak === 'hora_punta' ? Math.floor(rng() * 4) + 2 : Math.floor(rng() * 2) + 1;
      const satRatio =
        peak === 'hora_punta'
          ? Number((0.62 + rng() * 0.36).toFixed(2))
          : Number((0.2 + rng() * 0.35).toFixed(2));

      // Efectos no lineales de interacción (para que el FM de 2.º orden capture interacciones reales)
      let duration = step.dur;
      duration += concurrentLoad * 0.42;
      duration += satRatio * (peak === 'hora_punta' ? 2.4 : 0.8);
      if (step.primary === STATION_IDS.PARRILLA && peak === 'hora_punta') {
        duration += 1.6;
      }
      if (step.primary === STATION_IDS.FREIDORA && concurrentLoad >= 4) {
        duration += 1.1; // Recuperación térmica de aceite
      }
      if (wave === 2 && satRatio > 0.75) {
        duration += 0.9;
      }
      const noise = (rng() - 0.5) * 0.7;
      const actualDur = Math.max(1.0, Number((duration + noise).toFixed(2)));

      insertFmRow.run(
        `fm-syn-${i + 1}`,
        step.dishId,
        step.primary,
        wave,
        concurrentLoad,
        satRatio,
        peak,
        actualDur,
        'sintetico_reproducible',
        now
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
