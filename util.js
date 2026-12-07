'use strict';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fmt = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Data de hoje no formato AAAA-MM-DD (horário local). */
const hoje = () => fmt(new Date());

/** Soma dias a uma data AAAA-MM-DD. */
function somarDias(iso, dias) {
  const [a, m, d] = iso.split('-').map(Number);
  return fmt(new Date(a, m - 1, d + dias));
}

function dataValida(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [a, m, d] = s.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  return dt.getFullYear() === a && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** Valida e devolve a data AAAA-MM-DD; se vazia e opcional, devolve null. */
function exigirData(valor, campo, opcional = false) {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    throw new HttpError(400, `Informe ${campo}.`);
  }
  if (!dataValida(valor)) throw new HttpError(400, `${campo} inválida. Use o formato AAAA-MM-DD.`);
  return valor;
}

function exigirTexto(valor, campo) {
  if (typeof valor !== 'string' || !valor.trim()) throw new HttpError(400, `Informe ${campo}.`);
  return valor.trim();
}

function exigirInteiro(valor, campo, { min = 0, max = Number.MAX_SAFE_INTEGER, opcional = false } = {}) {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    throw new HttpError(400, `Informe ${campo}.`);
  }
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new HttpError(400, `${campo} inválido(a).`);
  }
  return n;
}

function exigirNumero(valor, campo, { min = 0 } = {}) {
  const n = typeof valor === 'string' ? Number(valor.replace(',', '.')) : Number(valor);
  if (valor === undefined || valor === null || valor === '' || !Number.isFinite(n) || n < min) {
    throw new HttpError(400, `${campo} inválido(a).`);
  }
  return Math.round(n * 100) / 100;
}

module.exports = { HttpError, hoje, somarDias, dataValida, exigirData, exigirTexto, exigirInteiro, exigirNumero };
