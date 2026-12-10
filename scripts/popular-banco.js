// npm run popular — cria as tabelas e carrega a base curada e os pacientes sintéticos.
import { popular } from '../src/seed.js';
import { db } from '../db/conexao.js';

popular();
const n = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
console.log(`Banco pronto: ${n('medicamentos')} medicamentos, ${n('pacientes')} pacientes, ${n('usuarios')} usuários.`);
