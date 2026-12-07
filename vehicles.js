'use strict';
const express = require('express');
const { HttpError, exigirTexto, exigirInteiro } = require('./util');

/** Rotas de veículos (RF02, RF03 e RF09). Cada usuário só acessa os próprios veículos. */
function rotasVeiculos(db, apagarArquivos) {
  const r = express.Router();
  const anoMax = () => new Date().getFullYear() + 1;

  const dados = (b) => ({
    brand: exigirTexto(b.brand, 'a marca'),
    model: exigirTexto(b.model, 'o modelo'),
    year: exigirInteiro(b.year, 'O ano', { min: 1900, max: anoMax() }),
    plate: exigirTexto(b.plate, 'a placa').toUpperCase(),
  });
  const doUsuario = (req) => {
    const v = db.prepare('SELECT * FROM vehicles WHERE id = ? AND user_id = ?').get(req.params.id, req.userId);
    if (!v) throw new HttpError(404, 'Veículo não encontrado.');
    return v;
  };
  const placaEmUso = (userId, plate, ignorarId = 0) =>
    db.prepare('SELECT 1 FROM vehicles WHERE user_id = ? AND plate = ? AND id <> ?').get(userId, plate, ignorarId);

  r.get('/', (req, res) => {
    res.json(db.prepare('SELECT * FROM vehicles WHERE user_id = ? ORDER BY brand, model').all(req.userId));
  });

  r.post('/', (req, res) => {
    const d = dados(req.body);
    const km = exigirInteiro(req.body.mileage ?? 0, 'A quilometragem', { min: 0 });
    if (placaEmUso(req.userId, d.plate)) throw new HttpError(409, 'Você já cadastrou um veículo com essa placa.');
    const info = db.prepare('INSERT INTO vehicles (user_id, brand, model, year, plate, mileage) VALUES (?, ?, ?, ?, ?, ?)')
      .run(req.userId, d.brand, d.model, d.year, d.plate, km);
    res.status(201).json(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(info.lastInsertRowid));
  });

  r.get('/:id', (req, res) => res.json(doUsuario(req)));

  r.put('/:id', (req, res) => {
    const v = doUsuario(req);
    const d = dados(req.body);
    if (placaEmUso(req.userId, d.plate, v.id)) throw new HttpError(409, 'Você já cadastrou um veículo com essa placa.');
    db.prepare('UPDATE vehicles SET brand = ?, model = ?, year = ?, plate = ? WHERE id = ?')
      .run(d.brand, d.model, d.year, d.plate, v.id);
    res.json(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(v.id));
  });

  r.patch('/:id/mileage', (req, res) => {
    const v = doUsuario(req);
    const km = exigirInteiro(req.body.mileage, 'A quilometragem', { min: 0 });
    if (km < v.mileage) throw new HttpError(400, `A nova quilometragem não pode ser menor que a atual (${v.mileage} km).`);
    db.prepare('UPDATE vehicles SET mileage = ? WHERE id = ?').run(km, v.id);
    res.json(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(v.id));
  });

  r.delete('/:id', (req, res) => {
    const v = doUsuario(req);
    const arquivos = db.prepare(`SELECT a.stored_name FROM attachments a
      JOIN maintenances m ON m.id = a.maintenance_id WHERE m.vehicle_id = ?`).all(v.id);
    db.prepare('DELETE FROM vehicles WHERE id = ?').run(v.id); // cascata: manutenções, anexos e programações
    apagarArquivos(arquivos.map((a) => a.stored_name));
    res.status(204).end();
  });

  return r;
}

module.exports = { rotasVeiculos };
