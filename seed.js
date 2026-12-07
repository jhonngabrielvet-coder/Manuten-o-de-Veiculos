'use strict';
/**
 * Cria dados de demonstração para a apresentação.
 * Uso: npm run seed   (login: demo@manutveiculos.com / senha: demo123)
 */
const bcrypt = require('bcryptjs');
const config = require('./config');
const { abrirBanco } = require('./db');
const { hoje, somarDias } = require('./util');

const EMAIL_DEMO = 'demo@manutveiculos.com';

/** Insere o usuário de demonstração com veículos, manutenções e programações. Retorna false se já existir. */
function semear(db) {
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(EMAIL_DEMO)) return false;
  const tipo = (nome) => db.prepare('SELECT id FROM maintenance_types WHERE user_id IS NULL AND name = ?').get(nome).id;
  const h = hoje();

  db.transaction(() => {
    const userId = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run('Usuário Demonstração', EMAIL_DEMO, bcrypt.hashSync('demo123', 10)).lastInsertRowid;
    const veiculo = db.prepare('INSERT INTO vehicles (user_id, brand, model, year, plate, mileage) VALUES (?, ?, ?, ?, ?, ?)');
    const civic = veiculo.run(userId, 'Honda', 'Civic', 2012, 'ABC1D23', 85400).lastInsertRowid;
    const uno = veiculo.run(userId, 'Fiat', 'Uno', 2015, 'XYZ9K88', 62100).lastInsertRowid;

    const manut = db.prepare('INSERT INTO maintenances (vehicle_id, type_id, date, mileage, cost, workshop, notes) VALUES (?, ?, ?, ?, ?, ?, ?)');
    manut.run(civic, tipo('Troca de óleo'), somarDias(h, -150), 80200, 280, 'Auto Center Goiânia', 'Óleo sintético 5W30');
    manut.run(civic, tipo('Freios'), somarDias(h, -75), 83100, 420, 'Auto Center Goiânia', 'Pastilhas dianteiras');
    manut.run(civic, tipo('Revisão geral'), somarDias(h, -12), 85100, 650, 'Honda Autorizada', 'Revisão dos 85 mil km');
    manut.run(uno, tipo('Pneus'), somarDias(h, -40), 58900, 1200, 'Pneu Forte', 'Quatro pneus novos');
    manut.run(uno, tipo('Bateria'), somarDias(h, -5), 62000, 390, 'Auto Elétrica Central', null);

    const prog = db.prepare('INSERT INTO schedules (vehicle_id, type_id, due_date, due_mileage) VALUES (?, ?, ?, ?)');
    prog.run(civic, tipo('Troca de óleo'), somarDias(h, 20), 90200);   // próxima por data
    prog.run(uno, tipo('Freios'), somarDias(h, -5), null);             // vencida por data
    prog.run(uno, tipo('Troca de óleo'), null, 63000);                 // próxima por km (faltam 900)
    prog.run(civic, tipo('Pneus'), somarDias(h, 200), 120000);         // distante, sem lembrete
  })();
  return true;
}

module.exports = { semear, EMAIL_DEMO };

if (require.main === module) {
  const db = abrirBanco(config.arquivoBanco);
  console.log(semear(db) ? `Dados de demonstração criados. Login: ${EMAIL_DEMO} / senha: demo123` : 'Os dados de demonstração já existem.');
  db.close();
}
