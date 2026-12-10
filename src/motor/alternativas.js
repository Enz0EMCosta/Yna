// Análise "e se" e sugestão de alternativas. Funções puras: recebem o contexto pronto.
import { analisar } from './index.js';
import { norm, ordemSeveridade } from './comum.js';
import { prepararMedicamentos } from './conhecimento.js';

const dataLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Aplica um cenário às prescrições sem tocar no banco.
 * @param {object} cenario
 * @param {Array} [cenario.remover]    ids de prescrições a retirar
 * @param {Array} [cenario.alterar]    { id, dose_mg?, vezes_dia?, horarios?, se_necessario? }
 * @param {Array} [cenario.trocar]     { id, medicamento_id, nome, principios[], dose_mg? } — mantém horários e histórico de doses
 * @param {Array} [cenario.adicionar]  { medicamento_id, nome, principios[], dose_mg, vezes_dia, horarios[], se_necessario }
 */
export function aplicarCenario(prescricoes, cenario = {}, agora = new Date()) {
  const chave = (id) => String(id);
  const remover = new Set((cenario.remover || []).map(chave));
  const alterar = new Map((cenario.alterar || []).map((a) => [chave(a.id), a]));
  const trocar = new Map((cenario.trocar || []).map((t) => [chave(t.id), t]));
  const lista = prescricoes
    .filter((p) => !remover.has(chave(p.id)))
    .map((p) => {
      let r = p;
      const a = alterar.get(chave(p.id));
      if (a) r = { ...r, ...campos(a) };
      const t = trocar.get(chave(p.id));
      if (t) r = { ...r, medicamento_id: t.medicamento_id, nome: t.nome, principios: t.principios, dose_mg: t.dose_mg ?? null };
      return r;
    });
  (cenario.adicionar || []).forEach((n, i) => lista.push({ ...n, id: n.id ?? `novo-${i + 1}`, simulado: true, inicio: dataLocal(agora) }));
  return lista;
}

function campos(a) {
  const r = {};
  for (const k of ['dose_mg', 'vezes_dia', 'horarios', 'se_necessario']) if (a[k] !== undefined) r[k] = a[k];
  return r;
}

/** Compara o esquema atual com o cenário: índice, alertas resolvidos e alertas novos. */
export function compararCenario(ctx, cenario) {
  const antes = analisar(ctx);
  const depois = analisar({ ...ctx, prescricoes: aplicarCenario(ctx.prescricoes, cenario, ctx.agora || new Date()) });
  const idsAntes = new Set(antes.achados.map((a) => a.id));
  const idsDepois = new Set(depois.achados.map((a) => a.id));
  return {
    antes,
    depois,
    resolvidos: antes.achados.filter((a) => !idsDepois.has(a.id)),
    novos: depois.achados.filter((a) => !idsAntes.has(a.id)),
    delta: depois.indice.valor - antes.indice.valor,
  };
}

/**
 * Sugere o que fazer com um alerta: trocar um dos medicamentos envolvidos por outro com a mesma finalidade,
 * ou suspendê-lo. Cada opção é testada no motor; só valem as que resolvem o alerta sem criar outro grave.
 * @param {object} ctx                    contexto do paciente (como em analisar)
 * @param {string} achadoId
 * @param {object} op
 * @param {Map<string,{classes:string[],finalidade:string}>} op.substitutos   classe normalizada -> substitutos
 * @param {(principio:string)=>({medicamento_id,nome,principios,origem?}|null)} op.candidatoDe
 * @param {string|number} [op.somenteMed]  restringe às trocas deste medicamento (ex.: 'novo' na simulação D1)
 * @param {boolean} [op.suspender=true]
 * @param {number} [op.limite=3]
 */
export function sugerirAlternativas(ctx, achadoId, { substitutos, candidatoDe, somenteMed, suspender = true, limite = 3 }) {
  const base = analisar(ctx);
  const alvo = base.achados.find((a) => a.id === achadoId);
  if (!alvo || alvo.pilar === 'adesao') return { achado: alvo || null, alternativas: [] };

  const meds = prepararMedicamentos(ctx.prescricoes, ctx.conhecimento);
  const noEsquema = new Set(meds.flatMap((m) => [...m._principios]));
  const trocas = [], suspensoes = [];

  const avaliar = (tipo, m, cand, cenario, finalidade) => {
    const r = compararCenario(ctx, cenario);
    const resolve = !r.depois.achados.some((a) => a.id === achadoId);
    const seriosNovos = r.novos.filter((a) => ordemSeveridade(a.severidade) <= ordemSeveridade('grave'));
    return {
      tipo,
      sai: { id: m.id, nome: m.nome },
      entra: cand ? { medicamento_id: cand.medicamento_id, nome: cand.nome, principios: cand.principios } : null,
      finalidade: finalidade || null,
      cenario,
      indice_antes: r.antes.indice.valor,
      indice_depois: r.depois.indice.valor,
      delta: r.delta,
      resolvidos: r.resolvidos.map((a) => ({ id: a.id, titulo: a.titulo, severidade: a.severidade })),
      novos: r.novos.map((a) => ({ id: a.id, titulo: a.titulo, severidade: a.severidade })),
      valida: resolve && !seriosNovos.length,
      _curado: cand?.origem === 'curado',
    };
  };

  for (const ref of alvo.medicamentos) {
    if (somenteMed != null && String(ref.id) !== String(somenteMed)) continue;
    const m = meds.find((x) => String(x.id) === String(ref.id));
    if (!m) continue;
    const classesAlvo = new Set();
    let finalidade = null;
    for (const c of m._classes) {
      const s = substitutos.get(c);
      if (!s) continue;
      s.classes.forEach((x) => classesAlvo.add(norm(x)));
      finalidade ||= s.finalidade;
    }
    for (const [principio, classes] of ctx.conhecimento.classes) {
      if (noEsquema.has(principio) || !classes.some((c) => classesAlvo.has(c))) continue;
      const cand = candidatoDe(principio);
      if (!cand) continue;
      const cenario = { trocar: [{ id: m.id, medicamento_id: cand.medicamento_id, nome: cand.nome, principios: cand.principios, dose_mg: null }] };
      trocas.push(avaliar('trocar', m, cand, cenario, finalidade));
    }
    if (suspender && !m.simulado) suspensoes.push(avaliar('suspender', m, null, { remover: [m.id] }, finalidade));
  }

  const ordem = (a, b) => b.indice_depois - a.indice_depois || Number(b._curado) - Number(a._curado) || a.entra?.nome.localeCompare(b.entra?.nome || '') || 0;
  const limpar = ({ _curado, ...x }) => x;
  const boasTrocas = trocas.filter((t) => t.valida).sort(ordem).slice(0, limite);
  const boaSuspensao = suspensoes.filter((s) => s.valida).sort(ordem).slice(0, 1);
  return { achado: alvo, alternativas: [...boasTrocas, ...boaSuspensao].map(limpar) };
}

/** Lê o mapa de substitutos (conhecimento/alternativas.json) no formato do motor. */
export function montarSubstitutos(cru) {
  return new Map(Object.entries(cru).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [norm(k), { classes: v.classes.map(norm), finalidade: v.finalidade }]));
}
