// Rotas do Sistema de Apoio à Decisão: análise, simulação (D1), painel (D2), análise "e se",
// alternativas, intervenções do farmacêutico e evolução do Índice de Segurança.
import { Router } from 'express';
import { db, transacao } from '../../db/conexao.js';
import { exigeLogin, exigeFarmaceutico, podeAcessarPaciente } from '../auth.js';
import { ErroHttp } from '../erros.js';
import * as v from '../validar.js';
import {
  analisarPaciente, simularParaPaciente, carregarConhecimento, cenarioParaPaciente, validarCenario,
  alternativasParaPaciente, alternativasParaNovo, registrarIndice,
} from '../servicos/analise.js';
import { priorizarPacientes } from '../motor/index.js';
import { prescricoes } from './pacientes.js';
import { cartaoFarmaceutico } from './farmaceutico.js';

export const rotasSad = Router();
rotasSad.use(exigeLogin);

export const CONDUTAS = {
  orientacao: 'Orientei o paciente',
  contato_prescritor: 'Contatei o prescritor',
  troca: 'Troca de medicamento',
  suspensao: 'Suspensão de medicamento',
  ajuste_dose: 'Ajuste de dose ou horário',
  monitorar: 'Monitorar',
  sem_acao: 'Avaliado, sem ação necessária',
};

// Achados e Índice de Segurança do esquema atual.
rotasSad.get('/pacientes/:id/analise', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  const id = Number(req.params.id);
  registrarIndice(id, 'Atualização automática (doses e adesão)');
  res.json(analisarPaciente(id));
});

// D1: avalia um medicamento antes de adicioná-lo (não salva nada). Se houver alerta, sugere opções mais seguras.
rotasSad.post('/pacientes/:id/simular', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  const id = Number(req.params.id);
  const rx = v.prescricao(req.body);
  const r = simularParaPaciente(id, rx);
  const alternativas = r.decisao.codigo === 'liberar' ? [] : alternativasParaNovo(id, rx, r.achados);
  res.json({ ...r, alternativas });
});

// D2: pacientes do farmacêutico ordenados por risco.
rotasSad.get('/painel', (req, res) => {
  exigeFarmaceutico(req.usuario);
  const conhecimento = carregarConhecimento();
  const ids = db.prepare('SELECT id FROM pacientes WHERE farmaceutico_id = ? ORDER BY nome').all(req.usuario.id).map((r) => r.id);
  const abertas = db.prepare("SELECT COUNT(*) AS n FROM intervencoes WHERE paciente_id = ? AND status = 'aberta'");
  const ultima = db.prepare('SELECT MAX(criada_em) AS em FROM intervencoes WHERE paciente_id = ?');
  const lista = ids.map((id) => {
    registrarIndice(id, 'Atualização automática (doses e adesão)', conhecimento);
    return { id, analise: analisarPaciente(id, conhecimento) };
  });
  res.json({
    farmaceutico: cartaoFarmaceutico(req.usuario.id),
    pacientes: priorizarPacientes(lista).map(({ id, analise }) => {
      const contagem = { contraindicado: 0, grave: 0, moderado: 0, leve: 0 };
      for (const a of analise.achados) contagem[a.severidade]++;
      return {
        paciente: { id, nome: analise.paciente.nome, idade: analise.paciente.idade, foto: analise.paciente.foto, comorbidades: analise.paciente.comorbidades, alergias: analise.paciente.alergias },
        n_medicamentos: analise.n_medicamentos,
        indice: { valor: analise.indice.valor, faixa: analise.indice.faixa, rotulo: analise.indice.rotulo },
        contagem,
        adesao_7d: analise.adesao.d7,
        achados: analise.achados,
        intervencoes_abertas: abertas.get(id).n,
        ultima_intervencao: ultima.get(id).em,
      };
    }),
  });
});

// Análise "e se": índice e alertas de um cenário (retirar, trocar, alterar ou adicionar), sem salvar.
rotasSad.post('/pacientes/:id/cenario', (req, res) => {
  exigeFarmaceutico(req.usuario);
  podeAcessarPaciente(req.usuario, req.params.id);
  res.json(cenarioParaPaciente(Number(req.params.id), req.body));
});

// Alternativas para um alerta: trocas com a mesma finalidade ou suspensão, testadas no motor.
rotasSad.get('/pacientes/:id/alternativas', (req, res) => {
  exigeFarmaceutico(req.usuario);
  podeAcessarPaciente(req.usuario, req.params.id);
  res.json(alternativasParaPaciente(Number(req.params.id), v.texto(req.query.achado, 'o alerta', { max: 300 })));
});

// Evolução do índice.
rotasSad.get('/pacientes/:id/historico', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  res.json(db.prepare('SELECT valor, motivo, em FROM indice_historico WHERE paciente_id = ? ORDER BY em, id').all(Number(req.params.id)));
});

// ---------- intervenções ----------
const intervencoes = (pacienteId, { naoVistas = false } = {}) => {
  const cartoes = new Map();
  return db.prepare(`
    SELECT i.*, u.nome AS farmaceutico FROM intervencoes i LEFT JOIN usuarios u ON u.id = i.farmaceutico_id
    WHERE i.paciente_id = ? ${naoVistas ? 'AND i.vista_paciente_em IS NULL' : ''} ORDER BY i.criada_em DESC, i.id DESC`).all(pacienteId)
    .map((i) => {
      if (!cartoes.has(i.farmaceutico_id)) cartoes.set(i.farmaceutico_id, cartaoFarmaceutico(i.farmaceutico_id));
      return {
        ...i, conduta_rotulo: CONDUTAS[i.conduta] || i.conduta, mudancas: i.mudancas ? JSON.parse(i.mudancas) : [],
        farmaceutico_cartao: cartoes.get(i.farmaceutico_id),
      };
    });
};

// Avisos para o paciente: intervenções que mudaram o tratamento ou trouxeram uma orientação e que ele ainda não viu.
rotasSad.get('/pacientes/:id/avisos', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  if (req.usuario.papel !== 'paciente') return res.json([]);
  res.json(intervencoes(Number(req.params.id), { naoVistas: true }).filter((i) => i.mudancas.length || i.nota).reverse());
});

rotasSad.post('/intervencoes/:id/visto', (req, res) => {
  const i = db.prepare('SELECT id, paciente_id FROM intervencoes WHERE id = ?').get(Number(req.params.id));
  if (!i) throw new ErroHttp(404, 'Aviso não encontrado.');
  if (req.usuario.papel !== 'paciente' || req.usuario.paciente_id !== i.paciente_id) throw new ErroHttp(403, 'Só o paciente pode marcar este aviso como lido.');
  db.prepare("UPDATE intervencoes SET vista_paciente_em = COALESCE(vista_paciente_em, datetime('now', 'localtime')) WHERE id = ?").run(i.id);
  res.json({ ok: true });
});

rotasSad.get('/pacientes/:id/intervencoes', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  res.json(intervencoes(Number(req.params.id)));
});

rotasSad.post('/pacientes/:id/intervencoes', (req, res) => {
  exigeFarmaceutico(req.usuario);
  podeAcessarPaciente(req.usuario, req.params.id);
  const pid = Number(req.params.id);
  const b = req.body || {};
  if (!CONDUTAS[b.conduta]) throw new ErroHttp(400, 'Escolha a conduta.');
  const nota = v.texto(b.nota, 'a nota', { max: 1000, opcional: true });
  const analise = analisarPaciente(pid);
  const achado = b.achado_id ? analise.achados.find((a) => a.id === b.achado_id) : null;
  if (b.achado_id && !achado) throw new ErroHttp(409, 'Este alerta não existe mais no esquema atual. Atualize a página.');
  const cenario = b.aplicar ? validarCenario(pid, b.aplicar) : null;

  const id = transacao(() => {
    const mudancas = cenario ? aplicarNoEsquema(pid, cenario) : [];
    const depois = registrarIndice(pid, `Intervenção: ${CONDUTAS[b.conduta]}${mudancas.length ? ` (${mudancas.join('; ')})` : ''}`);
    const resolvido = achado && !analisarPaciente(pid).achados.some((a) => a.id === achado.id);
    const status = b.status === 'resolvida' || resolvido ? 'resolvida' : 'aberta';
    return Number(db.prepare(`
      INSERT INTO intervencoes (paciente_id, farmaceutico_id, achado_id, achado_titulo, severidade, conduta, nota, mudancas, indice_antes, indice_depois, status, resolvida_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'resolvida' THEN datetime('now', 'localtime') END)`)
      .run(pid, req.usuario.id, achado?.id ?? null, achado?.titulo ?? null, achado?.severidade ?? null, b.conduta, nota,
        JSON.stringify(mudancas), analise.indice.valor, depois, status, status).lastInsertRowid);
  });
  res.status(201).json(intervencoes(pid).find((i) => i.id === id));
});

rotasSad.patch('/intervencoes/:id', (req, res) => {
  exigeFarmaceutico(req.usuario);
  const i = db.prepare('SELECT id, paciente_id FROM intervencoes WHERE id = ?').get(Number(req.params.id));
  if (!i) throw new ErroHttp(404, 'Intervenção não encontrada.');
  podeAcessarPaciente(req.usuario, i.paciente_id);
  const status = req.body?.status;
  if (!['aberta', 'resolvida'].includes(status)) throw new ErroHttp(400, 'Status inválido.');
  db.prepare("UPDATE intervencoes SET status = ?, resolvida_em = CASE WHEN ? = 'resolvida' THEN datetime('now', 'localtime') END WHERE id = ?").run(status, status, i.id);
  res.json(intervencoes(i.paciente_id).find((x) => x.id === i.id));
});

/** Aplica um cenário validado na lista do paciente. Medicamentos retirados ou trocados são encerrados (não apagados). */
function aplicarNoEsquema(pid, c) {
  const atuais = new Map(prescricoes(pid).map((p) => [p.id, p]));
  const encerrar = db.prepare("UPDATE prescricoes SET fim = date('now', 'localtime', '-1 day') WHERE id = ?");
  const inserir = db.prepare('INSERT INTO prescricoes (paciente_id, medicamento_id, dose_mg, vezes_dia, horarios, se_necessario) VALUES (?, ?, ?, ?, ?, ?)');
  const mudancas = [];
  const doseTxt = (mg) => (mg == null ? '' : ` ${Number(mg).toLocaleString('pt-BR')} mg`);
  for (const id of c.remover) { encerrar.run(id); mudancas.push(`Suspenso: ${atuais.get(id).nome}`); }
  for (const a of c.alterar) {
    db.prepare('UPDATE prescricoes SET dose_mg = ?, vezes_dia = ?, horarios = ?, se_necessario = ? WHERE id = ?')
      .run(a.dose_mg, a.vezes_dia, JSON.stringify(a.horarios), a.se_necessario ? 1 : 0, a.id);
    mudancas.push(`Ajustado: ${atuais.get(a.id).nome}${doseTxt(a.dose_mg)}${a.se_necessario ? ', quando precisar' : `, ${a.horarios.join(' e ')}`}`);
  }
  for (const t of c.trocar) {
    const velho = atuais.get(t.id);
    encerrar.run(t.id);
    inserir.run(pid, t.medicamento_id, t.dose_mg, velho.vezes_dia, JSON.stringify(velho.horarios), velho.se_necessario ? 1 : 0);
    mudancas.push(`Trocado: ${velho.nome} → ${t.nome}`);
  }
  for (const n of c.adicionar) {
    inserir.run(pid, n.medicamento_id, n.dose_mg, n.vezes_dia, JSON.stringify(n.horarios), n.se_necessario ? 1 : 0);
    mudancas.push(`Adicionado: ${n.nome}${doseTxt(n.dose_mg)}`);
  }
  return mudancas;
}
