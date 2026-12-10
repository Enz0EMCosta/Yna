import { Router } from 'express';
import { db, transacao } from '../../db/conexao.js';
import { hashSenha, confereSenha, iniciarSessao, encerrarSessao, exigeLogin } from '../auth.js';
import { ErroHttp } from '../erros.js';
import * as v from '../validar.js';
import { EMAILS_DEMO } from '../seed.js';

export const rotasAuth = Router();

rotasAuth.post('/cadastro', (req, res) => {
  const b = req.body || {};
  const nome = v.texto(b.nome, 'o nome', { min: 2, max: 80 });
  const email = v.email(b.email);
  const senha = v.texto(b.senha, 'a senha', { min: 8, max: 128 });
  const idade = v.numero(b.idade, 'a idade', { min: 0, max: 120, inteiro: true });
  const peso = v.numero(b.peso_kg, 'o peso', { min: 1, max: 400, opcional: true });
  const comorbidades = v.lista(b.comorbidades, 'comorbidades');
  const alergias = v.lista(b.alergias, 'alergias');
  if (b.ciente !== true) throw new ErroHttp(400, 'Confirme que leu o aviso sobre o uso da YNA.');

  if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(email)) {
    throw new ErroHttp(409, 'Já existe uma conta com este e-mail.');
  }

  const usuarioId = transacao(() => {
    // Todo paciente novo entra no acompanhamento de um farmacêutico (na demonstração, o primeiro cadastrado).
    const farm = db.prepare("SELECT id FROM usuarios WHERE papel = 'farmaceutico' ORDER BY id LIMIT 1").get();
    const { lastInsertRowid: pid } = db.prepare('INSERT INTO pacientes (nome, idade, peso_kg, farmaceutico_id) VALUES (?, ?, ?, ?)').run(nome, idade, peso, farm?.id ?? null);
    for (const c of comorbidades) db.prepare('INSERT INTO paciente_comorbidades VALUES (?, ?)').run(pid, c);
    for (const a of alergias) db.prepare('INSERT INTO paciente_alergias VALUES (?, ?)').run(pid, a);
    return db.prepare('INSERT INTO usuarios (nome, email, senha_hash, paciente_id) VALUES (?, ?, ?, ?)')
      .run(nome, email, hashSenha(senha), pid).lastInsertRowid;
  });

  iniciarSessao(res, Number(usuarioId));
  res.status(201).json({ ok: true });
});

rotasAuth.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const senha = String(req.body?.senha || '');
  const u = db.prepare('SELECT id, senha_hash FROM usuarios WHERE email = ?').get(email);
  if (!u || !confereSenha(senha, u.senha_hash)) throw new ErroHttp(401, 'E-mail ou senha incorretos.');
  iniciarSessao(res, u.id);
  res.json({ ok: true });
});

rotasAuth.post('/logout', (req, res) => {
  encerrarSessao(req, res);
  res.json({ ok: true });
});

rotasAuth.get('/eu', exigeLogin, (req, res) => {
  const u = req.usuario;
  const foto = u.papel === 'farmaceutico'
    ? db.prepare('SELECT foto FROM usuarios WHERE id = ?').get(u.id)?.foto
    : db.prepare('SELECT foto FROM pacientes WHERE id = ?').get(u.paciente_id)?.foto;
  res.json({ ...u, foto: foto ?? null, visitante: Object.values(EMAILS_DEMO).includes(u.email) });
});
