// npm run importar-anvisa [caminho do CSV]
// Lê DADOS_ABERTOS_MEDICAMENTOS.csv (dados abertos da Anvisa, em Latin-1) e gera
// conhecimento/catalogo-anvisa.json: só registros ativos, um item por produto + princípios,
// com os princípios reduzidos ao nome-base (sem sal) para o motor reconhecer as marcas.
// Fonte: https://dados.anvisa.gov.br/dados/DADOS_ABERTOS_MEDICAMENTOS.csv
import { readFileSync, writeFileSync } from 'node:fs';
import { principiosDoProduto } from '../src/principios.js';

const arquivo = process.argv[2] || 'DADOS_ABERTOS_MEDICAMENTOS.csv';
const texto = new TextDecoder('latin1').decode(readFileSync(arquivo));

/** CSV separado por ";" com campos entre aspas. */
function linhas(t) {
  const out = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ';') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); out.push(linha); linha = []; campo = '';
    } else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); out.push(linha); }
  return out;
}

const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'em', 'para', 'a', 'o']);
const titulo = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim().split(' ')
  .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.replace(/(^|[+/(-])(\p{L})/gu, (_, a, l) => a + l.toUpperCase()))).join(' ')
  .replace(/\s*\+\s*/g, ' + ');
const semAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const [cab, ...dados] = linhas(texto);
const col = Object.fromEntries(cab.map((c, i) => [c.trim(), i]));
const vistos = new Map();
let ativos = 0;

for (const r of dados) {
  if (r[col.SITUACAO_REGISTRO] !== 'Ativo') continue;
  const categoria = r[col.CATEGORIA_REGULATORIA] || '';
  if (/dinamizado/i.test(categoria)) continue; // homeopáticos ficam de fora
  const principios = principiosDoProduto(r[col.PRINCIPIO_ATIVO]);
  const nome = titulo(r[col.NOME_PRODUTO] || '');
  if (!nome || !principios.length || principios.length > 6) continue;
  ativos++;
  const chave = `${semAcento(nome)}|${principios.map(semAcento).sort().join('+')}`;
  if (vistos.has(chave)) continue;
  const classe = r[col.CLASSE_TERAPEUTICA] ? titulo(r[col.CLASSE_TERAPEUTICA]) : '';
  vistos.set(chave, [nome, categoria, classe, r[col.NUMERO_REGISTRO_PRODUTO] || '', principios]);
}

const catalogo = [...vistos.values()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
writeFileSync(new URL('../conhecimento/catalogo-anvisa.json', import.meta.url),
  '[\n' + catalogo.map((m) => JSON.stringify(m)).join(',\n') + '\n]\n');
console.log(`${ativos} registros ativos → ${catalogo.length} produtos no catálogo.`);
