// Ponte entre o banco e o motor: monta o contexto do paciente e a base de conhecimento.
import { db } from '../../db/conexao.js';
import { montarConhecimento } from '../motor/conhecimento.js';
import { analisar, simular } from '../motor/index.js';
import { perfil, prescricoes } from '../rotas/pacientes.js';
import { ErroHttp } from '../erros.js';

/** Lê a base de conhecimento do banco (espelho dos JSON em conhecimento/). */
export function carregarConhecimento() {
  const classes = {};
  for (const r of db.prepare('SELECT principio, classe FROM classes').all()) (classes[r.principio] ||= []).push(r.classe);
  const alergias = {};
  for (const r of db.prepare('SELECT alergia, termo, severidade, nota, fonte FROM alergias_mapa').all()) {
    (alergias[r.alergia] ||= []).push({ termo: r.termo, severidade: r.severidade, nota: r.nota, fonte: r.fonte });
  }
  return montarConhecimento({
    classes,
    interacoes: db.prepare('SELECT * FROM interacoes').all().map((r) => ({ ...r, termos: JSON.parse(r.termos), suprime: JSON.parse(r.suprime) })),
    contraindicacoes: db.prepare('SELECT * FROM contraindicacoes').all(),
    faixas: db.prepare('SELECT principio, dose_min_dia AS min, dose_usual_max_dia AS max_usual, dose_max_dia AS max, contexto, fonte FROM faixas_dose').all(),
    alergias,
    duplicidadeClasses: db.prepare('SELECT classe FROM duplicidade_classes').all().map((r) => r.classe),
  });
}

const principiosDe = (medicamentoId) =>
  db.prepare('SELECT principio FROM medicamento_principios WHERE medicamento_id = ? ORDER BY principio').all(medicamentoId).map((r) => r.principio);

export function carregarContexto(pacienteId, conhecimento = carregarConhecimento()) {
  const p = perfil(pacienteId);
  const lista = prescricoes(pacienteId).map((r) => ({ ...r, principios: principiosDe(r.medicamento_id) }));
  const doses = db.prepare(`
    SELECT d.prescricao_id, d.horario, d.tomada_em FROM doses_registradas d
    JOIN prescricoes p ON p.id = d.prescricao_id
    WHERE p.paciente_id = ? AND d.tomada_em >= datetime('now', 'localtime', '-31 days')`).all(pacienteId);
  return { paciente: p, prescricoes: lista, doses, conhecimento, agora: new Date() };
}

export function analisarPaciente(pacienteId, conhecimento) {
  const ctx = carregarContexto(pacienteId, conhecimento);
  return { paciente: ctx.paciente, n_medicamentos: ctx.prescricoes.length, ...analisar(ctx), gerado_em: new Date().toISOString() };
}

export function simularParaPaciente(pacienteId, rx) {
  const med = db.prepare('SELECT id, nome, apresentacao FROM medicamentos WHERE id = ?').get(rx.medicamento_id);
  if (!med) throw new ErroHttp(404, 'Medicamento não encontrado no catálogo.');
  const ctx = carregarContexto(pacienteId);
  const resultado = simular(ctx, { ...rx, nome: med.nome, principios: principiosDe(med.id) });
  return { medicamento: med, ...resultado };
}

// ---------- análise "e se", alternativas e histórico do índice ----------
import { compararCenario, sugerirAlternativas, montarSubstitutos } from '../motor/alternativas.js';
import { lerAlternativas } from '../base-conhecimento.js';
import { norm } from '../motor/comum.js';
import * as v from '../validar.js';

let substitutos = null;
const carregarSubstitutos = () => (substitutos ||= montarSubstitutos(lerAlternativas()));

// Medicamento de referência para cada princípio (só produtos de um princípio; curados primeiro, depois o nome mais curto).
let porPrincipio = null;
function candidatoDe(principio) {
  if (!porPrincipio) {
    porPrincipio = new Map();
    const linhas = db.prepare(`
      SELECT m.id, m.nome, m.origem, mp.principio FROM medicamentos m
      JOIN medicamento_principios mp ON mp.medicamento_id = m.id
      WHERE (SELECT COUNT(*) FROM medicamento_principios x WHERE x.medicamento_id = m.id) = 1
      ORDER BY (m.origem = 'curado') DESC, length(m.nome), m.nome`).all();
    // Preferência: curado; depois o genérico (nome começa pelo princípio); depois o nome mais curto.
    const nota = (r, k) => [r.origem === 'curado' ? 0 : 1, norm(r.nome).startsWith(k) ? 0 : 1, r.nome.length];
    const melhor = new Map();
    for (const r of linhas) {
      const k = norm(r.principio);
      const n = nota(r, k), atual = melhor.get(k);
      if (!atual || (n[0] - atual.n[0] || n[1] - atual.n[1] || n[2] - atual.n[2]) < 0) melhor.set(k, { r, n });
    }
    for (const [k, { r }] of melhor) porPrincipio.set(k, { medicamento_id: r.id, nome: r.nome, principios: [r.principio], origem: r.origem });
  }
  return porPrincipio.get(norm(principio)) || null;
}

const medicamentoDoCatalogo = (id) => {
  const m = db.prepare('SELECT id, nome FROM medicamentos WHERE id = ?').get(id);
  if (!m) throw new ErroHttp(404, 'Medicamento não encontrado no catálogo.');
  return { medicamento_id: m.id, nome: m.nome, principios: principiosDe(m.id) };
};

/** Valida um cenário vindo da tela e completa nome e princípios dos medicamentos. */
export function validarCenario(pacienteId, b = {}) {
  const ids = new Set(prescricoes(pacienteId).map((p) => p.id));
  const dono = (id) => {
    const n = Number(id);
    if (!ids.has(n)) throw new ErroHttp(400, 'O cenário cita um medicamento que não está na lista do paciente.');
    return n;
  };
  const arr = (x) => (Array.isArray(x) ? x.slice(0, 20) : []);
  return {
    remover: arr(b.remover).map(dono),
    alterar: arr(b.alterar).map((a) => {
      const id = dono(a.id);
      const rx = v.prescricao({ ...a, medicamento_id: 1 });
      return { id, dose_mg: rx.dose_mg, vezes_dia: rx.vezes_dia, horarios: rx.horarios, se_necessario: rx.se_necessario };
    }),
    trocar: arr(b.trocar).map((t) => ({ id: dono(t.id), ...medicamentoDoCatalogo(v.numero(t.medicamento_id, 'o medicamento', { min: 1, max: 1e9, inteiro: true })), dose_mg: v.numero(t.dose_mg, 'a dose', { min: 0.001, max: 100000, opcional: true }) })),
    adicionar: arr(b.adicionar).map((n) => { const rx = v.prescricao(n); return { ...rx, ...medicamentoDoCatalogo(rx.medicamento_id) }; }),
  };
}

const resumoAchado = (a) => ({ id: a.id, titulo: a.titulo, severidade: a.severidade, pilar: a.pilar, penalidade: a.penalidade });

export function cenarioParaPaciente(pacienteId, cenarioBruto) {
  const cenario = validarCenario(pacienteId, cenarioBruto);
  const r = compararCenario(carregarContexto(pacienteId), cenario);
  return {
    cenario,
    antes: { indice: r.antes.indice, n_achados: r.antes.achados.length },
    depois: { indice: r.depois.indice, achados: r.depois.achados },
    delta: r.delta,
    resolvidos: r.resolvidos.map(resumoAchado),
    novos: r.novos.map(resumoAchado),
  };
}

export function alternativasParaPaciente(pacienteId, achadoId) {
  const r = sugerirAlternativas(carregarContexto(pacienteId), achadoId, { substitutos: carregarSubstitutos(), candidatoDe });
  if (!r.achado) throw new ErroHttp(404, 'Este alerta não existe mais no esquema atual.');
  return { achado: resumoAchado(r.achado), alternativas: r.alternativas };
}

/** D1: opções mais seguras para um medicamento novo que gerou alerta (troca do próprio medicamento novo). */
export function alternativasParaNovo(pacienteId, rx, achados) {
  const pior = achados.find((a) => a.severidade !== 'leve');
  if (!pior) return [];
  const ctx = carregarContexto(pacienteId);
  const med = medicamentoDoCatalogo(rx.medicamento_id);
  ctx.prescricoes = [...ctx.prescricoes, { ...rx, ...med, id: 'novo', simulado: true }];
  return sugerirAlternativas(ctx, pior.id, { substitutos: carregarSubstitutos(), candidatoDe, somenteMed: 'novo', suspender: false })
    .alternativas.map((a) => ({ medicamento_id: a.entra.medicamento_id, nome: a.entra.nome, principios: a.entra.principios, finalidade: a.finalidade, indice_depois: a.indice_depois, resolvidos: a.resolvidos }));
}

/** Guarda um ponto na evolução do índice quando o valor muda. O primeiro ponto é datado no início do tratamento. */
export function registrarIndice(pacienteId, motivo, conhecimento) {
  const valor = analisarPaciente(pacienteId, conhecimento).indice.valor;
  const ultimo = db.prepare('SELECT valor FROM indice_historico WHERE paciente_id = ? ORDER BY em DESC, id DESC LIMIT 1').get(pacienteId);
  if (ultimo && ultimo.valor === valor) return valor;
  if (!ultimo) {
    const inicio = db.prepare('SELECT MIN(inicio) AS d FROM prescricoes WHERE paciente_id = ?').get(pacienteId)?.d;
    db.prepare("INSERT INTO indice_historico (paciente_id, valor, motivo, em) VALUES (?, ?, ?, COALESCE(? || ' 08:00:00', datetime('now', 'localtime')))")
      .run(pacienteId, valor, 'Início do acompanhamento', inicio || null);
  } else {
    db.prepare('INSERT INTO indice_historico (paciente_id, valor, motivo) VALUES (?, ?, ?)').run(pacienteId, valor, motivo || 'Atualização do esquema');
  }
  return valor;
}
