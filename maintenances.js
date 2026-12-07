'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { HttpError, exigirData, exigirTexto, exigirInteiro, exigirNumero } = require('./util');

const PERMITIDOS = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

/**
 * Rotas de manutenções realizadas (RF04, RF05, RF10) e de comprovantes (RF12).
 * Cada usuário só enxerga manutenções dos próprios veículos.
 */
function rotasManutencoes(db, pastaUploads) {
  const r = express.Router();

  const upload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => cb(null, pastaUploads),
      filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) =>
      PERMITIDOS[path.extname(file.originalname).toLowerCase()]
        ? cb(null, true)
        : cb(new HttpError(400, 'Envie um arquivo PDF, PNG ou JPG.')),
  });

  const veiculoDoUsuario = (userId, id) => {
    const v = db.prepare('SELECT * FROM vehicles WHERE id = ? AND user_id = ?').get(id, userId);
    if (!v) throw new HttpError(404, 'Veículo não encontrado.');
    return v;
  };
  const tipoDoUsuario = (userId, id) => {
    const t = db.prepare('SELECT * FROM maintenance_types WHERE id = ? AND (user_id IS NULL OR user_id = ?)').get(id, userId);
    if (!t) throw new HttpError(404, 'Tipo de manutenção não encontrado.');
    return t;
  };
  const doUsuario = (userId, id) => {
    const m = db.prepare(`SELECT m.* FROM maintenances m JOIN vehicles v ON v.id = m.vehicle_id
      WHERE m.id = ? AND v.user_id = ?`).get(id, userId);
    if (!m) throw new HttpError(404, 'Manutenção não encontrada.');
    return m;
  };
  const dados = (b) => ({
    date: exigirData(b.date, 'a data'),
    mileage: exigirInteiro(b.mileage, 'A quilometragem', { min: 0 }),
    cost: exigirNumero(b.cost ?? 0, 'O valor', { min: 0 }),
    workshop: (b.workshop || '').toString().trim() || null,
    notes: (b.notes || '').toString().trim() || null,
  });
  const detalhe = (id) => {
    const m = db.prepare(`SELECT m.*, v.brand, v.model, v.plate, t.name AS type_name
      FROM maintenances m JOIN vehicles v ON v.id = m.vehicle_id JOIN maintenance_types t ON t.id = m.type_id
      WHERE m.id = ?`).get(id);
    m.attachments = db.prepare('SELECT id, original_name, mime_type, size, created_at FROM attachments WHERE maintenance_id = ?').all(id);
    return m;
  };
  const apagarArquivos = (nomes) => nomes.forEach((n) => fs.rmSync(path.join(pastaUploads, n), { force: true }));

  // Histórico com filtros opcionais (RF10): ?vehicleId=&typeId=&from=&to=
  r.get('/', (req, res) => {
    const { vehicleId, typeId, from, to } = req.query;
    const cond = ['v.user_id = ?'];
    const args = [req.userId];
    if (vehicleId) { cond.push('m.vehicle_id = ?'); args.push(Number(vehicleId)); }
    if (typeId) { cond.push('m.type_id = ?'); args.push(Number(typeId)); }
    if (from) { cond.push('m.date >= ?'); args.push(exigirData(from, 'A data inicial')); }
    if (to) { cond.push('m.date <= ?'); args.push(exigirData(to, 'A data final')); }
    res.json(db.prepare(`SELECT m.*, v.brand, v.model, v.plate, t.name AS type_name,
        (SELECT COUNT(*) FROM attachments a WHERE a.maintenance_id = m.id) AS attachments_count
      FROM maintenances m JOIN vehicles v ON v.id = m.vehicle_id JOIN maintenance_types t ON t.id = m.type_id
      WHERE ${cond.join(' AND ')} ORDER BY m.date DESC, m.id DESC`).all(...args));
  });

  r.post('/', (req, res) => {
    const v = veiculoDoUsuario(req.userId, req.body.vehicleId);
    const t = tipoDoUsuario(req.userId, req.body.typeId);
    const d = dados(req.body);
    const id = db.transaction(() => {
      const info = db.prepare('INSERT INTO maintenances (vehicle_id, type_id, date, mileage, cost, workshop, notes) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(v.id, t.id, d.date, d.mileage, d.cost, d.workshop, d.notes);
      if (d.mileage > v.mileage) db.prepare('UPDATE vehicles SET mileage = ? WHERE id = ?').run(d.mileage, v.id);
      // Uma manutenção do mesmo tipo conclui a programação pendente do veículo.
      db.prepare("UPDATE schedules SET status = 'CONCLUIDA' WHERE vehicle_id = ? AND type_id = ? AND status = 'PENDENTE'").run(v.id, t.id);
      return info.lastInsertRowid;
    })();
    res.status(201).json(detalhe(id));
  });

  r.get('/:id', (req, res) => res.json(detalhe(doUsuario(req.userId, req.params.id).id)));

  r.put('/:id', (req, res) => {
    const m = doUsuario(req.userId, req.params.id);
    const t = tipoDoUsuario(req.userId, req.body.typeId ?? m.type_id);
    const d = dados(req.body);
    db.prepare('UPDATE maintenances SET type_id = ?, date = ?, mileage = ?, cost = ?, workshop = ?, notes = ? WHERE id = ?')
      .run(t.id, d.date, d.mileage, d.cost, d.workshop, d.notes, m.id);
    res.json(detalhe(m.id));
  });

  r.delete('/:id', (req, res) => {
    const m = doUsuario(req.userId, req.params.id);
    const arquivos = db.prepare('SELECT stored_name FROM attachments WHERE maintenance_id = ?').all(m.id);
    db.prepare('DELETE FROM maintenances WHERE id = ?').run(m.id);
    apagarArquivos(arquivos.map((a) => a.stored_name));
    res.status(204).end();
  });

  // Comprovantes (RF12)
  r.post('/:id/attachments', (req, res, next) => {
    try { doUsuario(req.userId, req.params.id); } catch (e) { return next(e); }
    upload.single('file')(req, res, (err) => {
      if (err) return next(err);
      if (!req.file) return next(new HttpError(400, 'Selecione um arquivo.'));
      const info = db.prepare('INSERT INTO attachments (maintenance_id, original_name, stored_name, mime_type, size) VALUES (?, ?, ?, ?, ?)')
        .run(req.params.id, req.file.originalname, req.file.filename, PERMITIDOS[path.extname(req.file.originalname).toLowerCase()], req.file.size);
      res.status(201).json(db.prepare('SELECT id, original_name, mime_type, size, created_at FROM attachments WHERE id = ?').get(info.lastInsertRowid));
    });
  });

  const anexoDoUsuario = (req) => {
    const a = db.prepare(`SELECT a.* FROM attachments a
      JOIN maintenances m ON m.id = a.maintenance_id JOIN vehicles v ON v.id = m.vehicle_id
      WHERE a.id = ? AND v.user_id = ?`).get(req.params.attId, req.userId);
    if (!a) throw new HttpError(404, 'Comprovante não encontrado.');
    return a;
  };
  r.get('/:id/attachments/:attId', (req, res) => {
    const a = anexoDoUsuario(req);
    res.download(path.join(pastaUploads, a.stored_name), a.original_name);
  });
  r.delete('/:id/attachments/:attId', (req, res) => {
    const a = anexoDoUsuario(req);
    db.prepare('DELETE FROM attachments WHERE id = ?').run(a.id);
    apagarArquivos([a.stored_name]);
    res.status(204).end();
  });

  return { router: r, apagarArquivos };
}

module.exports = { rotasManutencoes };
