'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const raiz = path.join(__dirname, '..');
const pastaDados = process.env.DATA_DIR || path.join(raiz, 'data');

/** Segredo do JWT: usa JWT_SECRET, ou gera um aleatório na primeira execução e o guarda em data/. */
function carregarSegredo() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const arquivo = path.join(pastaDados, 'jwt-secret.txt');
  if (fs.existsSync(arquivo)) return fs.readFileSync(arquivo, 'utf8').trim();
  fs.mkdirSync(pastaDados, { recursive: true });
  const novo = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(arquivo, novo, { mode: 0o600 });
  return novo;
}

module.exports = {
  porta: Number(process.env.PORT) || 3000,
  arquivoBanco: process.env.DB_FILE || path.join(pastaDados, 'manutencao.db'),
  pastaUploads: process.env.UPLOAD_DIR || path.join(raiz, 'uploads'),
  carregarSegredo,
};
