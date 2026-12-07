'use strict';
const express = require('express');
const { HttpError, hoje, somarDias, exigirData, exigirInteiro } = require('./util');

const DIAS_ANTECEDENCIA = 30;
const KM_ANTECEDENCIA = 1000;

/** Calcula os lembretes (RF08): vencida = data passou ou km atingida; próxima = até 30 dias ou 1.000 km. */
function calcularLembretes(db, userId) {
  const h = hoje();
  const limite = somarDias(h, DIAS_ANTECEDENCIA);
  const linhas = db.prepare(`SELECT s.*, v.brand, v.model, v.plate, v.mileage, t.name AS type_name
    FROM schedules s JOIN vehicles v ON v.id = s.vehicle_id JOIN maintenance_types t ON t.id = s.type_id
    WHERE v.user_id = ? AND s.status = 'PENDENTE'`).all(userId);
  const vencidos = [];
  const proximos = [];
  for (const s of linhas) {
    const vencida = (s.due_date && s.due_date < h) || (s.due_mileage && s.mileage >= s.due_mileage);
    const proxima = (s.due_date && s.due_date >= h && s.due_date <= limite)
      || (s.due_mileage && s.due_mileage - s.mileage <= KM_ANTECEDENCIA);
    if (!vencida && !proxima) continue;
    const item = {
      schedule_id: s.id,
      status: vencida ? 'VENCIDA' : 'PROXIMA',
      type_name: s.type_name,
      vehicle: `${s.brand} ${s.model} (${s.plate})`,
      vehicle_id: s.vehicle_id,
      due_date: s.due_date,
      due_mileage: s.due_mileage,
      current_mileage: s.mileage,
    };
    (vencida ? vencidos : proximos).push(item);
  }
  return [...vencidos, ...proximos];
}

/** Rotas de programação (RF07), lembretes (RF08), painel e relatório de gastos (RF11). */
function rotasInsights(db) {
  const schedules = express.Router();
  const reminders = express.Router();
  const dashboard = express.Router();
  const reports = express.Router();

  // ---- programações
  schedules.get('/', (req, res) => {
    const todas = req.query.status === 'all';
    res.json(db.prepare(`SELECT s.*, v.brand, v.model, v.plate, t.name AS type_name
      FROM schedules s JOIN vehicles v ON v.id = s.vehicle_id JOIN maintenance_types t ON t.id = s.type_id
      WHERE v.user_id = ? ${todas ? '' : "AND s.status = 'PENDENTE'"}
      ORDER BY (s.due_date IS NULL), s.due_date, s.due_mileage`).all(req.userId));
  });

  schedules.post('/', (req, res) => {
    const v = db.prepare('SELECT * FROM vehicles WHERE id = ? AND user_id = ?').get(req.body.vehicleId, req.userId);
    if (!v) throw new HttpError(404, 'Veículo não encontrado.');
    const t = db.prepare('SELECT * FROM maintenance_types WHERE id = ? AND (user_id IS NULL OR user_id = ?)').get(req.body.typeId, req.userId);
    if (!t) throw new HttpError(404, 'Tipo de manutenção não encontrado.');
    const data = exigirData(req.body.dueDate, 'A data prevista', true);
    const km = exigirInteiro(req.body.dueMileage, 'A quilometragem prevista', { min: 1, opcional: true });
    if (!data && !km) throw new HttpError(400, 'Informe a data prevista, a quilometragem prevista ou ambas.');
    const info = db.prepare('INSERT INTO schedules (vehicle_id, type_id, due_date, due_mileage) VALUES (?, ?, ?, ?)').run(v.id, t.id, data, km);
    res.status(201).json(db.prepare('SELECT * FROM schedules WHERE id = ?').get(info.lastInsertRowid));
  });

  schedules.delete('/:id', (req, res) => {
    const s = db.prepare(`SELECT s.id FROM schedules s JOIN vehicles v ON v.id = s.vehicle_id WHERE s.id = ? AND v.user_id = ?`).get(req.params.id, req.userId);
    if (!s) throw new HttpError(404, 'Programação não encontrada.');
    db.prepare('DELETE FROM schedules WHERE id = ?').run(s.id);
    res.status(204).end();
  });

  // ---- lembretes
  reminders.get('/', (req, res) => res.json(calcularLembretes(db, req.userId)));

  // ---- painel
  dashboard.get('/', (req, res) => {
    const lembretes = calcularLembretes(db, req.userId);
    const inicioMes = hoje().slice(0, 8) + '01';
    const gasto = db.prepare(`SELECT COALESCE(SUM(m.cost), 0) AS total FROM maintenances m
      JOIN vehicles v ON v.id = m.vehicle_id WHERE v.user_id = ? AND m.date >= ?`).get(req.userId, inicioMes).total;
    res.json({
      vehicles: db.prepare('SELECT COUNT(*) AS n FROM vehicles WHERE user_id = ?').get(req.userId).n,
      overdue: lembretes.filter((l) => l.status === 'VENCIDA').length,
      upcoming: lembretes.filter((l) => l.status === 'PROXIMA').length,
      spent_month: gasto,
      recent: db.prepare(`SELECT m.id, m.date, m.cost, m.mileage, v.brand, v.model, v.plate, t.name AS type_name
        FROM maintenances m JOIN vehicles v ON v.id = m.vehicle_id JOIN maintenance_types t ON t.id = m.type_id
        WHERE v.user_id = ? ORDER BY m.date DESC, m.id DESC LIMIT 5`).all(req.userId),
    });
  });

  // ---- relatório de gastos (RF11): ?from=&to=
  reports.get('/expenses', (req, res) => {
    const cond = ['v.user_id = ?'];
    const args = [req.userId];
    if (req.query.from) { cond.push('m.date >= ?'); args.push(exigirData(req.query.from, 'A data inicial')); }
    if (req.query.to) { cond.push('m.date <= ?'); args.push(exigirData(req.query.to, 'A data final')); }
    const where = cond.join(' AND ');
    const base = `FROM maintenances m JOIN vehicles v ON v.id = m.vehicle_id JOIN maintenance_types t ON t.id = m.type_id WHERE ${where}`;
    const total = db.prepare(`SELECT COALESCE(SUM(m.cost), 0) AS total, COUNT(*) AS count ${base}`).get(...args);
    res.json({
      total: Math.round(total.total * 100) / 100,
      count: total.count,
      by_vehicle: db.prepare(`SELECT v.id AS vehicle_id, v.brand || ' ' || v.model || ' (' || v.plate || ')' AS label,
        ROUND(SUM(m.cost), 2) AS total, COUNT(*) AS count ${base} GROUP BY v.id ORDER BY total DESC`).all(...args),
      by_type: db.prepare(`SELECT t.name AS label, ROUND(SUM(m.cost), 2) AS total, COUNT(*) AS count ${base} GROUP BY t.id ORDER BY total DESC`).all(...args),
      by_month: db.prepare(`SELECT substr(m.date, 1, 7) AS label, ROUND(SUM(m.cost), 2) AS total, COUNT(*) AS count ${base} GROUP BY label ORDER BY label`).all(...args),
    });
  });

  return { schedules, reminders, dashboard, reports };
}

module.exports = { rotasInsights, calcularLembretes };
