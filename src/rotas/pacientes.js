import { Router } from 'express';
import { db, transacao } from '../../db/conexao.js';
import { exigeLogin, podeAcessarPaciente } from '../auth.js';
import { ErroHttp } from '../erros.js';
import * as v from '../validar.js';
import { norm } from '../motor/comum.js';
import { registrarIndice } from '../servicos/analise.js';
import { cartaoFarmaceutico } from './farmaceutico.js';

export const rotasPacientes = Router();
rotasPacientes.use(exigeLogin);

export function perfil(id) {
  const p = db.prepare('SELECT id, nome, idade, peso_kg, limitacao_visual, limitacao_cognitiva, foto FROM pacientes WHERE id = ?').get(id);
  if (!p) throw new ErroHttp(404, 'Paciente não encontrado.');
  p.limitacao_visual = !!p.limitacao_visual;
  p.limitacao_cognitiva = !!p.limitacao_cognitiva;
  p.comorbidades = db.prepare('SELECT comorbidade FROM paciente_comorbidades WHERE paciente_id = ? ORDER BY 1').all(id).map((r) => r.comorbidade);
  p.alergias = db.prepare('SELECT alergia FROM paciente_alergias WHERE paciente_id = ? ORDER BY 1').all(id).map((r) => r.alergia);
  p.farmaceutico = cartaoFarmaceutico(db.prepare('SELECT farmaceutico_id FROM pacientes WHERE id = ?').get(id).farmaceutico_id);
  return p;
}

export function prescricoes(pacienteId) {
  return db.prepare(`
    SELECT p.id, p.medicamento_id, m.nome, m.apresentacao, m.classe_terapeutica,
           (SELECT group_concat(principio, ', ') FROM medicamento_principios WHERE medicamento_id = m.id) AS principios,
           p.dose_mg, p.vezes_dia, p.horarios, p.se_necessario, p.inicio
    FROM prescricoes p JOIN medicamentos m ON m.id = p.medicamento_id
    WHERE p.paciente_id = ? AND (p.fim IS NULL OR p.fim >= date('now', 'localtime'))
    ORDER BY m.nome`).all(pacienteId)
    .map((r) => ({ ...r, horarios: JSON.parse(r.horarios), se_necessario: !!r.se_necessario }));
}

function donoDaPrescricao(req) {
  const rx = db.prepare('SELECT id, paciente_id, horarios FROM prescricoes WHERE id = ?').get(req.params.id);
  if (!rx) throw new ErroHttp(404, 'Medicamento não encontrado na sua lista.');
  podeAcessarPaciente(req.usuario, rx.paciente_id);
  return rx;
}

// Catálogo
rotasPacientes.get('/medicamentos', (req, res) => {
  const busca = String(req.query.busca || '').trim();
  if (busca.length < 2) return res.json([]);
  // Cada palavra digitada precisa aparecer no nome ou nos princípios, sem ligar para acento.
  const palavras = norm(busca).replace(/[%_]/g, '').split(' ').filter(Boolean).slice(0, 5);
  if (!palavras.length) return res.json([]);
  const onde = palavras.map(() => 'm.busca LIKE ?').join(' AND ');
  res.json(db.prepare(`
    SELECT m.id, m.nome, m.apresentacao, m.classe_terapeutica, m.origem,
           (SELECT group_concat(principio, ', ') FROM medicamento_principios WHERE medicamento_id = m.id) AS principios
    FROM medicamentos m
    WHERE ${onde}
    ORDER BY (m.busca LIKE ?) DESC, (m.origem = 'curado') DESC, length(m.nome), m.nome
    LIMIT 30`).all(...palavras.map((p) => `%${p}%`), `${palavras[0]}%`));
});

// Perfil
rotasPacientes.get('/pacientes/:id', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  res.json(perfil(req.params.id));
});

rotasPacientes.put('/pacientes/:id', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  const id = Number(req.params.id);
  const atual = perfil(id);
  const b = req.body || {};
  const nome = b.nome !== undefined ? v.texto(b.nome, 'o nome', { min: 2, max: 80 }) : atual.nome;
  const idade = b.idade !== undefined ? v.numero(b.idade, 'a idade', { min: 0, max: 120, inteiro: true }) : atual.idade;
  const peso = b.peso_kg !== undefined ? v.numero(b.peso_kg, 'o peso', { min: 1, max: 400, opcional: true }) : atual.peso_kg;
  const visual = b.limitacao_visual !== undefined ? (b.limitacao_visual === true ? 1 : 0) : (atual.limitacao_visual ? 1 : 0);
  const foto = b.foto !== undefined ? v.foto(b.foto) : atual.foto;
  transacao(() => {
    db.prepare('UPDATE pacientes SET nome = ?, idade = ?, peso_kg = ?, limitacao_visual = ?, foto = ? WHERE id = ?').run(nome, idade, peso, visual, foto, id);
    if (b.comorbidades !== undefined) {
      db.prepare('DELETE FROM paciente_comorbidades WHERE paciente_id = ?').run(id);
      for (const c of v.lista(b.comorbidades, 'comorbidades')) db.prepare('INSERT INTO paciente_comorbidades VALUES (?, ?)').run(id, c);
    }
    if (b.alergias !== undefined) {
      db.prepare('DELETE FROM paciente_alergias WHERE paciente_id = ?').run(id);
      for (const a of v.lista(b.alergias, 'alergias')) db.prepare('INSERT INTO paciente_alergias VALUES (?, ?)').run(id, a);
    }
  });
  registrarIndice(id, 'Perfil atualizado (condições ou alergias)');
  res.json(perfil(id));
});

// Medicamentos do paciente
rotasPacientes.get('/pacientes/:id/prescricoes', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  res.json(prescricoes(req.params.id));
});

rotasPacientes.post('/pacientes/:id/prescricoes', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  const rx = v.prescricao(req.body);
  if (!db.prepare('SELECT 1 FROM medicamentos WHERE id = ?').get(rx.medicamento_id)) throw new ErroHttp(404, 'Medicamento não encontrado no catálogo.');
  const { lastInsertRowid } = db.prepare(
    'INSERT INTO prescricoes (paciente_id, medicamento_id, dose_mg, vezes_dia, horarios, se_necessario) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(req.params.id, rx.medicamento_id, rx.dose_mg, rx.vezes_dia, JSON.stringify(rx.horarios), rx.se_necessario ? 1 : 0);
  const novo = prescricoes(req.params.id).find((p) => p.id === Number(lastInsertRowid));
  registrarIndice(Number(req.params.id), `Medicamento adicionado: ${novo.nome}`);
  res.status(201).json(novo);
});

// Editar dose e horários de um medicamento da lista (o medicamento em si não muda).
rotasPacientes.put('/prescricoes/:id', (req, res) => {
  const atual = donoDaPrescricao(req);
  const medId = db.prepare('SELECT medicamento_id FROM prescricoes WHERE id = ?').get(atual.id).medicamento_id;
  const rx = v.prescricao({ ...req.body, medicamento_id: medId });
  db.prepare('UPDATE prescricoes SET dose_mg = ?, vezes_dia = ?, horarios = ?, se_necessario = ? WHERE id = ?')
    .run(rx.dose_mg, rx.vezes_dia, JSON.stringify(rx.horarios), rx.se_necessario ? 1 : 0, atual.id);
  const editado = prescricoes(atual.paciente_id).find((p) => p.id === atual.id);
  registrarIndice(atual.paciente_id, `Dose ou horário alterado: ${editado.nome}`);
  res.json(editado);
});

rotasPacientes.delete('/prescricoes/:id', (req, res) => {
  const rx = donoDaPrescricao(req);
  const nome = prescricoes(rx.paciente_id).find((p) => p.id === rx.id)?.nome;
  db.prepare('DELETE FROM prescricoes WHERE id = ?').run(req.params.id);
  registrarIndice(rx.paciente_id, `Medicamento retirado: ${nome || 'medicamento'}`);
  res.json({ ok: true });
});

// Doses de hoje e registro de dose (base do pilar de adesão)
rotasPacientes.get('/pacientes/:id/hoje', (req, res) => {
  podeAcessarPaciente(req.usuario, req.params.id);
  const tomadas = db.prepare(`
    SELECT d.id, d.prescricao_id, d.horario, d.tomada_em FROM doses_registradas d
    JOIN prescricoes p ON p.id = d.prescricao_id
    WHERE p.paciente_id = ? AND date(d.tomada_em) = date('now', 'localtime')`).all(req.params.id);
  const itens = [];
  for (const rx of prescricoes(req.params.id)) {
    for (const h of rx.horarios) {
      const dose = tomadas.find((t) => t.prescricao_id === rx.id && t.horario === h);
      itens.push({ prescricao_id: rx.id, nome: rx.nome, dose_mg: rx.dose_mg, horario: h, tomada: !!dose, dose_id: dose?.id ?? null, tomada_em: dose?.tomada_em ?? null });
    }
  }
  itens.sort((a, b) => a.horario.localeCompare(b.horario) || a.nome.localeCompare(b.nome));
  res.json(itens);
});

rotasPacientes.post('/prescricoes/:id/doses', (req, res) => {
  const rx = donoDaPrescricao(req);
  const h = req.body?.horario == null ? null : v.horario(req.body.horario);
  if (h && !JSON.parse(rx.horarios).includes(h)) throw new ErroHttp(400, 'Este horário não faz parte da prescrição.');
  if (h && db.prepare("SELECT 1 FROM doses_registradas WHERE prescricao_id = ? AND horario = ? AND date(tomada_em) = date('now','localtime')").get(rx.id, h)) {
    throw new ErroHttp(409, 'Esta dose já foi registrada hoje.');
  }
  const { lastInsertRowid } = db.prepare('INSERT INTO doses_registradas (prescricao_id, horario) VALUES (?, ?)').run(rx.id, h);
  res.status(201).json({ id: Number(lastInsertRowid) });
});

rotasPacientes.delete('/doses/:id', (req, res) => {
  const d = db.prepare('SELECT d.id, p.paciente_id FROM doses_registradas d JOIN prescricoes p ON p.id = d.prescricao_id WHERE d.id = ?').get(req.params.id);
  if (!d) throw new ErroHttp(404, 'Registro de dose não encontrado.');
  podeAcessarPaciente(req.usuario, d.paciente_id);
  db.prepare('DELETE FROM doses_registradas WHERE id = ?').run(d.id);
  res.json({ ok: true });
});
