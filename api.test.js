'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { abrirBanco } = require('../src/db');
const { criarApp } = require('../src/app');
const { hoje, somarDias } = require('../src/util');

let servidor, base, pasta, db;

before(async () => {
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'uploads-'));
  db = abrirBanco(':memory:');
  servidor = criarApp({ db, jwtSecret: 'segredo-de-teste', pastaUploads: pasta }).listen(0);
  await new Promise((ok) => servidor.once('listening', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => { servidor.close(); db.close(); fs.rmSync(pasta, { recursive: true, force: true }); });

async function chamar(metodo, rota, corpo, token) {
  const opcoes = { method: metodo, headers: {} };
  if (token) opcoes.headers.Authorization = `Bearer ${token}`;
  if (corpo instanceof FormData) opcoes.body = corpo;
  else if (corpo !== undefined) { opcoes.headers['Content-Type'] = 'application/json'; opcoes.body = JSON.stringify(corpo); }
  const r = await fetch(base + rota, opcoes);
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* resposta sem JSON */ }
  return { status: r.status, json, texto, headers: r.headers };
}
let contador = 0;
async function novoUsuario() {
  contador += 1;
  const r = await chamar('POST', '/api/auth/register', { name: `Usuário ${contador}`, email: `u${contador}@email.com`, password: '123456' });
  return r.json.token;
}
async function novoVeiculo(token, extra = {}) {
  contador += 1;
  const r = await chamar('POST', '/api/vehicles', { brand: 'Honda', model: 'Civic', year: 2012, plate: `abc${contador}d23`, mileage: 85000, ...extra }, token);
  return r.json;
}
const registrar = (token, veiculoId, extra = {}) =>
  chamar('POST', '/api/maintenances', { vehicleId: veiculoId, typeId: 1, date: hoje(), mileage: 86000, cost: 180.5, workshop: 'Auto Center', ...extra }, token);

// ------------------------------------------------------------ autenticação (RF01)
test('cadastra usuário e devolve token', async () => {
  const r = await chamar('POST', '/api/auth/register', { name: 'Ana', email: 'ana@email.com', password: '123456' });
  assert.equal(r.status, 201);
  assert.ok(r.json.token);
  assert.equal(r.json.user.email, 'ana@email.com');
  assert.equal(r.json.user.password_hash, undefined);
});

test('guarda a senha como hash, nunca em texto puro', () => {
  const u = db.prepare("SELECT password_hash FROM users WHERE email = 'ana@email.com'").get();
  assert.notEqual(u.password_hash, '123456');
  assert.match(u.password_hash, /^\$2[aby]\$/);
});

test('rejeita cadastro inválido ou duplicado', async () => {
  assert.equal((await chamar('POST', '/api/auth/register', { name: '', email: 'a@b.com', password: '123456' })).status, 400);
  assert.equal((await chamar('POST', '/api/auth/register', { name: 'X', email: 'sem-arroba', password: '123456' })).status, 400);
  assert.equal((await chamar('POST', '/api/auth/register', { name: 'X', email: 'x@b.com', password: '123' })).status, 400);
  assert.equal((await chamar('POST', '/api/auth/register', { name: 'Ana', email: 'ANA@email.com', password: '123456' })).status, 409);
});

test('login com credenciais corretas e erradas', async () => {
  assert.equal((await chamar('POST', '/api/auth/login', { email: 'ANA@email.com', password: '123456' })).status, 200);
  assert.equal((await chamar('POST', '/api/auth/login', { email: 'ana@email.com', password: 'errada' })).status, 401);
  assert.equal((await chamar('POST', '/api/auth/login', { email: 'nao@existe.com', password: '123456' })).status, 401);
});

test('rotas protegidas exigem token válido', async () => {
  assert.equal((await chamar('GET', '/api/vehicles')).status, 401);
  assert.equal((await chamar('GET', '/api/vehicles', undefined, 'token-falso')).status, 401);
  assert.equal((await chamar('GET', '/api/rota-inexistente')).status, 404);
  assert.equal((await chamar('GET', '/api/health')).json.status, 'ok');
});

// ------------------------------------------------------------ veículos (RF02, RF03, RF09)
test('cadastra, lista, edita e exclui veículo', async () => {
  const t = await novoUsuario();
  const v = await novoVeiculo(t);
  assert.match(v.plate, /^ABC\d+D23$/);
  assert.equal((await chamar('GET', '/api/vehicles', undefined, t)).json.length, 1);
  const ed = await chamar('PUT', `/api/vehicles/${v.id}`, { brand: 'Fiat', model: 'Uno', year: 2015, plate: 'xyz9k88' }, t);
  assert.equal(ed.json.brand, 'Fiat');
  assert.equal(ed.json.plate, 'XYZ9K88');
  assert.equal(ed.json.mileage, 85000);
  assert.equal((await chamar('DELETE', `/api/vehicles/${v.id}`, undefined, t)).status, 204);
  assert.equal((await chamar('GET', `/api/vehicles/${v.id}`, undefined, t)).status, 404);
});

test('valida os dados do veículo e a placa repetida', async () => {
  const t = await novoUsuario();
  const ok = { brand: 'Honda', model: 'Civic', year: 2012, plate: 'AAA1A11', mileage: 0 };
  for (const ruim of [{ brand: '' }, { model: ' ' }, { year: 1800 }, { year: 3000 }, { plate: '' }, { mileage: -5 }]) {
    assert.equal((await chamar('POST', '/api/vehicles', { ...ok, ...ruim }, t)).status, 400, JSON.stringify(ruim));
  }
  assert.equal((await chamar('POST', '/api/vehicles', ok, t)).status, 201);
  assert.equal((await chamar('POST', '/api/vehicles', { ...ok, plate: 'aaa1a11' }, t)).status, 409);
});

test('atualiza a quilometragem mas não permite diminuir', async () => {
  const t = await novoUsuario();
  const v = await novoVeiculo(t);
  assert.equal((await chamar('PATCH', `/api/vehicles/${v.id}/mileage`, { mileage: 86000 }, t)).json.mileage, 86000);
  assert.equal((await chamar('PATCH', `/api/vehicles/${v.id}/mileage`, { mileage: 80000 }, t)).status, 400);
});

test('um usuário não enxerga nem altera veículos de outro (isolamento)', async () => {
  const dono = await novoUsuario();
  const outro = await novoUsuario();
  const v = await novoVeiculo(dono);
  assert.equal((await chamar('GET', '/api/vehicles', undefined, outro)).json.length, 0);
  assert.equal((await chamar('GET', `/api/vehicles/${v.id}`, undefined, outro)).status, 404);
  assert.equal((await chamar('PUT', `/api/vehicles/${v.id}`, { brand: 'X', model: 'Y', year: 2000, plate: 'ZZZ' }, outro)).status, 404);
  assert.equal((await chamar('DELETE', `/api/vehicles/${v.id}`, undefined, outro)).status, 404);
  assert.equal((await registrar(outro, v.id)).status, 404);
});

// ------------------------------------------------------------ tipos (RF06)
test('lista tipos padrão e cria, usa e exclui tipo próprio', async () => {
  const t = await novoUsuario();
  const outro = await novoUsuario();
  const lista = (await chamar('GET', '/api/types', undefined, t)).json;
  assert.equal(lista.filter((x) => x.is_default).length, 5);
  const novo = await chamar('POST', '/api/types', { name: 'Alinhamento', interval_km: 10000, interval_months: 6 }, t);
  assert.equal(novo.status, 201);
  assert.equal((await chamar('GET', '/api/types', undefined, outro)).json.some((x) => x.name === 'Alinhamento'), false);
  assert.equal((await chamar('POST', '/api/types', { name: ' ' }, t)).status, 400);
  assert.equal((await chamar('DELETE', `/api/types/${novo.json.id}`, undefined, outro)).status, 404);
  assert.equal((await chamar('DELETE', '/api/types/1', undefined, t)).status, 403);
  const v = await novoVeiculo(t);
  await registrar(t, v.id, { typeId: novo.json.id });
  assert.equal((await chamar('DELETE', `/api/types/${novo.json.id}`, undefined, t)).status, 409);
  const livre = await chamar('POST', '/api/types', { name: 'Vidros' }, t);
  assert.equal((await chamar('DELETE', `/api/types/${livre.json.id}`, undefined, t)).status, 204);
});

// ------------------------------------------------------------ manutenções (RF04, RF05, RF10)
test('registra manutenção e atualiza a quilometragem do veículo', async () => {
  const t = await novoUsuario();
  const v = await novoVeiculo(t);
  const r = await registrar(t, v.id);
  assert.equal(r.status, 201);
  assert.equal(r.json.cost, 180.5);
  assert.equal(r.json.type_name, 'Troca de óleo');
  assert.equal((await chamar('GET', `/api/vehicles/${v.id}`, undefined, t)).json.mileage, 86000);
  await registrar(t, v.id, { mileage: 80000 }); // km menor não reduz o veículo
  assert.equal((await chamar('GET', `/api/vehicles/${v.id}`, undefined, t)).json.mileage, 86000);
});

test('valida os dados da manutenção', async () => {
  const t = await novoUsuario();
  const v = await novoVeiculo(t);
  for (const ruim of [{ date: '' }, { date: '31/12/2026' }, { date: '2026-02-30' }, { mileage: -1 }, { cost: -10 }, { cost: 'abc' }, { typeId: 999 }]) {
    const r = await registrar(t, v.id, ruim);
    assert.ok([400, 404].includes(r.status), JSON.stringify(ruim) + ' -> ' + r.status);
  }
});

test('histórico vem do mais recente ao mais antigo e aceita filtros', async () => {
  const t = await novoUsuario();
  const v1 = await novoVeiculo(t);
  const v2 = await novoVeiculo(t, { brand: 'Fiat', model: 'Uno' });
  await registrar(t, v1.id, { date: '2026-01-10', typeId: 1, cost: 100 });
  await registrar(t, v1.id, { date: '2026-03-05', typeId: 3, cost: 200 });
  await registrar(t, v1.id, { date: '2026-02-01', typeId: 1, cost: 150 });
  await registrar(t, v2.id, { date: '2026-02-10', typeId: 2, cost: 300 });
  const todos = (await chamar('GET', '/api/maintenances', undefined, t)).json;
  assert.deepEqual(todos.map((m) => m.date), ['2026-03-05', '2026-02-10', '2026-02-01', '2026-01-10']);
  assert.equal((await chamar('GET', `/api/maintenances?vehicleId=${v2.id}`, undefined, t)).json.length, 1);
  assert.equal((await chamar('GET', '/api/maintenances?typeId=1', undefined, t)).json.length, 2);
  assert.equal((await chamar('GET', '/api/maintenances?from=2026-02-01&to=2026-03-05', undefined, t)).json.length, 3);
  assert.equal((await chamar('GET', '/api/maintenances?from=2026-03-01', undefined, t)).json.length, 1);
  assert.equal((await chamar('GET', '/api/maintenances?to=2026-01-31', undefined, t)).json.length, 1);
  assert.equal((await chamar('GET', '/api/maintenances?from=data-ruim', undefined, t)).status, 400);
});

test('edita e exclui manutenção, respeitando o dono', async () => {
  const t = await novoUsuario();
  const outro = await novoUsuario();
  const v = await novoVeiculo(t);
  const m = (await registrar(t, v.id)).json;
  const ed = await chamar('PUT', `/api/maintenances/${m.id}`, { typeId: 3, date: '2026-01-12', mileage: 81000, cost: 250, workshop: 'Outra', notes: 'ok' }, t);
  assert.equal(ed.json.type_name, 'Freios');
  assert.equal(ed.json.cost, 250);
  assert.equal((await chamar('PUT', `/api/maintenances/${m.id}`, { date: '2026-01-12', mileage: 1, cost: -5 }, t)).status, 400);
  assert.equal((await chamar('GET', `/api/maintenances/${m.id}`, undefined, outro)).status, 404);
  assert.equal((await chamar('DELETE', `/api/maintenances/${m.id}`, undefined, outro)).status, 404);
  assert.equal((await chamar('DELETE', `/api/maintenances/${m.id}`, undefined, t)).status, 204);
  assert.equal((await chamar('GET', `/api/maintenances/${m.id}`, undefined, t)).status, 404);
});

// ------------------------------------------------------------ comprovantes (RF12)
function formulario(nome, conteudo, tipo) {
  const f = new FormData();
  f.append('file', new Blob([conteudo], { type: tipo }), nome);
  return f;
}

test('anexa, baixa e remove comprovante', async () => {
  const t = await novoUsuario();
  const outro = await novoUsuario();
  const v = await novoVeiculo(t);
  const m = (await registrar(t, v.id)).json;
  const up = await chamar('POST', `/api/maintenances/${m.id}/attachments`, formulario('nota.pdf', '%PDF-1.4 teste', 'application/pdf'), t);
  assert.equal(up.status, 201);
  assert.equal(up.json.original_name, 'nota.pdf');
  assert.equal(fs.readdirSync(pasta).length >= 1, true);
  assert.equal((await chamar('GET', `/api/maintenances/${m.id}`, undefined, t)).json.attachments.length, 1);
  const baixa = await chamar('GET', `/api/maintenances/${m.id}/attachments/${up.json.id}`, undefined, t);
  assert.equal(baixa.status, 200);
  assert.equal(baixa.texto, '%PDF-1.4 teste');
  assert.equal((await chamar('GET', `/api/maintenances/${m.id}/attachments/${up.json.id}`, undefined, outro)).status, 404);
  assert.equal((await chamar('DELETE', `/api/maintenances/${m.id}/attachments/${up.json.id}`, undefined, t)).status, 204);
  assert.equal((await chamar('GET', `/api/maintenances/${m.id}`, undefined, t)).json.attachments.length, 0);
});

test('rejeita comprovante inválido, grande demais ou de manutenção alheia', async () => {
  const t = await novoUsuario();
  const outro = await novoUsuario();
  const v = await novoVeiculo(t);
  const m = (await registrar(t, v.id)).json;
  assert.equal((await chamar('POST', `/api/maintenances/${m.id}/attachments`, formulario('virus.exe', 'x', 'application/octet-stream'), t)).status, 400);
  assert.equal((await chamar('POST', `/api/maintenances/${m.id}/attachments`, formulario('grande.pdf', Buffer.alloc(5 * 1024 * 1024 + 10), 'application/pdf'), t)).status, 400);
  assert.equal((await chamar('POST', `/api/maintenances/${m.id}/attachments`, new FormData(), t)).status, 400);
  assert.equal((await chamar('POST', `/api/maintenances/${m.id}/attachments`, formulario('nota.pdf', 'x', 'application/pdf'), outro)).status, 404);
});

test('excluir veículo apaga manutenções, programações e arquivos em cascata', async () => {
  const t = await novoUsuario();
  const v = await novoVeiculo(t);
  const m = (await registrar(t, v.id)).json;
  await chamar('POST', `/api/maintenances/${m.id}/attachments`, formulario('nota.png', 'png', 'image/png'), t);
  await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 2, dueDate: hoje() }, t);
  const arquivo = db.prepare('SELECT stored_name FROM attachments WHERE maintenance_id = ?').get(m.id).stored_name;
  assert.equal(fs.existsSync(path.join(pasta, arquivo)), true);
  assert.equal((await chamar('DELETE', `/api/vehicles/${v.id}`, undefined, t)).status, 204);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM maintenances WHERE vehicle_id = ?').get(v.id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schedules WHERE vehicle_id = ?').get(v.id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM attachments WHERE maintenance_id = ?').get(m.id).n, 0);
  assert.equal(fs.existsSync(path.join(pasta, arquivo)), false);
});

// ------------------------------------------------------------ programação e lembretes (RF07, RF08)
test('programa manutenção e valida os dados', async () => {
  const t = await novoUsuario();
  const v = await novoVeiculo(t);
  assert.equal((await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 1, dueDate: somarDias(hoje(), 5) }, t)).status, 201);
  assert.equal((await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 1 }, t)).status, 400);
  assert.equal((await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 99, dueMileage: 90000 }, t)).status, 404);
  assert.equal((await chamar('POST', '/api/schedules', { vehicleId: 999, typeId: 1, dueMileage: 90000 }, t)).status, 404);
  assert.equal((await chamar('GET', '/api/schedules', undefined, t)).json.length, 1);
});

test('gera lembretes vencidos e próximos, vencidos primeiro', async () => {
  const t = await novoUsuario();
  const v = await novoVeiculo(t); // 85.000 km
  await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 1, dueDate: somarDias(hoje(), 10) }, t);   // próxima por data
  await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 2, dueDate: somarDias(hoje(), -1) }, t);   // vencida por data
  await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 3, dueMileage: 85500 }, t);                // próxima por km
  await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 4, dueMileage: 84000 }, t);                // vencida por km
  await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 5, dueDate: somarDias(hoje(), 90), dueMileage: 99000 }, t); // distante
  const l = (await chamar('GET', '/api/reminders', undefined, t)).json;
  assert.equal(l.length, 4);
  assert.deepEqual(l.map((x) => x.status), ['VENCIDA', 'VENCIDA', 'PROXIMA', 'PROXIMA']);
});

test('registrar a manutenção conclui a programação e some o lembrete', async () => {
  const t = await novoUsuario();
  const v = await novoVeiculo(t);
  await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 1, dueDate: somarDias(hoje(), -2) }, t);
  assert.equal((await chamar('GET', '/api/reminders', undefined, t)).json.length, 1);
  await registrar(t, v.id, { typeId: 1 });
  assert.equal((await chamar('GET', '/api/reminders', undefined, t)).json.length, 0);
  assert.equal((await chamar('GET', '/api/schedules', undefined, t)).json.length, 0);
  assert.equal((await chamar('GET', '/api/schedules?status=all', undefined, t)).json[0].status, 'CONCLUIDA');
});

test('lembretes e programações são isolados por usuário e programação pode ser removida', async () => {
  const t = await novoUsuario();
  const outro = await novoUsuario();
  const v = await novoVeiculo(t);
  const s = (await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 1, dueDate: somarDias(hoje(), -1) }, t)).json;
  assert.equal((await chamar('GET', '/api/reminders', undefined, outro)).json.length, 0);
  assert.equal((await chamar('DELETE', `/api/schedules/${s.id}`, undefined, outro)).status, 404);
  assert.equal((await chamar('DELETE', `/api/schedules/${s.id}`, undefined, t)).status, 204);
});

// ------------------------------------------------------------ painel e relatório (RF11)
test('painel resume veículos, lembretes e gasto do mês', async () => {
  const t = await novoUsuario();
  const v = await novoVeiculo(t);
  await registrar(t, v.id, { cost: 100, date: hoje() });
  await chamar('POST', '/api/schedules', { vehicleId: v.id, typeId: 2, dueDate: somarDias(hoje(), -1) }, t);
  const d = (await chamar('GET', '/api/dashboard', undefined, t)).json;
  assert.equal(d.vehicles, 1);
  assert.equal(d.overdue, 1);
  assert.equal(d.spent_month, 100);
  assert.equal(d.recent.length, 1);
});

test('relatório de gastos soma por veículo, tipo e mês, respeitando o período', async () => {
  const t = await novoUsuario();
  const civic = await novoVeiculo(t);
  const uno = await novoVeiculo(t, { brand: 'Fiat', model: 'Uno' });
  await registrar(t, civic.id, { date: '2026-10-10', typeId: 1, cost: 400 });
  await registrar(t, civic.id, { date: '2026-11-16', typeId: 3, cost: 180.5 });
  await registrar(t, uno.id, { date: '2026-11-02', typeId: 2, cost: 300 });
  const tudo = (await chamar('GET', '/api/reports/expenses', undefined, t)).json;
  assert.equal(tudo.total, 880.5);
  assert.equal(tudo.count, 3);
  assert.equal(tudo.by_vehicle.length, 2);
  assert.equal(tudo.by_vehicle[0].total, 580.5);
  assert.deepEqual(tudo.by_month.map((m) => m.label), ['2026-10', '2026-11']);
  const nov = (await chamar('GET', '/api/reports/expenses?from=2026-11-01&to=2026-11-30', undefined, t)).json;
  assert.equal(nov.total, 480.5);
  const vazio = (await chamar('GET', '/api/reports/expenses', undefined, await novoUsuario())).json;
  assert.equal(vazio.total, 0);
  assert.deepEqual(vazio.by_vehicle, []);
});

test('o corpo inválido da requisição retorna 400', async () => {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{ruim' });
  assert.equal(r.status, 400);
});
