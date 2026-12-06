import express from 'express';
import cookieParser from 'cookie-parser';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import qrcodeTerminal from 'qrcode-terminal';
import { getDb, runImmediateTx } from './db/connection.js';
import { importKitchenTimingsDataset } from './db/import-kitchen-timings-dataset.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { RetrainFmModelUseCase } from './contexts/planning/application/retrain-fm-model.use-case.js';
import { SqlitePlanningRepository } from './contexts/planning/infrastructure/sqlite-planning.repository.js';
import { createAuthRouter } from './contexts/iam/infrastructure/auth.router.js';
import { createKitchenRouter } from './routes/kitchen.js';
import { purgeControlTables } from './services/maintenanceService.js';
import { getLanInfo, MOBILE_ACCESS_URL } from './utils/lan.js';
import { initWebSocketHub } from './contexts/sync/infrastructure/websocket-hub.adapter.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

async function bootstrap() {
  // 1. Inicializar SQLite + schema.sql + semilla reproducible + purga + FM de 2.º orden
  const db = getDb();
  await seedDatabaseIfEmpty(db);
  const importedDatasetRows = importKitchenTimingsDataset(db);
  runImmediateTx(purgeControlTables);

  const planningRepo = new SqlitePlanningRepository(db);
  let fm = planningRepo.getActiveFmModel()?.metrics;
  if (!fm || importedDatasetRows > 0) {
    fm = runImmediateTx(() => new RetrainFmModelUseCase(planningRepo).execute());
  }

  // 2. Configurar Express (Zero-CORS mismo origen)
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, fm });
  });

  app.use('/api/auth', createAuthRouter(PORT));
  app.use('/api', createKitchenRouter());

  // Servir frontend compilado (dist/) si existe
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  initWebSocketHub(server);

  server.listen(PORT, HOST, () => {
    const lan = getLanInfo(PORT);
    console.log('\n==============================================================');
    console.log('  COCINA FLUJO — Monolito Express + TypeScript + SQLite');
    console.log('==============================================================');
    console.log(`  FM 2.º Orden : ${fm!.modelVersion} (${fm!.trainingRowsCount} filas)`);
    console.log(`  Validación   : MAE=${fm!.maeMin} min | MAPE=${fm!.mapePct}% | R²=${fm!.r2}`);
    console.log(`  Localhost    : http://localhost:${PORT}`);
    for (const u of lan.urls) {
      console.log(`  LAN Móvil    : ${u}`);
    }
    console.log('--------------------------------------------------------------');
    console.log(`  Acceso móvil : ${MOBILE_ACCESS_URL}`);
    qrcodeTerminal.generate(MOBILE_ACCESS_URL, { small: true });
    console.log('--------------------------------------------------------------');
    console.log('  Firewall (si un celular no conecta):');
    console.log(`  - Linux (ufw)      : ${lan.firewallLinux}`);
    console.log(`  - Windows (Admin)  : ${lan.firewallWindows}`);
    console.log('==============================================================\n');
  });
}

bootstrap();
