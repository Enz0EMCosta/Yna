// Pilar 6 — Adesão: percentual de doses confirmadas nos últimos 7 e 30 dias.
import { achado } from './comum.js';

export const LIMIAR_ADESAO = 80;     // abaixo disso, penaliza o índice
export const MINIMO_DOSES = 5;       // com menos doses esperadas, a amostra é pequena demais para julgar

const dataLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * @param {object[]} prescricoes  { id, horarios[], se_necessario, inicio:'AAAA-MM-DD', simulado? }
 * @param {object[]} doses        { prescricao_id, horario, tomada_em:'AAAA-MM-DD HH:MM:SS' }
 * @param {Date} agora
 */
export function calcularAdesao(prescricoes, doses, agora, dias) {
  const hoje = dataLocal(agora);
  const inicioJanela = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - (dias - 1));
  let esperadas = 0, confirmadas = 0;
  for (const p of prescricoes) {
    if (p.se_necessario || p.simulado || !p.horarios?.length) continue;
    const tomadas = new Set(doses.filter((d) => d.prescricao_id === p.id && d.horario).map((d) => `${d.tomada_em.slice(0, 10)} ${d.horario}`));
    for (let d = new Date(inicioJanela); dataLocal(d) <= hoje; d.setDate(d.getDate() + 1)) {
      const dia = dataLocal(d);
      if (p.inicio && dia < p.inicio) continue;
      for (const h of p.horarios) {
        const tomou = tomadas.has(`${dia} ${h}`);
        // Hoje ainda não acabou: a dose de hoje só entra na conta quando é confirmada.
        // Assim o índice não cai durante o dia só porque a pessoa ainda não marcou "Tomei".
        if (dia === hoje && !tomou) continue;
        esperadas++;
        if (tomou) confirmadas++;
      }
    }
  }
  return { dias, esperadas, confirmadas, percentual: esperadas ? Math.round((confirmadas / esperadas) * 100) : null };
}

export function resumoAdesao(prescricoes, doses, agora) {
  return { d7: calcularAdesao(prescricoes, doses, agora, 7), d30: calcularAdesao(prescricoes, doses, agora, 30) };
}

export function verificarAdesao(resumo) {
  const { d7 } = resumo;
  if (d7.esperadas < MINIMO_DOSES || d7.percentual >= LIMIAR_ADESAO) return [];
  return [achado({
    pilar: 'adesao',
    regra: '7d',
    severidade: 'moderado',
    titulo: 'Doses esquecidas nesta semana',
    medicamentos: [],
    mensagem_paciente: `Você confirmou ${d7.confirmadas} de ${d7.esperadas} doses nos últimos 7 dias (${d7.percentual}%). Lembretes e uma rotina fixa ajudam.`,
    justificativa: `Adesão de ${d7.percentual}% nos últimos 7 dias, abaixo do limiar de ${LIMIAR_ADESAO}%. Baixa adesão reduz o efeito do tratamento.`,
    conduta: 'Orientar o paciente e investigar o motivo das falhas',
    fonte: 'Critério da YNA: adesão mínima de 80% das doses',
    detalhes: d7,
  })];
}
