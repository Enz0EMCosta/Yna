// Pilar 5 — Dose: dose diária fora da faixa de referência.
import { achado } from './comum.js';

const fmt = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export function verificarDose(meds, conhecimento) {
  const achados = [];
  for (const m of meds) {
    // Combinações (dois princípios num comprimido) têm a dose informada por componente: fora do escopo.
    if (m.se_necessario || m.dose_mg == null || m._principios.size !== 1) continue;
    const [principio] = m._principios;
    const f = conhecimento.faixas.get(principio);
    if (!f) continue;
    const diaria = m.dose_mg * (m.vezes_dia || 1);
    const faixa = `${fmt(f.min)} a ${fmt(f.max_usual)} mg/dia (${f.contexto})`;
    let severidade, titulo, msg, just;
    if (diaria > f.max) {
      severidade = 'grave';
      titulo = `Dose de ${m.nome} acima do máximo`;
      msg = `A dose que você informou (${fmt(diaria)} mg por dia) passa do máximo recomendado. Confirme com o médico ou farmacêutico.`;
      just = `Dose diária de ${fmt(diaria)} mg acima do máximo de ${fmt(f.max)} mg/dia. Faixa usual: ${faixa}.`;
    } else if (diaria > f.max_usual) {
      severidade = 'leve';
      titulo = `Dose de ${m.nome} acima da faixa usual`;
      msg = `Sua dose (${fmt(diaria)} mg por dia) está acima do que costuma ser usado. Vale confirmar na próxima consulta.`;
      just = `Dose diária de ${fmt(diaria)} mg acima da faixa usual de ${faixa}.`;
    } else if (diaria < f.min) {
      severidade = 'leve';
      titulo = `Dose de ${m.nome} abaixo da faixa usual`;
      msg = `Sua dose (${fmt(diaria)} mg por dia) está abaixo do que costuma ser usado. Confira se anotou certo.`;
      just = `Dose diária de ${fmt(diaria)} mg abaixo da faixa usual de ${faixa}.`;
    } else continue;
    achados.push(achado({
      pilar: 'dose', regra: principio, severidade, titulo, medicamentos: [m], principios: m.principios,
      mensagem_paciente: msg, justificativa: just,
      conduta: severidade === 'grave' ? 'Liberar com alerta e encaminhar ao farmacêutico' : 'Apenas informar; confirmar a dose na próxima consulta',
      fonte: f.fonte,
      detalhes: { dose_diaria_mg: diaria, faixa_min: f.min, faixa_usual_max: f.max_usual, faixa_max: f.max },
    }));
  }
  return achados;
}
