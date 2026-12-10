// Perfil profissional do farmacêutico: foto, CRF, contato e apresentação.
// Esses dados aparecem para os pacientes no aviso de cada intervenção.
import { Router } from 'express';
import { db } from '../../db/conexao.js';
import { exigeLogin, exigeFarmaceutico, hashSenha, confereSenha } from '../auth.js';
import { ErroHttp } from '../erros.js';
import * as v from '../validar.js';

export const rotasFarmaceutico = Router();
rotasFarmaceutico.use(exigeLogin);

/** Dados públicos do farmacêutico, como os pacientes os veem. */
export function cartaoFarmaceutico(id) {
  if (id == null) return null;
  return db.prepare('SELECT id, nome, foto, crf, telefone, local_trabalho, sobre FROM usuarios WHERE id = ? AND papel = ?').get(id, 'farmaceutico') ?? null;
}

function perfilCompleto(id) {
  const p = cartaoFarmaceutico(id);
  p.email = db.prepare('SELECT email FROM usuarios WHERE id = ?').get(id).email;
  p.n_pacientes = db.prepare('SELECT COUNT(*) AS n FROM pacientes WHERE farmaceutico_id = ?').get(id).n;
  p.n_intervencoes = db.prepare('SELECT COUNT(*) AS n FROM intervencoes WHERE farmaceutico_id = ?').get(id).n;
  return p;
}

rotasFarmaceutico.get('/farmaceutico/perfil', (req, res) => {
  exigeFarmaceutico(req.usuario);
  res.json(perfilCompleto(req.usuario.id));
});

rotasFarmaceutico.put('/farmaceutico/perfil', (req, res) => {
  exigeFarmaceutico(req.usuario);
  const atual = perfilCompleto(req.usuario.id);
  const b = req.body || {};
  const campo = (k, fn) => (b[k] !== undefined ? fn(b[k]) : atual[k]);
  const nome = campo('nome', (x) => v.texto(x, 'o nome', { min: 2, max: 80 }));
  const crf = campo('crf', (x) => v.texto(x, 'o CRF', { max: 30, opcional: true }));
  const telefone = campo('telefone', (x) => {
    const t = v.texto(x, 'o telefone', { max: 30, opcional: true });
    if (t && !/^[\d\s()+-]{8,}$/.test(t)) throw new ErroHttp(400, 'Telefone inválido. Use só números, espaços, parênteses e traço.');
    return t;
  });
  const local = campo('local_trabalho', (x) => v.texto(x, 'o local de atendimento', { max: 100, opcional: true }));
  const sobre = campo('sobre', (x) => v.texto(x, 'a apresentação', { max: 280, opcional: true }));
  const foto = b.foto !== undefined ? v.foto(b.foto) : atual.foto;

  let hash = null;
  if (b.nova_senha) {
    const guardado = db.prepare('SELECT senha_hash FROM usuarios WHERE id = ?').get(req.usuario.id).senha_hash;
    if (!confereSenha(String(b.senha_atual || ''), guardado)) throw new ErroHttp(400, 'A senha atual não confere.');
    hash = hashSenha(v.texto(b.nova_senha, 'a nova senha', { min: 8, max: 128 }));
  }
  db.prepare('UPDATE usuarios SET nome = ?, crf = ?, telefone = ?, local_trabalho = ?, sobre = ?, foto = ?, senha_hash = COALESCE(?, senha_hash) WHERE id = ?')
    .run(nome, crf, telefone, local, sobre, foto, hash, req.usuario.id);
  res.json(perfilCompleto(req.usuario.id));
});
