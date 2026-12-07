'use strict';
const express = require('express');
const { HttpError, exigirTexto, exigirInteiro } = require('./util');

/** Rotas de tipos de manutenção (RF06): tipos padrão do sistema e tipos criados pelo usuário. */
function rotasTipos(db) {
  const r = express.Router();

  r.get('/', (req, res) => {
    res.json(db.prepare(`SELECT id, name, description, interval_km, interval_months,
        (user_id IS NULL) AS is_default
      FROM maintenance_types WHERE user_id IS NULL OR user_id = ? ORDER BY user_id IS NOT NULL, name`).all(req.userId));
  });

  r.post('/', (req, res) => {
    const name = exigirTexto(req.body.name, 'o nome do tipo');
    const km = exigirInteiro(req.body.interval_km ?? 0, 'O intervalo em km', { min: 0 });
    const meses = exigirInteiro(req.body.interval_months ?? 0, 'O intervalo em meses', { min: 0 });
    const info = db.prepare('INSERT INTO maintenance_types (user_id, name, description, interval_km, interval_months) VALUES (?, ?, ?, ?, ?)')
      .run(req.userId, name, (req.body.description || '').toString().trim() || null, km, meses);
    res.status(201).json(db.prepare('SELECT *, 0 AS is_default FROM maintenance_types WHERE id = ?').get(info.lastInsertRowid));
  });

  r.delete('/:id', (req, res) => {
    const t = db.prepare('SELECT * FROM maintenance_types WHERE id = ?').get(req.params.id);
    if (!t || (t.user_id !== null && t.user_id !== req.userId)) throw new HttpError(404, 'Tipo não encontrado.');
    if (t.user_id === null) throw new HttpError(403, 'Os tipos padrão do sistema não podem ser excluídos.');
    const emUso = db.prepare('SELECT 1 FROM maintenances WHERE type_id = ? UNION SELECT 1 FROM schedules WHERE type_id = ?').get(t.id, t.id);
    if (emUso) throw new HttpError(409, 'Esse tipo já foi usado em manutenções ou programações e não pode ser excluído.');
    db.prepare('DELETE FROM maintenance_types WHERE id = ?').run(t.id);
    res.status(204).end();
  });

  return r;
}

module.exports = { rotasTipos };
