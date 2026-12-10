// Pilar 4 — Comorbidades: medicamento que agrava ou pede cautela numa condição do paciente.
import { achado, norm } from './comum.js';

// Nomes que o paciente pode digitar e a chave usada na base de conhecimento.
const SINONIMOS = {
  'pressao alta': 'hipertensao', 'hipertensao arterial': 'hipertensao',
  'diabetes mellitus': 'diabetes', 'diabetes tipo 2': 'diabetes', 'diabetes tipo 1': 'diabetes',
  'insuficiencia renal': 'doenca renal', 'doenca renal cronica': 'doenca renal',
  'gravidez': 'gestacao', 'gravida': 'gestacao',
  'cirrose': 'doenca do figado', 'hepatite': 'doenca do figado',
  'ulcera': 'ulcera ou gastrite', 'gastrite': 'ulcera ou gastrite', 'ulcera peptica': 'ulcera ou gastrite',
  'hemofilia': 'problemas de coagulacao', 'disturbio de coagulacao': 'problemas de coagulacao',
  'arritmia': 'arritmia cardiaca', 'convulsao': 'epilepsia', 'convulsoes': 'epilepsia',
};

export function condicoesDoPaciente(paciente) {
  const c = new Set((paciente.comorbidades || []).map(norm).map((x) => SINONIMOS[x] || x));
  if (paciente.idade != null && paciente.idade >= 65) c.add('idoso');
  return c;
}

export function verificarComorbidades(meds, paciente, conhecimento) {
  const condicoes = condicoesDoPaciente(paciente);
  const achados = [];
  for (const regra of conhecimento.contraindicacoes) {
    if (!condicoes.has(regra.comorbidade)) continue;
    for (const m of meds) {
      if (!m._termos.has(regra.alvo)) continue;
      achados.push(achado({
        pilar: 'comorbidade',
        regra: regra.id,
        severidade: regra.severidade,
        titulo: regra.titulo,
        medicamentos: [m],
        principios: m.principios,
        mensagem_paciente: regra.mensagem_paciente,
        justificativa: `${m.nome}: ${regra.justificativa}`,
        conduta: regra.conduta,
        fonte: regra.fonte,
      }));
    }
  }
  return achados;
}
