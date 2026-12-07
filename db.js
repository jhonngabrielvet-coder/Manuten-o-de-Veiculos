'use strict';
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const TIPOS_PADRAO = [
  ['Troca de óleo', 'Óleo e filtro do motor', 10000, 12],
  ['Pneus', 'Troca ou rodízio de pneus', 40000, 36],
  ['Freios', 'Pastilhas, discos e fluido', 30000, 24],
  ['Revisão geral', 'Revisão preventiva', 10000, 12],
  ['Bateria', 'Verificação ou troca da bateria', 0, 36],
];

/**
 * Abre (ou cria) o banco SQLite, aplica o esquema e cadastra os tipos padrão.
 * @param {string} arquivo caminho do arquivo .db, ou ':memory:' para testes
 */
function abrirBanco(arquivo) {
  if (arquivo !== ':memory:') fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const db = new Database(arquivo);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));

  const existe = db.prepare('SELECT COUNT(*) AS n FROM maintenance_types WHERE user_id IS NULL').get().n;
  if (!existe) {
    const ins = db.prepare('INSERT INTO maintenance_types (user_id, name, description, interval_km, interval_months) VALUES (NULL, ?, ?, ?, ?)');
    db.transaction(() => TIPOS_PADRAO.forEach((t) => ins.run(...t)))();
  }
  return db;
}

module.exports = { abrirBanco };
