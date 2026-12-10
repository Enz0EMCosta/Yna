// Pilar 2 — Duplicidade terapêutica: mesmo princípio ativo (inclusive em combinações) ou mesma classe.
import { achado, juntar, norm } from './comum.js';

export function verificarDuplicidade(meds, conhecimento) {
  const achados = [];
  for (let i = 0; i < meds.length; i++) {
    for (let j = i + 1; j < meds.length; j++) {
      const a = meds[i], b = meds[j];
      const iguais = [...a._principios].filter((p) => b._principios.has(p));
      if (iguais.length) {
        const nomes = iguais.map((p) => a.principios.find((x) => norm(x) === p) || p);
        achados.push(achado({
          pilar: 'duplicidade',
          regra: 'principio',
          severidade: 'grave',
          titulo: `${a.nome} e ${b.nome} repetem ${juntar(nomes)}`,
          medicamentos: [a, b],
          principios: nomes,
          mensagem_paciente: `Os dois têm ${juntar(nomes)}. Usar juntos pode dobrar a dose sem você perceber.`,
          justificativa: `${a.nome} e ${b.nome} contêm o mesmo princípio ativo (${juntar(nomes)}); o uso conjunto soma as doses e aumenta o risco de efeitos adversos.`,
          fonte: 'Bulas dos medicamentos (Anvisa)',
        }));
        continue;
      }
      const classes = [...a._classes].filter((c) => b._classes.has(c) && conhecimento.duplicidadeClasses.has(c));
      if (classes.length) {
        achados.push(achado({
          pilar: 'duplicidade',
          regra: `classe-${classes[0]}`,
          severidade: 'moderado',
          titulo: `${a.nome} e ${b.nome} são da mesma classe`,
          medicamentos: [a, b],
          principios: [...a.principios, ...b.principios],
          mensagem_paciente: 'Esses dois remédios fazem a mesma coisa no corpo. Normalmente se usa só um deles.',
          justificativa: `${a.nome} e ${b.nome} pertencem à mesma classe farmacológica (${juntar(classes)}); a associação raramente traz benefício e soma efeitos adversos.`,
          fonte: 'Base de classes farmacológicas da YNA (conhecimento/classes.json)',
        }));
      }
    }
  }
  return achados;
}
