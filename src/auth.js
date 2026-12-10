// Senhas (scrypt) e sessões por cookie httpOnly. Sem dependências externas.
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { db } from '../db/conexao.js';
import { ErroHttp } from './erros.js';

const COOKIE = 'yna_sessao';
const DIAS = 30;

export function hashSenha(senha) {
  const sal = randomBytes(16);
  const chave = scryptSync(senha, sal, 64);
  return `scrypt$${sal.toString('hex')}$${chave.toString('hex')}`;
}

export function confereSenha(senha, guardado) {
  const [alg, salHex, chaveHex] = String(guardado).split('$');
  if (alg !== 'scrypt' || !salHex || !chaveHex) return false;
  const esperado = Buffer.from(chaveHex, 'hex');
  const obtido = scryptSync(senha, Buffer.from(salHex, 'hex'), esperado.length);
  return timingSafeEqual(esperado, obtido);
}

const hashToken = (t) => createHash('sha256').update(t).digest('hex');

function lerCookie(req, nome) {
  for (const parte of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function iniciarSessao(res, usuarioId) {
  const token = randomBytes(32).toString('base64url');
  db.prepare(`INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?, ?, datetime('now', ?))`)
    .run(hashToken(token), usuarioId, `+${DIAS} days`);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: DIAS * 864e5, path: '/' });
}

export function encerrarSessao(req, res) {
  const token = lerCookie(req, COOKIE);
  if (token) db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(hashToken(token));
  res.clearCookie(COOKIE, { path: '/' });
}

/** Só farmacêuticos. */
export function exigeFarmaceutico(usuario) {
  if (usuario.papel !== 'farmaceutico') throw new ErroHttp(403, 'Recurso exclusivo para farmacêuticos.');
}

/** Middleware: exige sessão válida e põe o usuário em req.usuario. */
export function exigeLogin(req, _res, next) {
  const token = lerCookie(req, COOKIE);
  const u = token && db.prepare(`
    SELECT u.id, u.nome, u.email, u.papel, u.paciente_id
    FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.token_hash = ? AND s.expira_em > datetime('now')`).get(hashToken(token));
  if (!u) throw new ErroHttp(401, 'Entre na sua conta para continuar.');
  req.usuario = u;
  next();
}

/** O paciente só acessa os próprios dados; o farmacêutico, os pacientes sob sua responsabilidade. */
export function podeAcessarPaciente(usuario, pacienteId) {
  if (usuario.papel === 'farmaceutico') {
    const p = db.prepare('SELECT farmaceutico_id FROM pacientes WHERE id = ?').get(Number(pacienteId));
    if (!p) throw new ErroHttp(404, 'Paciente não encontrado.');
    if (p.farmaceutico_id !== usuario.id) throw new ErroHttp(403, 'Este paciente não está sob o seu acompanhamento.');
    return true;
  }
  if (usuario.paciente_id !== Number(pacienteId)) throw new ErroHttp(403, 'Você não tem acesso a este paciente.');
  return true;
}
