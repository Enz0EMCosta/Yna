// Pilar 7 — Índice de Segurança: nota de 0 a 100 que mostra quanto cada achado pesou.
export function calcularIndice(achados) {
  const composicao = achados.map((a) => ({ achado_id: a.id, titulo: a.titulo, severidade: a.severidade, penalidade: a.penalidade }));
  const total = composicao.reduce((s, c) => s + c.penalidade, 0);
  const valor = Math.max(0, 100 - total);
  const faixa = valor >= 85 ? 'bom' : valor >= 60 ? 'atencao' : 'risco';
  const rotulo = { bom: 'Bom', atencao: 'Atenção', risco: 'Risco alto' }[faixa];
  return { valor, faixa, rotulo, penalidade_total: total, composicao, formula: `100 − ${total} = ${valor}` };
}
