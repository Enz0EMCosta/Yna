// Locais de saúde perto do paciente: farmácias, UBS e postos, hospitais e urgência.
// Fonte oficial: CNES (Cadastro Nacional de Estabelecimentos de Saúde), API de dados abertos do Ministério da Saúde.
// Localização → município: Nominatim (OpenStreetMap) + API de localidades do IBGE.
// A localização da pessoa é usada só para a consulta e não é gravada; o cache guarda dados por município.
import { Router } from 'express';
import { db } from '../../db/conexao.js';
import { exigeLogin } from '../auth.js';
import { ErroHttp } from '../erros.js';
import { norm } from '../motor/comum.js';
import * as v from '../validar.js';

export const rotasLocais = Router();
rotasLocais.use(['/locais', '/geocodificar'], exigeLogin);

const AGENTE = 'YNA-prototipo-academico/1.0 (sistema de apoio a decisao farmacoterapeutica)';
const CNES = 'https://apidadosabertos.saude.gov.br/cnes/estabelecimentos';
const SETE_DIAS = 7 * 24 * 60 * 60 * 1000;

// Tipos de unidade do CNES que interessam ao paciente.
const TIPOS = { 43: 'farmacia', 1: 'ubs', 2: 'ubs', 5: 'hospital', 7: 'hospital', 20: 'urgencia', 21: 'urgencia', 73: 'urgencia' };

async function buscarJSON(url, tempo = 30000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), tempo);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': AGENTE, Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

// ---------- cache no banco ----------
const lerCache = db.prepare('SELECT dados, em FROM locais_cache WHERE chave = ?');
const gravarCache = db.prepare('INSERT INTO locais_cache (chave, dados, em) VALUES (?, ?, ?) ON CONFLICT(chave) DO UPDATE SET dados = excluded.dados, em = excluded.em');
const pendentes = new Map();

/** Executa fn uma vez por chave, guarda o resultado por `validade` e usa o antigo se a fonte falhar. */
async function comCache(chave, validade, fn) {
  const c = lerCache.get(chave);
  if (c && Date.now() - c.em < validade) return JSON.parse(c.dados);
  if (!pendentes.has(chave)) {
    pendentes.set(chave, fn()
      .then((d) => { gravarCache.run(chave, JSON.stringify(d), Date.now()); return d; })
      .finally(() => pendentes.delete(chave)));
  }
  try {
    return await pendentes.get(chave);
  } catch (e) {
    if (c) return JSON.parse(c.dados);
    throw e;
  }
}

// ---------- município da localização ----------
async function municipioDe(lat, lon) {
  const chave = `mun:${lat.toFixed(2)},${lon.toFixed(2)}`;
  return comCache(chave, 90 * 24 * 60 * 60 * 1000, async () => {
    const r = await buscarJSON(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=pt-BR&lat=${lat}&lon=${lon}`, 15000);
    const a = r.address || {};
    const nome = a.city || a.town || a.municipality || a.village || a.county;
    const uf = (a['ISO3166-2-lvl4'] || '').replace('BR-', '');
    if (!nome || !/^[A-Z]{2}$/.test(uf)) throw new ErroHttp(404, 'Não encontramos o município dessa localização. Busque por um endereço no Brasil.');
    const lista = await comCache(`ibge:${uf}`, 365 * 24 * 60 * 60 * 1000,
      () => buscarJSON(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`, 15000).then((l) => l.map((m) => [m.id, m.nome])));
    const achado = lista.find(([, n]) => norm(n) === norm(nome));
    if (!achado) throw new ErroHttp(404, `Não encontramos o código do município ${nome}.`);
    return { codigo: String(achado[0]).slice(0, 6), nome: achado[1], uf };
  });
}

// ---------- estabelecimentos do CNES ----------
const PEQUENAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em']);
const ACENTOS = { sao: 'São', joao: 'João', jose: 'José', saude: 'Saúde', farmacia: 'Farmácia', clinica: 'Clínica', basica: 'Básica', atencao: 'Atenção', urgencia: 'Urgência', medico: 'Médico', conceicao: 'Conceição', familia: 'Família', policlinica: 'Policlínica', antonio: 'Antônio', sebastiao: 'Sebastião', av: 'Av.' };
const bonito = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim().split(' ').map((p, i) => {
  if (i > 0 && PEQUENAS.has(p)) return p;
  if (ACENTOS[p]) return ACENTOS[p];
  if (p.length <= 3 && /^[a-z]+$/.test(p) && !/[aeiou]/.test(p.slice(1))) return p.toUpperCase();
  return p.charAt(0).toUpperCase() + p.slice(1);
}).join(' ');

function turno(desc) {
  const d = norm(desc);
  if (d.includes('24 horas')) return { codigo: '24h', texto: 'Aberto 24 horas, inclusive fins de semana e feriados', faixas: [[0, 1440]] };
  if (d.includes('manha, tarde e noite') || d.includes('manha, a tarde e a noite')) return { codigo: 'mtn', texto: 'Manhã, tarde e noite', faixas: [[420, 1320]] };
  if (d.includes('manha e a tarde') || d.includes('manha e tarde')) return { codigo: 'mt', texto: 'Manhã e tarde', faixas: [[420, 1020]] };
  if (d.includes('somente pela manha')) return { codigo: 'm', texto: 'Só pela manhã', faixas: [[420, 720]] };
  if (d.includes('somente a tarde')) return { codigo: 't', texto: 'Só à tarde', faixas: [[780, 1080]] };
  if (d.includes('somente a noite')) return { codigo: 'n', texto: 'Só à noite', faixas: [[1080, 1380]] };
  if (d.includes('intermitente')) return { codigo: 'i', texto: 'Turnos intermitentes', faixas: null };
  return { codigo: '?', texto: desc ? bonito(desc) : 'Horário não informado', faixas: null };
}

function estabelecimento(e) {
  const lat = e.latitude_estabelecimento_decimo_grau, lon = e.longitude_estabelecimento_decimo_grau;
  if (lat == null || lon == null || Math.abs(lat) < 0.01) return null;
  const numero = e.numero_estabelecimento && !/^s\/?n$/i.test(e.numero_estabelecimento) ? `, ${e.numero_estabelecimento}` : '';
  return {
    id: `cnes/${e.codigo_cnes}`,
    cnes: e.codigo_cnes,
    nome: bonito(e.nome_fantasia || e.nome_razao_social),
    tipo: TIPOS[e.codigo_tipo_unidade] || 'clinica',
    lat, lon,
    endereco: [bonito(e.endereco_estabelecimento) + numero, bonito(e.bairro_estabelecimento)].filter(Boolean).join(' · '),
    cep: e.codigo_cep_estabelecimento ? String(e.codigo_cep_estabelecimento).replace(/^(\d{5})(\d{3})$/, '$1-$2') : null,
    telefone: e.numero_telefone_estabelecimento || null,
    turno: turno(e.descricao_turno_atendimento),
    sus: e.estabelecimento_faz_atendimento_ambulatorial_sus === 'SIM',
    esfera: e.descricao_esfera_administrativa ? bonito(e.descricao_esfera_administrativa) : null,
    atualizado: e.data_atualizacao || null,
  };
}

// O servidor do CNES recusa muitas conexões ao mesmo tempo: no máximo 4, com nova tentativa.
let emUso = 0;
const fila = [];
async function limitado(fn) {
  if (emUso >= 4) await new Promise((ok) => fila.push(ok));
  emUso++;
  try { return await fn(); } finally { emUso--; fila.shift()?.(); }
}
async function paginaCNES(municipio, tipo, offset) {
  const url = `${CNES}?codigo_municipio=${municipio}&codigo_tipo_unidade=${tipo}&limit=20&offset=${offset}`;
  for (let tentativa = 1; ; tentativa++) {
    try { return (await limitado(() => buscarJSON(url, 45000))).estabelecimentos || []; } catch (e) {
      if (tentativa >= 3) throw e;
      await new Promise((ok) => setTimeout(ok, 800 * tentativa));
    }
  }
}

/** Todas as páginas (20 itens cada) de um tipo de unidade. */
async function paginasDoTipo(municipio, tipo) {
  const itens = [];
  for (let lote = 0; lote < 15; lote++) {
    const paginas = await Promise.all([0, 1].map((k) => paginaCNES(municipio, tipo, (lote * 2 + k) * 20)));
    for (const p of paginas) itens.push(...p);
    if (paginas.some((p) => p.length < 20)) break;
  }
  return itens;
}

async function estabelecimentosDo(municipio) {
  return comCache(`cnes:${municipio}`, SETE_DIAS, async () => {
    const porTipo = await Promise.all(Object.keys(TIPOS).map((t) => paginasDoTipo(municipio, t)));
    const vistos = new Set();
    return porTipo.flat().map(estabelecimento).filter((e) => e && !vistos.has(e.cnes) && vistos.add(e.cnes));
  });
}

function distancia(lat1, lon1, lat2, lon2) {
  const R = 6371000, rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

rotasLocais.get('/locais', async (req, res) => {
  const lat = v.numero(req.query.lat, 'a latitude', { min: -34, max: 6 });
  const lon = v.numero(req.query.lon, 'a longitude', { min: -74, max: -28 });
  const raio = v.numero(req.query.raio ?? 5000, 'o raio', { min: 500, max: 20000, inteiro: true });
  let municipio, lista;
  try {
    municipio = await municipioDe(lat, lon);
    lista = await estabelecimentosDo(municipio.codigo);
  } catch (e) {
    if (e instanceof ErroHttp) throw e;
    console.error('Locais indisponíveis:', e.message);
    throw new ErroHttp(503, 'O cadastro de estabelecimentos de saúde não respondeu agora. Tente de novo em instantes.');
  }
  const locais = lista
    .map((l) => ({ ...l, distancia_m: distancia(lat, lon, l.lat, l.lon) }))
    .filter((l) => l.distancia_m <= raio)
    .sort((a, b) => a.distancia_m - b.distancia_m)
    .slice(0, 300);
  res.json({ centro: { lat, lon }, raio, municipio, locais, fonte: 'CNES · Ministério da Saúde (dados abertos)' });
});

rotasLocais.get('/geocodificar', async (req, res) => {
  const q = v.texto(req.query.q, 'o endereço', { min: 3, max: 140 });
  const busca = /^\d{5}-?\d{3}$/.test(q) ? `${q.replace(/^(\d{5})-?(\d{3})$/, '$1-$2')}, Brasil` : q;
  try {
    const r = await comCache(`geo:${norm(busca)}`, 30 * 24 * 60 * 60 * 1000,
      () => buscarJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=br&accept-language=pt-BR&q=${encodeURIComponent(busca)}`, 12000)
        .then((l) => l.map((x) => ({ nome: x.display_name, lat: Number(x.lat), lon: Number(x.lon) }))));
    res.json(r);
  } catch {
    throw new ErroHttp(503, 'Não foi possível procurar o endereço agora. Tente de novo em instantes.');
  }
});

/** Deixa pronto o município do ponto inicial do mapa (sem bloquear o início do servidor). */
export function aquecerLocais(lat, lon) {
  municipioDe(lat, lon).then((m) => estabelecimentosDo(m.codigo)).then(
    (l) => console.log(`Mapa: ${l.length} estabelecimentos de saúde prontos.`),
    (e) => console.error('Mapa: não foi possível preparar os locais agora:', e.message),
  );
}
