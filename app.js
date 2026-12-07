'use strict';
/* ManutVeículos - frontend (JavaScript puro). Conversa com a API REST em /api. */

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n || 0);
const km = (n) => new Intl.NumberFormat('pt-BR').format(n || 0) + ' km';
const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '-');
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const mesBR = (ym) => { const [a, m] = ym.split('-'); return `${m}/${a}`; };
const nomeVeiculo = (v) => `${v.brand} ${v.model} (${v.plate})`;

const estado = { token: localStorage.getItem('mv_token'), user: JSON.parse(localStorage.getItem('mv_user') || 'null') };

// ---------------------------------------------------------------- API
async function api(rota, { metodo = 'GET', corpo, form } = {}) {
  const opcoes = { method: metodo, headers: {} };
  if (estado.token) opcoes.headers.Authorization = `Bearer ${estado.token}`;
  if (form) opcoes.body = form;
  else if (corpo !== undefined) { opcoes.headers['Content-Type'] = 'application/json'; opcoes.body = JSON.stringify(corpo); }
  const r = await fetch('/api' + rota, opcoes);
  if (r.status === 204) return null;
  const tipo = r.headers.get('content-type') || '';
  const dados = tipo.includes('json') ? await r.json() : await r.blob();
  if (!r.ok) {
    if (r.status === 401 && estado.token) sair(true);
    throw new Error((dados && dados.error) || 'Erro inesperado.');
  }
  return dados;
}

function toast(msg, erro = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (erro ? ' error' : '');
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 4000);
}

// ---------------------------------------------------------------- autenticação
function entrar(resp) {
  estado.token = resp.token; estado.user = resp.user;
  localStorage.setItem('mv_token', resp.token);
  localStorage.setItem('mv_user', JSON.stringify(resp.user));
  mostrarApp();
}
function sair(expirou = false) {
  estado.token = null; estado.user = null;
  localStorage.removeItem('mv_token'); localStorage.removeItem('mv_user');
  $('#app').hidden = true; $('#auth').hidden = false;
  $('.tab[data-tab=login]').click(); // volta para a aba "Entrar"
  if (expirou) toast('Sua sessão expirou. Entre novamente.', true);
}

$$('.tab').forEach((t) => t.addEventListener('click', () => {
  $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
  $('#form-login').hidden = t.dataset.tab !== 'login';
  $('#form-register').hidden = t.dataset.tab !== 'register';
}));

function ligarFormAuth(form, rota) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const erro = $('.form-error', form); erro.textContent = '';
    try { entrar(await api(rota, { metodo: 'POST', corpo: Object.fromEntries(new FormData(form)) })); form.reset(); }
    catch (err) { erro.textContent = err.message; }
  });
}
ligarFormAuth($('#form-login'), '/auth/login');
ligarFormAuth($('#form-register'), '/auth/register');
$('#btn-logout').addEventListener('click', () => sair());

// ---------------------------------------------------------------- modal
function abrirModal(titulo, corpoHtml, aoEnviar) {
  const dlg = $('#modal');
  dlg.innerHTML = `<div class="modal-head"><h2>${esc(titulo)}</h2><button class="btn ghost small" type="button" data-fechar>Fechar</button></div>
    <div class="modal-body">${corpoHtml}</div>`;
  $('[data-fechar]', dlg).onclick = () => dlg.close();
  const form = $('form', dlg);
  if (form && aoEnviar) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const erro = $('.form-error', form); if (erro) erro.textContent = '';
      try { await aoEnviar(Object.fromEntries(new FormData(form)), form); }
      catch (err) { if (erro) erro.textContent = err.message; else toast(err.message, true); }
    };
  }
  if (!dlg.open) dlg.showModal();
  return dlg;
}
const fecharModal = () => $('#modal').close();
const opcoes = (lista, rotulo, sel) => lista.map((x) => `<option value="${x.id}" ${String(x.id) === String(sel) ? 'selected' : ''}>${esc(rotulo(x))}</option>`).join('');
const acoesModal = (rotulo = 'Salvar') => `<p class="form-error" role="alert"></p><div class="modal-actions"><button class="btn" type="button" data-fechar2>Cancelar</button><button class="btn primary" type="submit">${rotulo}</button></div>`;
document.addEventListener('click', (e) => { if (e.target.matches('[data-fechar2]')) fecharModal(); });
async function confirmar(texto) { return window.confirm(texto); }

// ---------------------------------------------------------------- navegação
const views = { painel, veiculos, manutencoes, programacao, relatorio, tipos };
async function navegar() {
  const nome = (location.hash || '#painel').slice(1);
  const view = views[nome] || painel;
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === (views[nome] ? nome : 'painel')));
  $('#main').innerHTML = '<p class="muted">Carregando...</p>';
  try { await view(); } catch (err) { $('#main').innerHTML = `<div class="card"><p class="form-error">${esc(err.message)}</p></div>`; }
}
window.addEventListener('hashchange', () => { if (estado.token) navegar(); });
function mostrarApp() {
  $('#auth').hidden = true; $('#app').hidden = false;
  $('#user-name').textContent = estado.user ? estado.user.name : '';
  navegar();
}
const recarregar = () => navegar();
const cabecalho = (titulo, sub, botao = '') => `<div class="page-head"><div><h1>${titulo}</h1><p class="muted">${sub}</p></div>${botao}</div>`;
const vazio = (msg) => `<div class="empty">${msg}</div>`;

// ---------------------------------------------------------------- painel
function itemLembrete(l) {
  const quando = [l.due_date ? 'data: ' + dataBR(l.due_date) : '', l.due_mileage ? 'km: ' + km(l.due_mileage) + ` (atual ${km(l.current_mileage)})` : ''].filter(Boolean).join(' · ');
  return `<li><span class="badge ${l.status === 'VENCIDA' ? 'late' : 'soon'}">${l.status === 'VENCIDA' ? 'Vencida' : 'Próxima'}</span>
    <div class="info"><strong>${esc(l.type_name)}</strong><small>${esc(l.vehicle)} · ${esc(quando)}</small></div></li>`;
}
async function painel() {
  const [d, lembretes, veiculos] = await Promise.all([api('/dashboard'), api('/reminders'), api('/vehicles')]);
  $('#main').innerHTML = `${cabecalho('Painel', `Olá, ${esc(estado.user.name)}! Veja como estão seus veículos.`)}
    <div class="grid-4">
      <div class="stat"><div class="label">Veículos</div><div class="value">${d.vehicles}</div></div>
      <div class="stat"><div class="label">Manutenções vencidas</div><div class="value">${d.overdue}</div></div>
      <div class="stat"><div class="label">Próximas manutenções</div><div class="value">${d.upcoming}</div></div>
      <div class="stat"><div class="label">Gasto no mês</div><div class="value">${brl(d.spent_month)}</div></div>
    </div>
    <div class="grid-2">
      <section class="card"><h2>Lembretes</h2>
        ${lembretes.length ? `<ul class="reminders">${lembretes.map(itemLembrete).join('')}</ul>` : vazio('Nenhuma manutenção vencida ou próxima.')}
      </section>
      <section class="card"><h2>Atualizar quilometragem</h2>
        ${veiculos.length ? `<form id="f-km" class="stack">
          <label>Veículo<select name="id">${opcoes(veiculos, nomeVeiculo)}</select></label>
          <label>Quilometragem atual<input name="mileage" type="number" min="0" required></label>
          <p class="form-error" role="alert"></p><button class="btn primary" type="submit">Salvar</button></form>` : vazio('Cadastre um veículo para começar.')}
      </section>
    </div>
    <section class="card"><h2>Últimas manutenções</h2>
      ${d.recent.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Veículo</th><th>Tipo</th><th class="num">Km</th><th class="num">Valor</th></tr></thead><tbody>
        ${d.recent.map((m) => `<tr><td>${dataBR(m.date)}</td><td>${esc(m.brand)} ${esc(m.model)} (${esc(m.plate)})</td><td>${esc(m.type_name)}</td><td class="num">${km(m.mileage)}</td><td class="num">${brl(m.cost)}</td></tr>`).join('')}
        </tbody></table></div>` : vazio('Nenhuma manutenção registrada ainda.')}
    </section>`;
  const f = $('#f-km');
  if (f) {
    const atual = () => veiculos.find((v) => String(v.id) === f.id.value);
    const sugerir = () => { f.mileage.value = atual().mileage; };
    f.id.addEventListener('change', sugerir); sugerir();
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const erro = $('.form-error', f); erro.textContent = '';
      try { await api(`/vehicles/${f.id.value}/mileage`, { metodo: 'PATCH', corpo: { mileage: f.mileage.value } }); toast('Quilometragem atualizada.'); recarregar(); }
      catch (err) { erro.textContent = err.message; }
    });
  }
}

// ---------------------------------------------------------------- veículos
const formVeiculo = (v = {}) => `<form class="stack">
  <div class="row"><label>Marca<input name="brand" required value="${esc(v.brand)}"></label><label>Modelo<input name="model" required value="${esc(v.model)}"></label></div>
  <div class="row"><label>Ano<input name="year" type="number" min="1900" max="${new Date().getFullYear() + 1}" required value="${esc(v.year)}"></label>
  <label>Placa<input name="plate" required value="${esc(v.plate)}" style="text-transform:uppercase"></label></div>
  ${v.id ? '' : `<label>Quilometragem atual<input name="mileage" type="number" min="0" required value="0"></label>`}
  ${acoesModal()}</form>`;

async function veiculos() {
  const lista = await api('/vehicles');
  $('#main').innerHTML = `${cabecalho('Veículos', 'Cadastre e acompanhe seus veículos.', '<button class="btn primary" data-acao="novo">Novo veículo</button>')}
    ${lista.length ? `<div class="table-wrap"><table><thead><tr><th>Veículo</th><th>Ano</th><th>Placa</th><th class="num">Quilometragem</th><th></th></tr></thead><tbody>
      ${lista.map((v) => `<tr><td><strong>${esc(v.brand)} ${esc(v.model)}</strong></td><td>${v.year}</td><td>${esc(v.plate)}</td><td class="num">${km(v.mileage)}</td>
        <td class="actions"><button class="btn small" data-acao="km" data-id="${v.id}">Atualizar km</button> <button class="btn small" data-acao="editar" data-id="${v.id}">Editar</button> <button class="btn small danger" data-acao="excluir" data-id="${v.id}">Excluir</button></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card">${vazio('Nenhum veículo cadastrado. Clique em "Novo veículo".')}</div>`}`;
  $('#main').onclick = async (e) => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    const v = lista.find((x) => String(x.id) === b.dataset.id);
    if (b.dataset.acao === 'novo') {
      abrirModal('Novo veículo', formVeiculo(), async (d) => { await api('/vehicles', { metodo: 'POST', corpo: d }); fecharModal(); toast('Veículo cadastrado.'); recarregar(); });
    } else if (b.dataset.acao === 'editar') {
      abrirModal('Editar veículo', formVeiculo(v), async (d) => { await api(`/vehicles/${v.id}`, { metodo: 'PUT', corpo: d }); fecharModal(); toast('Veículo atualizado.'); recarregar(); });
    } else if (b.dataset.acao === 'km') {
      abrirModal('Atualizar quilometragem', `<form class="stack"><p class="muted">${esc(nomeVeiculo(v))} - atual: ${km(v.mileage)}</p>
        <label>Nova quilometragem<input name="mileage" type="number" min="${v.mileage}" required value="${v.mileage}"></label>${acoesModal()}</form>`,
        async (d) => { await api(`/vehicles/${v.id}/mileage`, { metodo: 'PATCH', corpo: d }); fecharModal(); toast('Quilometragem atualizada.'); recarregar(); });
    } else if (b.dataset.acao === 'excluir') {
      if (await confirmar(`Excluir ${nomeVeiculo(v)} e todo o histórico, programações e comprovantes dele?`)) {
        try { await api(`/vehicles/${v.id}`, { metodo: 'DELETE' }); toast('Veículo excluído.'); recarregar(); } catch (err) { toast(err.message, true); }
      }
    }
  };
}

// ---------------------------------------------------------------- manutenções
function formManutencao(veiculos, tipos, m = {}) {
  return `<form class="stack">
    <div class="row"><label>Veículo<select name="vehicleId" ${m.id ? 'disabled' : ''}>${opcoes(veiculos, nomeVeiculo, m.vehicle_id)}</select></label>
    <label>Tipo<select name="typeId">${opcoes(tipos, (t) => t.name, m.type_id)}</select></label></div>
    <div class="row"><label>Data<input name="date" type="date" required value="${esc(m.date || hojeISO())}"></label>
    <label>Quilometragem<input name="mileage" type="number" min="0" required value="${esc(m.mileage ?? (veiculos[0] ? veiculos[0].mileage : 0))}"></label></div>
    <div class="row"><label>Valor (R$)<input name="cost" type="number" min="0" step="0.01" required value="${esc(m.cost ?? 0)}"></label>
    <label>Oficina<input name="workshop" value="${esc(m.workshop)}"></label></div>
    <label>Observações<textarea name="notes">${esc(m.notes)}</textarea></label>
    ${m.id ? '' : '<label>Comprovante / nota fiscal (PDF, PNG ou JPG, até 5 MB)<input name="file" type="file" accept=".pdf,.png,.jpg,.jpeg"></label>'}
    ${acoesModal()}</form>`;
}
async function baixarAnexo(manutId, anexo) {
  const blob = await api(`/maintenances/${manutId}/attachments/${anexo.id}`);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = anexo.original_name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function anexosHtml(m) {
  return `<h2 style="margin-top:1rem">Comprovantes</h2>
    ${m.attachments.length ? `<ul class="files">${m.attachments.map((a) => `<li><span>${esc(a.original_name)}</span><span>
      <button class="btn small" data-baixar="${a.id}">Baixar</button> <button class="btn small danger" data-remover="${a.id}">Remover</button></span></li>`).join('')}</ul>` : '<p class="muted">Nenhum comprovante anexado.</p>'}
    <div class="row"><input id="novo-anexo" type="file" accept=".pdf,.png,.jpg,.jpeg"><button class="btn" id="enviar-anexo" type="button">Enviar comprovante</button></div>`;
}
async function abrirEdicaoManutencao(id, veiculos, tipos) {
  const m = await api(`/maintenances/${id}`);
  const dlg = abrirModal('Editar manutenção', formManutencao(veiculos, tipos, m) + '<div id="anexos"></div>', async (d) => {
    await api(`/maintenances/${id}`, { metodo: 'PUT', corpo: d }); fecharModal(); toast('Manutenção atualizada.'); recarregar();
  });
  const pintar = async () => {
    const atual = await api(`/maintenances/${id}`);
    $('#anexos', dlg).innerHTML = anexosHtml(atual);
    $$('[data-baixar]', dlg).forEach((b) => b.onclick = () => baixarAnexo(id, atual.attachments.find((a) => String(a.id) === b.dataset.baixar)).catch((e) => toast(e.message, true)));
    $$('[data-remover]', dlg).forEach((b) => b.onclick = async () => { try { await api(`/maintenances/${id}/attachments/${b.dataset.remover}`, { metodo: 'DELETE' }); toast('Comprovante removido.'); pintar(); } catch (e) { toast(e.message, true); } });
    $('#enviar-anexo', dlg).onclick = async () => {
      const f = $('#novo-anexo', dlg).files[0]; if (!f) return toast('Selecione um arquivo.', true);
      const fd = new FormData(); fd.append('file', f);
      try { await api(`/maintenances/${id}/attachments`, { metodo: 'POST', form: fd }); toast('Comprovante enviado.'); pintar(); } catch (e) { toast(e.message, true); }
    };
  };
  pintar();
}

async function manutencoes() {
  const [veic, tipos] = await Promise.all([api('/vehicles'), api('/types')]);
  const filtros = { vehicleId: '', typeId: '', from: '', to: '', ...(manutencoes.filtros || {}) };
  const qs = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v)).toString();
  const lista = await api('/maintenances' + (qs ? '?' + qs : ''));
  const total = lista.reduce((s, m) => s + m.cost, 0);
  $('#main').innerHTML = `${cabecalho('Manutenções', 'Histórico de manutenções realizadas.', `<button class="btn primary" data-acao="novo" ${veic.length ? '' : 'disabled'}>Registrar manutenção</button>`)}
    <form id="f-filtros" class="filters">
      <label>Veículo<select name="vehicleId"><option value="">Todos</option>${opcoes(veic, nomeVeiculo, filtros.vehicleId)}</select></label>
      <label>Tipo<select name="typeId"><option value="">Todos</option>${opcoes(tipos, (t) => t.name, filtros.typeId)}</select></label>
      <label>De<input type="date" name="from" value="${esc(filtros.from)}"></label>
      <label>Até<input type="date" name="to" value="${esc(filtros.to)}"></label>
      <button class="btn primary" type="submit">Filtrar</button><button class="btn" type="button" id="limpar">Limpar</button>
    </form>
    ${!veic.length ? `<div class="card">${vazio('Cadastre um veículo antes de registrar manutenções.')}</div>` : lista.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Veículo</th><th>Tipo</th><th class="num">Km</th><th class="num">Valor</th><th>Oficina</th><th>Comprov.</th><th></th></tr></thead><tbody>
      ${lista.map((m) => `<tr><td>${dataBR(m.date)}</td><td>${esc(m.brand)} ${esc(m.model)}</td><td>${esc(m.type_name)}</td><td class="num">${km(m.mileage)}</td><td class="num">${brl(m.cost)}</td><td>${esc(m.workshop || '-')}</td><td>${m.attachments_count || 0}</td>
        <td class="actions"><button class="btn small" data-acao="editar" data-id="${m.id}">Editar</button> <button class="btn small danger" data-acao="excluir" data-id="${m.id}">Excluir</button></td></tr>`).join('')}
      </tbody></table></div><p class="muted" style="margin-top:.75rem">${lista.length} manutenção(ões) · Total: <strong>${brl(total)}</strong></p>` : `<div class="card">${vazio('Nenhuma manutenção encontrada.')}</div>`}`;
  $('#f-filtros').onsubmit = (e) => { e.preventDefault(); manutencoes.filtros = Object.fromEntries(new FormData(e.target)); recarregar(); };
  $('#limpar').onclick = () => { manutencoes.filtros = {}; recarregar(); };
  $('#main').onclick = async (e) => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    if (b.dataset.acao === 'novo') {
      const dlg = abrirModal('Registrar manutenção', formManutencao(veic, tipos), async (d, form) => {
        const arquivo = d.file && d.file.size ? d.file : null; delete d.file;
        const criada = await api('/maintenances', { metodo: 'POST', corpo: d });
        if (arquivo) { const fd = new FormData(); fd.append('file', arquivo); await api(`/maintenances/${criada.id}/attachments`, { metodo: 'POST', form: fd }); }
        fecharModal(); toast('Manutenção registrada.'); recarregar();
      });
      const f = $('form', dlg);
      f.vehicleId.addEventListener('change', () => { f.mileage.value = veic.find((v) => String(v.id) === f.vehicleId.value).mileage; });
    } else if (b.dataset.acao === 'editar') {
      abrirEdicaoManutencao(b.dataset.id, veic, tipos).catch((err) => toast(err.message, true));
    } else if (b.dataset.acao === 'excluir') {
      if (await confirmar('Excluir esta manutenção e seus comprovantes?')) {
        try { await api(`/maintenances/${b.dataset.id}`, { metodo: 'DELETE' }); toast('Manutenção excluída.'); recarregar(); } catch (err) { toast(err.message, true); }
      }
    }
  };
}

// ---------------------------------------------------------------- programação
async function programacao() {
  const [veic, tipos, lista, lembretes] = await Promise.all([api('/vehicles'), api('/types'), api('/schedules'), api('/reminders')]);
  const situacao = (id) => { const l = lembretes.find((x) => x.schedule_id === id); return l ? `<span class="badge ${l.status === 'VENCIDA' ? 'late' : 'soon'}">${l.status === 'VENCIDA' ? 'Vencida' : 'Próxima'}</span>` : '<span class="badge">No prazo</span>'; };
  $('#main').innerHTML = `${cabecalho('Programação', 'Programe manutenções futuras por data ou quilometragem.', `<button class="btn primary" data-acao="novo" ${veic.length ? '' : 'disabled'}>Programar manutenção</button>`)}
    <section class="card"><h2>Lembretes</h2>${lembretes.length ? `<ul class="reminders">${lembretes.map(itemLembrete).join('')}</ul>` : vazio('Nenhuma manutenção vencida ou próxima.')}</section>
    <h2>Manutenções programadas</h2>
    ${lista.length ? `<div class="table-wrap"><table><thead><tr><th>Veículo</th><th>Tipo</th><th>Data prevista</th><th class="num">Km previsto</th><th>Situação</th><th></th></tr></thead><tbody>
      ${lista.map((s) => `<tr><td>${esc(s.brand)} ${esc(s.model)} (${esc(s.plate)})</td><td>${esc(s.type_name)}</td><td>${dataBR(s.due_date)}</td><td class="num">${s.due_mileage ? km(s.due_mileage) : '-'}</td><td>${situacao(s.id)}</td>
        <td class="actions"><button class="btn small danger" data-acao="excluir" data-id="${s.id}">Excluir</button></td></tr>`).join('')}</tbody></table></div>` : `<div class="card">${vazio('Nenhuma manutenção programada.')}</div>`}`;
  $('#main').onclick = async (e) => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    if (b.dataset.acao === 'novo') {
      abrirModal('Programar manutenção', `<form class="stack">
        <div class="row"><label>Veículo<select name="vehicleId">${opcoes(veic, nomeVeiculo)}</select></label><label>Tipo<select name="typeId">${opcoes(tipos, (t) => t.name)}</select></label></div>
        <div class="row"><label>Data prevista<input name="dueDate" type="date"></label><label>Quilometragem prevista<input name="dueMileage" type="number" min="1"></label></div>
        <p class="muted">Informe a data, a quilometragem ou ambas.</p>${acoesModal('Programar')}</form>`,
        async (d) => { await api('/schedules', { metodo: 'POST', corpo: d }); fecharModal(); toast('Manutenção programada.'); recarregar(); });
    } else if (b.dataset.acao === 'excluir' && await confirmar('Excluir esta programação?')) {
      try { await api(`/schedules/${b.dataset.id}`, { metodo: 'DELETE' }); toast('Programação excluída.'); recarregar(); } catch (err) { toast(err.message, true); }
    }
  };
}

// ---------------------------------------------------------------- relatório
function barras(itens, rotulo = (i) => i.label) {
  if (!itens.length) return vazio('Sem dados no período.');
  const max = Math.max(...itens.map((i) => i.total)) || 1;
  return `<div class="bars">${itens.map((i) => `<div class="bar-row"><span class="name" title="${esc(rotulo(i))}">${esc(rotulo(i))}</span><div class="bar"><i style="width:${Math.max(2, (i.total / max) * 100)}%"></i></div><span class="val">${brl(i.total)}</span></div>`).join('')}</div>`;
}
async function relatorio() {
  const f = { from: '', to: '', ...(relatorio.filtros || {}) };
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const r = await api('/reports/expenses' + (qs ? '?' + qs : ''));
  $('#main').innerHTML = `${cabecalho('Relatório de gastos', 'Quanto você gastou com manutenção.')}
    <form id="f-rel" class="filters"><label>De<input type="date" name="from" value="${esc(f.from)}"></label><label>Até<input type="date" name="to" value="${esc(f.to)}"></label>
      <button class="btn primary" type="submit">Gerar relatório</button><button class="btn" type="button" id="limpar">Limpar</button></form>
    <div class="grid-4"><div class="stat"><div class="label">Total gasto</div><div class="value">${brl(r.total)}</div></div>
      <div class="stat"><div class="label">Manutenções</div><div class="value">${r.count}</div></div>
      <div class="stat"><div class="label">Média por manutenção</div><div class="value">${brl(r.count ? r.total / r.count : 0)}</div></div></div>
    <section class="card"><h2>Por veículo</h2>${barras(r.by_vehicle)}</section>
    <section class="card"><h2>Por tipo de manutenção</h2>${barras(r.by_type)}</section>
    <section class="card"><h2>Por mês</h2>${barras(r.by_month, (i) => mesBR(i.label))}</section>`;
  $('#f-rel').onsubmit = (e) => { e.preventDefault(); relatorio.filtros = Object.fromEntries(new FormData(e.target)); recarregar(); };
  $('#limpar').onclick = () => { relatorio.filtros = {}; recarregar(); };
}

// ---------------------------------------------------------------- tipos
async function tipos() {
  const lista = await api('/types');
  $('#main').innerHTML = `${cabecalho('Tipos de manutenção', 'Tipos padrão do sistema e os que você criou.', '<button class="btn primary" data-acao="novo">Novo tipo</button>')}
    <div class="table-wrap"><table><thead><tr><th>Nome</th><th>Descrição</th><th class="num">Intervalo (km)</th><th class="num">Intervalo (meses)</th><th>Origem</th><th></th></tr></thead><tbody>
    ${lista.map((t) => `<tr><td><strong>${esc(t.name)}</strong></td><td>${esc(t.description || '-')}</td><td class="num">${t.interval_km || '-'}</td><td class="num">${t.interval_months || '-'}</td>
      <td><span class="badge">${t.is_default ? 'Padrão' : 'Meu'}</span></td><td class="actions">${t.is_default ? '' : `<button class="btn small danger" data-acao="excluir" data-id="${t.id}">Excluir</button>`}</td></tr>`).join('')}</tbody></table></div>`;
  $('#main').onclick = async (e) => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    if (b.dataset.acao === 'novo') {
      abrirModal('Novo tipo de manutenção', `<form class="stack"><label>Nome<input name="name" required></label><label>Descrição<input name="description"></label>
        <div class="row"><label>Intervalo em km<input name="interval_km" type="number" min="0" value="0"></label><label>Intervalo em meses<input name="interval_months" type="number" min="0" value="0"></label></div>${acoesModal()}</form>`,
        async (d) => { await api('/types', { metodo: 'POST', corpo: d }); fecharModal(); toast('Tipo cadastrado.'); recarregar(); });
    } else if (b.dataset.acao === 'excluir' && await confirmar('Excluir este tipo?')) {
      try { await api(`/types/${b.dataset.id}`, { metodo: 'DELETE' }); toast('Tipo excluído.'); recarregar(); } catch (err) { toast(err.message, true); }
    }
  };
}

// ---------------------------------------------------------------- início
if (estado.token) mostrarApp(); else $('#auth').hidden = false;
