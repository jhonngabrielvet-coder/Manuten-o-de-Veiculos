'use strict';
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { HttpError } = require('./util');
const { exigirLogin, rotasAuth } = require('./auth');
const { rotasVeiculos } = require('./vehicles');
const { rotasTipos } = require('./types');
const { rotasManutencoes } = require('./maintenances');
const { rotasInsights } = require('./insights');

/**
 * Monta a aplicação Express (API REST em /api e frontend estático).
 * @param {{db: object, jwtSecret: string, pastaUploads: string}} opcoes
 */
function criarApp({ db, jwtSecret, pastaUploads }) {
  fs.mkdirSync(pastaUploads, { recursive: true });
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    next();
  });

  const login = exigirLogin(jwtSecret);
  const manut = rotasManutencoes(db, pastaUploads);
  const insights = rotasInsights(db);

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', rotasAuth(db, jwtSecret));
  app.use('/api/vehicles', login, rotasVeiculos(db, manut.apagarArquivos));
  app.use('/api/types', login, rotasTipos(db));
  app.use('/api/maintenances', login, manut.router);
  app.use('/api/schedules', login, insights.schedules);
  app.use('/api/reminders', login, insights.reminders);
  app.use('/api/dashboard', login, insights.dashboard);
  app.use('/api/reports', login, insights.reports);
  app.use('/api', (req, res, next) => next(new HttpError(404, 'Rota não encontrada.')));

  app.use(express.static(path.join(__dirname, '..', '..', 'frontend')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'O arquivo deve ter no máximo 5 MB.' : 'Erro no envio do arquivo.' });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Corpo da requisição inválido.' });
    if (err && /FOREIGN KEY|CHECK constraint|UNIQUE constraint/.test(err.message || '')) {
      return res.status(400).json({ error: 'Os dados enviados violam as regras do banco de dados.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  });

  return app;
}

module.exports = { criarApp };
