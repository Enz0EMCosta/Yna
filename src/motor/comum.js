// Utilidades compartilhadas pelos pilares do motor.

/** Normaliza para comparar: sem acento, minúsculas, espaços simples. */
export const norm = (s) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const SEVERIDADES = ['contraindicado', 'grave', 'moderado', 'leve'];

/** Penalidade de cada severidade no Índice de Segurança. */
export const PENALIDADE = { contraindicado: 40, grave: 25, moderado: 10, leve: 3 };

/** Conduta padrão (D1) quando a regra não traz uma própria. */
export const CONDUTA_PADRAO = {
  contraindicado: 'Não iniciar sem orientação profissional',
  grave: 'Liberar com alerta e encaminhar ao farmacêutico',
  moderado: 'Liberar com alerta e orientação',
  leve: 'Apenas informar',
};

export const ROTULO_SEVERIDADE = { contraindicado: 'Contraindicado', grave: 'Grave', moderado: 'Moderado', leve: 'Leve' };

export const ordemSeveridade = (s) => SEVERIDADES.indexOf(s);
export const maisGrave = (a, b) => (ordemSeveridade(a) <= ordemSeveridade(b) ? a : b);

/** Lista legível: "a", "a e b", "a, b e c". */
export function juntar(lista) {
  const l = [...lista];
  if (l.length <= 1) return l.join('');
  return `${l.slice(0, -1).join(', ')} e ${l.at(-1)}`;
}

/** Monta um achado no formato padrão do motor. */
export function achado({ pilar, regra, severidade, titulo, medicamentos, principios = [], mensagem_paciente, justificativa, conduta, fonte, detalhes }) {
  const ids = medicamentos.map((m) => m.id).sort((a, b) => String(a).localeCompare(String(b)));
  return {
    id: `${pilar}:${regra}:${ids.join('+')}`,
    pilar,
    severidade,
    titulo,
    medicamentos: medicamentos.map((m) => ({ id: m.id, nome: m.nome })),
    principios,
    mensagem_paciente,
    justificativa,
    conduta: conduta || CONDUTA_PADRAO[severidade],
    fonte,
    penalidade: PENALIDADE[severidade],
    ...(detalhes ? { detalhes } : {}),
  };
}
