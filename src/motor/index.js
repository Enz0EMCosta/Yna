// Motor de apoio à decisão: executa os pilares, ordena os achados e calcula o índice.
// Funções puras: recebem tudo pronto e não acessam o banco.
import { ordemSeveridade, CONDUTA_PADRAO } from './comum.js';
import { prepararMedicamentos } from './conhecimento.js';
import { verificarInteracoes } from './interacoes.js';
import { verificarDuplicidade } from './duplicidade.js';
import { verificarAlergias } from './alergias.js';
import { verificarComorbidades } from './comorbidades.js';
import { verificarDose } from './dose.js';
import { resumoAdesao, verificarAdesao } from './adesao.js';
import { calcularIndice } from './indice.js';

const ORDEM_PILAR = ['alergia', 'interacao', 'duplicidade', 'comorbidade', 'dose', 'adesao'];

/**
 * @param {object} ctx
 * @param {object} ctx.paciente      { idade, peso_kg, comorbidades[], alergias[] }
 * @param {object[]} ctx.prescricoes { id, nome, principios[], dose_mg, vezes_dia, horarios[], se_necessario, inicio }
 * @param {object[]} [ctx.doses]     { prescricao_id, horario, tomada_em }
 * @param {object} ctx.conhecimento  saída de montarConhecimento()
 * @param {Date}   [ctx.agora]
 */
export function analisar(ctx) {
  const meds = prepararMedicamentos(ctx.prescricoes, ctx.conhecimento);
  const adesao = resumoAdesao(ctx.prescricoes, ctx.doses || [], ctx.agora || new Date());
  const achados = [
    ...verificarAlergias(meds, ctx.paciente, ctx.conhecimento),
    ...verificarInteracoes(meds, ctx.conhecimento),
    ...verificarDuplicidade(meds, ctx.conhecimento),
    ...verificarComorbidades(meds, ctx.paciente, ctx.conhecimento),
    ...verificarDose(meds, ctx.conhecimento),
    ...verificarAdesao(adesao),
  ].sort((a, b) => ordemSeveridade(a.severidade) - ordemSeveridade(b.severidade) || ORDEM_PILAR.indexOf(a.pilar) - ORDEM_PILAR.indexOf(b.pilar));

  return { achados, indice: calcularIndice(achados), adesao };
}

/** D1 — Este medicamento pode entrar no esquema? Avalia antes de salvar. */
export function simular(ctx, novo) {
  const candidato = { ...novo, id: 'novo', simulado: true };
  const atual = analisar(ctx);
  const com = analisar({ ...ctx, prescricoes: [...ctx.prescricoes, candidato] });
  const relevantes = com.achados.filter((a) => a.medicamentos.some((m) => m.id === 'novo'));
  return {
    decisao: decidir(relevantes),
    achados: relevantes,
    indice_atual: atual.indice,
    indice_com_novo: com.indice,
  };
}

export function decidir(achados) {
  const pior = achados[0]?.severidade;
  if (pior === 'contraindicado') {
    return { codigo: 'nao_iniciar', titulo: 'Não iniciar sem orientação', conduta: CONDUTA_PADRAO.contraindicado, severidade: pior };
  }
  if (pior === 'grave' || pior === 'moderado') {
    return { codigo: 'liberar_com_alerta', titulo: 'Liberar com alerta', conduta: CONDUTA_PADRAO[pior], severidade: pior };
  }
  return {
    codigo: 'liberar',
    titulo: 'Liberado',
    conduta: pior === 'leve' ? 'Liberar; há uma observação para você conhecer' : 'Nenhum problema encontrado com seus remédios e seu perfil',
    severidade: pior || null,
  };
}

/** D2 — prioriza pacientes: menor índice primeiro; empate, mais achados graves. */
export function priorizarPacientes(lista) {
  const peso = (p) => p.analise.achados.reduce((s, a) => s + a.penalidade * 1000 ** (3 - ordemSeveridade(a.severidade)), 0);
  return [...lista].sort((a, b) => a.analise.indice.valor - b.analise.indice.valor || peso(b) - peso(a));
}
