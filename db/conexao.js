// Abre o banco SQLite (arquivo db/yna.db) e garante que as tabelas existam.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const pasta = dirname(fileURLToPath(import.meta.url));

export const db = new DatabaseSync(process.env.YNA_DB || join(pasta, 'yna.db'));
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
migrar();
db.exec(readFileSync(join(pasta, 'schema.sql'), 'utf8'));

/** Ajustes em bancos criados por versões anteriores. Não apaga dados de usuários. */
function migrar() {
  const colunas = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  // Fase 1 criou as tabelas de conhecimento num formato provisório (sempre vazias): recria.
  const ci = colunas('interacoes');
  if (ci.length && !ci.includes('termos')) db.exec('DROP TABLE interacoes; DROP TABLE IF EXISTS contraindicacoes; DROP TABLE IF EXISTS faixas_dose;');
  const cm = colunas('medicamentos');
  if (cm.length && !cm.includes('busca')) db.exec('ALTER TABLE medicamentos ADD COLUMN busca TEXT');
  const cp = colunas('pacientes');
  if (cp.length && !cp.includes('foto')) db.exec('ALTER TABLE pacientes ADD COLUMN foto TEXT');
  if (cp.length && !cp.includes('farmaceutico_id')) db.exec('ALTER TABLE pacientes ADD COLUMN farmaceutico_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL');
  const cu = colunas('usuarios');
  for (const c of ['foto', 'crf', 'telefone', 'local_trabalho', 'sobre']) {
    if (cu.length && !cu.includes(c)) db.exec(`ALTER TABLE usuarios ADD COLUMN ${c} TEXT`);
  }
  const civ = colunas('intervencoes');
  if (civ.length && !civ.includes('vista_paciente_em')) db.exec('ALTER TABLE intervencoes ADD COLUMN vista_paciente_em TEXT');
  if (cp.length && !cp.includes('sintetico')) {
    db.exec('ALTER TABLE pacientes ADD COLUMN sintetico INTEGER NOT NULL DEFAULT 0');
    db.exec("UPDATE pacientes SET sintetico = 1 WHERE id IN (SELECT paciente_id FROM usuarios WHERE email = 'visitante@yna.demo')");
  }
}

/** Executa fn dentro de uma transação; desfaz tudo se algo falhar. */
export function transacao(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
