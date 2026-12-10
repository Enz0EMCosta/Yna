// Casos de teste clínicos C1–C12 (README, seção 8). Rodar: npm test
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { analisar, simular } from '../src/motor/index.js';
import { montarConhecimento } from '../src/motor/conhecimento.js';
import { calcularAdesao } from '../src/motor/adesao.js';
import { lerArquivosConhecimento, lerCatalogo, lerAlternativas } from '../src/base-conhecimento.js';
import { compararCenario, sugerirAlternativas, montarSubstitutos } from '../src/motor/alternativas.js';
import { norm } from '../src/motor/comum.js';

const conhecimento = montarConhecimento(lerArquivosConhecimento());
const catalogo = lerCatalogo();
let seq = 0;

/** Monta uma prescrição a partir do nome no catálogo curado. */
function rx(nome, dose_mg = null, vezes_dia = 1, horarios = [], extra = {}) {
  const m = catalogo.find((c) => c.nome === nome);
  assert.ok(m, `medicamento fora do catálogo: ${nome}`);
  return { id: ++seq, nome, principios: m.principios, dose_mg, vezes_dia, horarios, se_necessario: false, inicio: '2026-12-09', ...extra }; // começa hoje: sem histórico de adesão
}

const anaLuiza = () => ({
  paciente: { idade: 62, peso_kg: 71, comorbidades: ['Hipertensão', 'Diabetes', 'Asma'], alergias: [] },
  prescricoes: [
    rx('Metformina', 500, 2, ['08:00', '20:00']),
    rx('Hidroclorotiazida', 50, 1, ['08:00']),
    rx('Losartana Potássica', 50, 2, ['08:00', '20:00']),
    rx('Sinvastatina', 40, 1, ['21:00']),
    rx('Salbutamol', null, 1, [], { se_necessario: true }),
  ],
  doses: [],
  conhecimento,
  agora: new Date(2026, 11, 9, 7, 0), // antes da primeira dose do dia: adesão sem amostra
});

const novo = (nome, dose, vezes = 1, horarios = ['08:00']) => {
  const r = rx(nome, dose, vezes, horarios);
  delete r.id;
  return r;
};
const temAchado = (achados, pilar, severidade, trecho) =>
  achados.some((a) => a.pilar === pilar && a.severidade === severidade && (!trecho || JSON.stringify(a).toLowerCase().includes(trecho.toLowerCase())));

describe('D1 — simulação antes de adicionar', () => {
  test('C1 · Clorana: mesmo princípio ativo da Hidroclorotiazida', () => {
    const r = simular(anaLuiza(), novo('Clorana', 25));
    assert.ok(temAchado(r.achados, 'duplicidade', 'grave', 'hidroclorotiazida'));
    assert.equal(r.decisao.codigo, 'liberar_com_alerta');
  });

  test('C2 · Losartana + Hidroclorotiazida: os dois princípios já estão no esquema', () => {
    const r = simular(anaLuiza(), novo('Losartana + Hidroclorotiazida', null));
    const dup = r.achados.filter((a) => a.pilar === 'duplicidade' && a.regra !== undefined);
    const nomes = r.achados.filter((a) => a.pilar === 'duplicidade').flatMap((a) => a.principios);
    assert.ok(nomes.includes('losartana') && nomes.includes('hidroclorotiazida'), JSON.stringify(dup));
  });

  test('C3 · Captopril: grave, duplo bloqueio do SRAA com Losartana', () => {
    const r = simular(anaLuiza(), novo('Captopril', 25, 2, ['08:00', '20:00']));
    assert.ok(temAchado(r.achados, 'interacao', 'grave', 'duplo bloqueio'));
    assert.equal(r.decisao.codigo, 'liberar_com_alerta');
    assert.equal(r.decisao.severidade, 'grave');
  });

  test('C4 · Claritromicina: contraindicada com Sinvastatina', () => {
    const r = simular(anaLuiza(), novo('Claritromicina', 500, 2, ['08:00', '20:00']));
    assert.ok(temAchado(r.achados, 'interacao', 'contraindicado', 'sinvastatina'));
    assert.equal(r.decisao.codigo, 'nao_iniciar');
  });

  test('C5 · Ibuprofeno: AINE + BRA + diurético (grave) e AINE em hipertensa', () => {
    const r = simular(anaLuiza(), novo('Ibuprofeno', 400, 3, ['08:00', '14:00', '20:00']));
    assert.ok(temAchado(r.achados, 'interacao', 'grave', 'lesão renal'));
    assert.ok(temAchado(r.achados, 'comorbidade', 'moderado', 'pressão'));
    // a regra tripla suprime as duplas que ela já cobre
    assert.ok(!r.achados.some((a) => a.id.startsWith('interacao:aine-sraa:') || a.id.startsWith('interacao:aine-diuretico:')));
  });

  test('C6 · Alergia a penicilinas + Amoxicilina: contraindicado', () => {
    const ctx = anaLuiza();
    ctx.paciente.alergias = ['Penicilinas'];
    const r = simular(ctx, novo('Amoxicilina', 500, 3, ['08:00', '16:00', '23:00']));
    assert.ok(temAchado(r.achados, 'alergia', 'contraindicado', 'penicilinas'));
    assert.equal(r.decisao.codigo, 'nao_iniciar');
  });

  test('C7 · Empagliflozina: moderado, efeito diurético somado', () => {
    const r = simular(anaLuiza(), novo('Empagliflozina', 25));
    assert.ok(temAchado(r.achados, 'interacao', 'moderado', 'diurético'));
  });

  test('C12 · Paracetamol: sem achados, liberar', () => {
    const r = simular(anaLuiza(), novo('Paracetamol', 750, 3, ['08:00', '14:00', '20:00']));
    assert.deepEqual(r.achados, []);
    assert.equal(r.decisao.codigo, 'liberar');
    assert.equal(r.indice_com_novo.valor, r.indice_atual.valor);
  });
});

describe('Esquema atual da Ana Luiza', () => {
  const { achados, indice } = analisar(anaLuiza());

  test('C8 · Salbutamol + Hidroclorotiazida: moderado, risco de hipocalemia', () => {
    assert.ok(temAchado(achados, 'interacao', 'moderado', 'potássio'));
  });

  test('C9 · Tiazídico em diabética: moderado, monitorar glicemia', () => {
    assert.ok(temAchado(achados, 'comorbidade', 'moderado', 'glicemia'));
  });

  test('C10 · Hidroclorotiazida 50 mg/dia acima da faixa usual (12,5 a 25 mg)', () => {
    const a = achados.find((x) => x.pilar === 'dose');
    assert.ok(a, 'esperava um achado de dose');
    assert.equal(a.detalhes.dose_diaria_mg, 50);
    assert.equal(a.severidade, 'leve');
  });

  test('Índice = 100 − 10 − 10 − 3 = 77, com a composição explicada', () => {
    assert.equal(achados.length, 3);
    assert.equal(indice.valor, 77);
    assert.equal(indice.composicao.reduce((s, c) => s + c.penalidade, 0), 23);
    assert.equal(indice.faixa, 'atencao');
  });

  test('Achados ordenados do mais grave para o mais leve', () => {
    const ordem = ['contraindicado', 'grave', 'moderado', 'leve'];
    const idx = achados.map((a) => ordem.indexOf(a.severidade));
    assert.deepEqual(idx, [...idx].sort((a, b) => a - b));
  });

  test('Todo achado é explicável: o quê, por quê, quão grave, o que fazer e fonte', () => {
    for (const a of achados) for (const k of ['titulo', 'mensagem_paciente', 'justificativa', 'severidade', 'conduta', 'fonte']) assert.ok(a[k], `${a.id} sem ${k}`);
  });
});

describe('Adesão', () => {
  const prescricao = { id: 1, horarios: ['08:00'], se_necessario: false, inicio: '2026-11-01' };
  const agora = new Date(2026, 11, 9, 21, 0);
  const doses = [3, 4, 5, 6, 7, 8, 9].filter((d) => d !== 5).map((d) => ({ prescricao_id: 1, horario: '08:00', tomada_em: `2026-12-0${d} 08:05:00` }));

  test('C11 · 6 de 7 doses confirmadas na semana = 86%, sem penalidade', () => {
    const r = calcularAdesao([prescricao], doses, agora, 7);
    assert.deepEqual([r.confirmadas, r.esperadas, r.percentual], [6, 7, 86]);
    const ctx = { ...anaLuiza(), prescricoes: [{ ...rx('Paracetamol', 750, 1, ['08:00']), ...prescricao }], doses, agora };
    assert.ok(!analisar(ctx).achados.some((a) => a.pilar === 'adesao'));
  });

  test('Adesão abaixo de 80% desconta 10 pontos', () => {
    const poucas = doses.slice(0, 3);
    const ctx = { ...anaLuiza(), prescricoes: [{ ...rx('Paracetamol', 750, 1, ['08:00']), ...prescricao }], doses: poucas, agora };
    const r = analisar(ctx);
    const a = r.achados.find((x) => x.pilar === 'adesao');
    assert.ok(a);
    assert.equal(a.penalidade, 10);
    assert.equal(r.indice.valor, 90);
  });

  test('Dose de hoje só entra na conta quando é confirmada (o dia ainda não acabou)', () => {
    const rx = { ...prescricao, inicio: '2026-12-09', horarios: ['08:00', '20:00'] };
    const semMarcar = calcularAdesao([rx], [], new Date(2026, 11, 9, 21, 0), 7);
    assert.equal(semMarcar.esperadas, 0);
    const marcou = calcularAdesao([rx], [{ prescricao_id: rx.id, horario: '08:00', tomada_em: '2026-12-09 08:05:00' }], new Date(2026, 11, 9, 21, 0), 7);
    assert.deepEqual([marcou.esperadas, marcou.confirmadas], [1, 1]);
  });
});

describe('Outras regras da base', () => {
  test('Duplicidade de classe: Sinvastatina + Atorvastatina (estatinas)', () => {
    const r = simular(anaLuiza(), novo('Atorvastatina Cálcica', 20));
    assert.ok(temAchado(r.achados, 'duplicidade', 'moderado', 'estatina'));
  });

  test('Combinação no mesmo comprimido não gera interação consigo mesma', () => {
    const ctx = { ...anaLuiza(), prescricoes: [rx('Losartana + Hidroclorotiazida')] };
    assert.deepEqual(analisar(ctx).achados.filter((a) => a.pilar === 'interacao'), []);
  });

  test('Idoso (65+) com anti-inflamatório recebe alerta pelos Critérios de Beers', () => {
    const ctx = { ...anaLuiza(), paciente: { idade: 74, comorbidades: [], alergias: [] }, prescricoes: [rx('Diclofenaco Sódico', 50, 2, ['08:00', '20:00'])] };
    assert.ok(temAchado(analisar(ctx).achados, 'comorbidade', 'moderado', 'beers'));
  });

  test('Dose acima do máximo é grave', () => {
    const ctx = { ...anaLuiza(), prescricoes: [rx('Paracetamol', 1000, 5, ['06:00', '10:00', '14:00', '18:00', '22:00'])] };
    assert.ok(temAchado(analisar(ctx).achados, 'dose', 'grave'));
  });

  test('Comorbidade digitada com outro nome é reconhecida (pressão alta)', () => {
    const ctx = { ...anaLuiza(), paciente: { idade: 50, comorbidades: ['Pressão alta'], alergias: [] }, prescricoes: [rx('Ibuprofeno', 400, 1, ['08:00'])] };
    assert.ok(temAchado(analisar(ctx).achados, 'comorbidade', 'moderado', 'pressão'));
  });

  test('Anti-inflamatório em quem tem úlcera ou gastrite é grave', () => {
    const ctx = { ...anaLuiza(), paciente: { idade: 40, comorbidades: ['Gastrite'], alergias: [] }, prescricoes: [rx('Ibuprofeno', 400, 1, ['08:00'])] };
    assert.ok(temAchado(analisar(ctx).achados, 'comorbidade', 'grave', 'estômago'));
  });

  test('Alergia a cefalosporinas bloqueia a cefalexina', () => {
    const ctx = { ...anaLuiza(), paciente: { idade: 30, comorbidades: [], alergias: ['Cefalosporinas'] } };
    const r = simular(ctx, novo('Cefalexina', 500, 4, ['06:00', '12:00', '18:00', '23:00']));
    assert.equal(r.decisao.codigo, 'nao_iniciar');
  });
});

describe('Análise "e se" e alternativas', () => {
  const substitutos = montarSubstitutos(lerAlternativas());
  // Candidatos: só o catálogo curado (produtos de um princípio).
  const candidatoDe = (p) => {
    const m = catalogo.find((c) => c.principios.length === 1 && norm(c.principios[0]) === p);
    return m ? { medicamento_id: m.nome, nome: m.nome, principios: m.principios, origem: 'curado' } : null;
  };
  const joseCarlos = () => ({
    ...anaLuiza(),
    paciente: { idade: 74, comorbidades: ['Hipertensão', 'Doença renal'], alergias: [] },
    prescricoes: [rx('Losartana Potássica', 50, 1, ['08:00']), rx('Hidroclorotiazida', 25, 1, ['08:00']), rx('Ibuprofeno', 600, 3, ['08:00', '14:00', '20:00'])],
  });

  test('Cenário: retirar o anti-inflamatório resolve os alertas dele e sobe o índice', () => {
    const ctx = joseCarlos();
    const ibu = ctx.prescricoes[2];
    const r = compararCenario(ctx, { remover: [ibu.id] });
    assert.ok(r.delta > 0);
    assert.ok(r.resolvidos.some((a) => a.titulo.toLowerCase().includes('anti-inflamatório')));
    assert.equal(r.novos.length, 0);
  });

  test('Alternativa ao ibuprofeno na doença renal: analgésico simples, testado no motor', () => {
    const ctx = joseCarlos();
    const alvo = analisar(ctx).achados.find((a) => a.id.startsWith('comorbidade:aine-renal'));
    const { alternativas } = sugerirAlternativas(ctx, alvo.id, { substitutos, candidatoDe });
    const trocas = alternativas.filter((a) => a.tipo === 'trocar').map((a) => a.entra.nome);
    assert.ok(trocas.includes('Paracetamol') && trocas.includes('Dipirona'), JSON.stringify(trocas));
    assert.ok(!trocas.includes('Diclofenaco Sódico'), 'outro AINE não resolve o alerta');
    assert.ok(alternativas.every((a) => a.valida && a.indice_depois > a.indice_antes));
  });

  test('Sinvastatina + Claritromicina: sugere antibiótico sem interação no lugar do novo', () => {
    const ctx = anaLuiza();
    ctx.prescricoes = [...ctx.prescricoes, { ...novo('Claritromicina', 500, 2, ['08:00', '20:00']), id: 'novo', simulado: true }];
    const alvo = analisar(ctx).achados.find((a) => a.severidade === 'contraindicado');
    const { alternativas } = sugerirAlternativas(ctx, alvo.id, { substitutos, candidatoDe, somenteMed: 'novo', suspender: false });
    assert.ok(alternativas.length > 0);
    assert.ok(alternativas.every((a) => a.tipo === 'trocar' && a.sai.id === 'novo'));
    assert.ok(alternativas.some((a) => a.entra.nome === 'Amoxicilina'));
  });

  test('Alergia a penicilinas: amoxicilina não aparece como alternativa', () => {
    const ctx = { ...anaLuiza(), paciente: { idade: 30, comorbidades: [], alergias: ['Penicilinas'] }, prescricoes: [rx('Sinvastatina', 20, 1, ['21:00'])] };
    ctx.prescricoes.push({ ...novo('Claritromicina', 500, 2, ['08:00', '20:00']), id: 'novo', simulado: true });
    const alvo = analisar(ctx).achados.find((a) => a.severidade === 'contraindicado');
    const { alternativas } = sugerirAlternativas(ctx, alvo.id, { substitutos, candidatoDe, somenteMed: 'novo', suspender: false });
    assert.ok(!alternativas.some((a) => a.entra.nome === 'Amoxicilina'));
  });
});
