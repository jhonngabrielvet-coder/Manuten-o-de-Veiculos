'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { abrirBanco } = require('../src/db');
const { semear } = require('../src/seed');
const { calcularLembretes } = require('../src/insights');

test('os dados de demonstração são criados uma única vez e geram lembretes', () => {
  const db = abrirBanco(':memory:');
  assert.equal(semear(db), true);
  assert.equal(semear(db), false);
  const userId = db.prepare("SELECT id FROM users WHERE email = 'demo@manutveiculos.com'").get().id;
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM vehicles WHERE user_id = ?').get(userId).n, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM maintenances').get().n, 5);
  const l = calcularLembretes(db, userId);
  assert.deepEqual(l.map((x) => x.status), ['VENCIDA', 'PROXIMA', 'PROXIMA']);
  db.close();
});

test('o banco aplica o esquema, os tipos padrão e as regras de integridade', () => {
  const db = abrirBanco(':memory:');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM maintenance_types WHERE user_id IS NULL').get().n, 5);
  assert.throws(() => db.prepare("INSERT INTO vehicles (user_id, brand, model, year, plate) VALUES (999, 'a', 'b', 2000, 'c')").run(), /FOREIGN KEY/);
  assert.throws(() => db.prepare("INSERT INTO users (name, email, password_hash) VALUES ('a', 'a@a.com', 'x'), ('b', 'A@A.COM', 'y')").run(), /UNIQUE/);
  db.close();
});
