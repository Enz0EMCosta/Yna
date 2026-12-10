// Converte a base de conhecimento "crua" (JSON ou linhas do banco) na estrutura que o motor usa.
import { norm } from './comum.js';

/**
 * @param {object} cru
 * @param {Record<string,string[]>} cru.classes            princípio -> classes
 * @param {object[]} cru.interacoes                        { id, termos[], severidade, titulo, mensagem_paciente, justificativa, conduta?, fonte, suprime? }
 * @param {object[]} cru.contraindicacoes                  { id, alvo, comorbidade, severidade, ... }
 * @param {object[]} cru.faixas                            { principio, min, max_usual, max, contexto, fonte }
 * @param {Record<string,object[]>} cru.alergias           alergia -> [{ termo, severidade, nota?, fonte? }]
 * @param {string[]} cru.duplicidadeClasses
 */
export function montarConhecimento(cru) {
  const classes = new Map();
  for (const [p, cs] of Object.entries(cru.classes || {})) classes.set(norm(p), cs.map(norm));
  return {
    classes,
    interacoes: (cru.interacoes || []).map((r) => ({ ...r, termos: r.termos.map(norm), suprime: r.suprime || [] })),
    contraindicacoes: (cru.contraindicacoes || []).map((r) => ({ ...r, alvo: norm(r.alvo), comorbidade: norm(r.comorbidade) })),
    faixas: new Map((cru.faixas || []).map((f) => [norm(f.principio), f])),
    alergias: new Map(Object.entries(cru.alergias || {}).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [norm(k), v.map((e) => ({ ...e, termo: norm(e.termo) }))])),
    duplicidadeClasses: new Set((cru.duplicidadeClasses || []).map(norm)),
  };
}

/** Acrescenta a cada medicamento os conjuntos normalizados de princípios, classes e termos. */
export function prepararMedicamentos(prescricoes, conhecimento) {
  return prescricoes.map((p) => {
    const principios = new Set((p.principios || []).map(norm));
    const classes = new Set();
    for (const pr of principios) for (const c of conhecimento.classes.get(pr) || []) classes.add(c);
    return { ...p, _principios: principios, _classes: classes, _termos: new Set([...principios, ...classes]) };
  });
}
