// Pilar 1 — Interação medicamentosa entre princípios ativos ou classes.
import { achado, juntar } from './comum.js';

/**
 * Para cada regra, procura combinações de medicamentos que cubram todos os termos.
 * Uma combinação precisa envolver pelo menos dois medicamentos diferentes
 * (os componentes de um mesmo comprimido combinado não interagem "entre si" para fins de alerta).
 */
export function verificarInteracoes(meds, conhecimento) {
  const brutos = [];
  for (const regra of conhecimento.interacoes) {
    const vistos = new Set();
    for (const combo of combinacoes(regra.termos, meds)) {
      const unicos = [...new Map(combo.map((m) => [m.id, m])).values()];
      if (unicos.length < 2) continue;
      const chave = unicos.map((m) => m.id).sort().join('+');
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      brutos.push({
        regra,
        meds: unicos,
        achado: achado({
          pilar: 'interacao',
          regra: regra.id,
          severidade: regra.severidade,
          titulo: regra.titulo,
          medicamentos: unicos,
          principios: [...new Set(unicos.flatMap((m) => m.principios))],
          mensagem_paciente: regra.mensagem_paciente,
          justificativa: `${juntar(unicos.map((m) => m.nome))}: ${regra.justificativa}`,
          conduta: regra.conduta,
          fonte: regra.fonte,
        }),
      });
    }
  }
  // Uma regra mais forte (ex.: AINE + SRAA + diurético) suprime as mais fracas que ela já cobre.
  return brutos
    .filter((b) => !brutos.some((f) => f !== b && f.regra.suprime.includes(b.regra.id) && b.meds.every((m) => f.meds.some((x) => x.id === m.id))))
    .map((b) => b.achado);
}

function* combinacoes(termos, meds, i = 0, atual = []) {
  if (i === termos.length) { yield atual; return; }
  for (const m of meds) if (m._termos.has(termos[i])) yield* combinacoes(termos, meds, i + 1, [...atual, m]);
}
