// Pilar 3 — Alergias: medicamento do mesmo princípio ou classe de uma alergia registrada.
import { achado, norm, maisGrave } from './comum.js';

export function verificarAlergias(meds, paciente, conhecimento) {
  const porMed = new Map();
  for (const alergia of paciente.alergias || []) {
    const regras = conhecimento.alergias.get(norm(alergia)) || [{ termo: norm(alergia), severidade: 'contraindicado' }];
    for (const m of meds) {
      for (const r of regras) {
        if (!m._termos.has(r.termo)) continue;
        const atual = porMed.get(m.id);
        if (atual && maisGrave(atual.r.severidade, r.severidade) === atual.r.severidade) continue;
        porMed.set(m.id, { m, r, alergia });
      }
    }
  }
  return [...porMed.values()].map(({ m, r, alergia }) => {
    const direta = r.severidade === 'contraindicado';
    return achado({
      pilar: 'alergia',
      regra: norm(alergia),
      severidade: r.severidade,
      titulo: direta ? `Alergia a ${alergia}` : `Possível reação cruzada com ${alergia}`,
      medicamentos: [m],
      principios: m.principios,
      mensagem_paciente: direta
        ? `Você tem alergia registrada a ${alergia} e ${m.nome} pertence a esse grupo. Não use sem falar com um profissional.`
        : `Você tem alergia a ${alergia}. ${r.nota || ''} Confirme com o farmacêutico antes de usar ${m.nome}.`.replace(/\s+/g, ' '),
      justificativa: direta
        ? `${m.nome} (${m.principios.join(', ')}) pertence ao grupo da alergia registrada (${alergia}).`
        : `${m.nome}: ${r.nota || 'possível reação cruzada com a alergia registrada.'}`,
      fonte: r.fonte || `Bula do ${m.nome} (Anvisa)`,
    });
  });
}
