// Carrega o catálogo curado, a base de conhecimento e os dados de demonstração.
// Seguro para rodar a cada início: não mexe nas contas criadas pelos usuários.
import { db, transacao } from '../db/conexao.js';
import { hashSenha } from './auth.js';
import { norm } from './motor/comum.js';
import { lerArquivosConhecimento, lerCatalogo, lerCatalogoAnvisa, lerPacientesSinteticos } from './base-conhecimento.js';

// Suba este número quando mudar os pacientes sintéticos: a demonstração é recriada.
const VERSAO_DEMO = '4';
// Contas de demonstração com senha conhecida (pacientes sintéticos; documentadas no README).
export const EMAILS_DEMO = { paciente: 'ana@yna.app', farmaceutico: 'farmaceutica@yna.app' };
export const SENHA_DEMO = 'Yna@2026';
export const FARMACEUTICA_DEMO = {
  nome: 'Beatriz Andrade',
  foto: '/assets/farmaceutica-beatriz.svg',
  crf: 'CRF-SE 4821',
  telefone: '(79) 99812-4470',
  local_trabalho: 'Cuidado Farmacêutico YNA · Aracaju (SE)',
  sobre: 'Farmacêutica clínica há 9 anos. Acompanho o tratamento de cada paciente de perto e estou à disposição para tirar dúvidas sobre os seus medicamentos.',
};
const EMAILS_ANTIGOS = ['visitante@yna.demo', 'farmaceutico@yna.demo'];

export function popular() {
  transacao(() => {
    sincronizarCatalogo();
    sincronizarAnvisa();
    indexarBusca();
    sincronizarConhecimento();
    const versao = db.prepare("SELECT valor FROM meta WHERE chave = 'versao_demo'").get()?.valor;
    if (versao !== VERSAO_DEMO) {
      recriarDemonstracao();
      db.prepare("INSERT INTO meta (chave, valor) VALUES ('versao_demo', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(VERSAO_DEMO);
    }
    // Pacientes sem farmacêutico (contas criadas antes) entram no acompanhamento do primeiro farmacêutico.
    const farm = db.prepare("SELECT id FROM usuarios WHERE papel = 'farmaceutico' ORDER BY id LIMIT 1").get();
    if (farm) db.prepare('UPDATE pacientes SET farmaceutico_id = ? WHERE farmaceutico_id IS NULL').run(farm.id);
  });
}

/** Insere os medicamentos curados que faltam (não remove nem altera os existentes). */
function sincronizarCatalogo() {
  const existe = db.prepare("SELECT id FROM medicamentos WHERE nome = ? AND origem = 'curado'");
  const insMed = db.prepare("INSERT INTO medicamentos (nome, apresentacao, classe_terapeutica, origem) VALUES (?, ?, ?, 'curado')");
  const insPrin = db.prepare('INSERT OR IGNORE INTO medicamento_principios (medicamento_id, principio) VALUES (?, ?)');
  for (const m of lerCatalogo()) {
    const id = existe.get(m.nome)?.id ?? Number(insMed.run(m.nome, m.apresentacao, m.classe_terapeutica).lastInsertRowid);
    for (const p of m.principios) insPrin.run(id, p);
  }
}

/**
 * Catálogo da Anvisa: insere os produtos que faltam (nunca apaga, porque podem estar em prescrições).
 * Produtos com o mesmo nome de um medicamento curado ficam de fora para não duplicar a busca.
 */
function sincronizarAnvisa() {
  const lista = lerCatalogoAnvisa();
  const assinatura = `${lista.length}:${lista[0]?.[0]}:${lista.at(-1)?.[0]}`;
  if (db.prepare("SELECT valor FROM meta WHERE chave = 'versao_catalogo'").get()?.valor === assinatura) return;
  const curados = new Set(db.prepare("SELECT nome FROM medicamentos WHERE origem = 'curado'").all().map((m) => norm(m.nome)));
  const existe = db.prepare("SELECT 1 FROM medicamentos WHERE origem = 'anvisa' AND nome = ? AND registro IS ?");
  const insMed = db.prepare("INSERT INTO medicamentos (nome, apresentacao, registro, classe_terapeutica, origem) VALUES (?, ?, ?, ?, 'anvisa')");
  const insPrin = db.prepare('INSERT OR IGNORE INTO medicamento_principios (medicamento_id, principio) VALUES (?, ?)');
  for (const [nome, categoria, classe, registro, principios] of lista) {
    if (curados.has(norm(nome)) || existe.get(nome, registro || null)) continue;
    const id = Number(insMed.run(nome, categoria || null, registro || null, classe || null).lastInsertRowid);
    for (const p of principios) insPrin.run(id, p);
  }
  db.prepare("INSERT INTO meta (chave, valor) VALUES ('versao_catalogo', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(assinatura);
}

/** Preenche a coluna de busca (nome + princípios sem acento) de quem ainda não tem. */
function indexarBusca() {
  const faltam = db.prepare(`SELECT m.id, m.nome, (SELECT group_concat(principio, ' ') FROM medicamento_principios WHERE medicamento_id = m.id) AS p
    FROM medicamentos m WHERE m.busca IS NULL`).all();
  const upd = db.prepare('UPDATE medicamentos SET busca = ? WHERE id = ?');
  for (const m of faltam) upd.run(norm(`${m.nome} ${m.p || ''}`), m.id);
}

/** A base de conhecimento no banco é sempre um espelho dos arquivos JSON versionados. */
function sincronizarConhecimento() {
  const k = lerArquivosConhecimento();
  db.exec('DELETE FROM classes; DELETE FROM interacoes; DELETE FROM contraindicacoes; DELETE FROM faixas_dose; DELETE FROM alergias_mapa; DELETE FROM duplicidade_classes;');

  const insClasse = db.prepare('INSERT OR IGNORE INTO classes (principio, classe) VALUES (?, ?)');
  for (const [p, cs] of Object.entries(k.classes)) for (const c of cs) insClasse.run(p, c);

  const insInt = db.prepare('INSERT INTO interacoes (id, termos, severidade, titulo, mensagem_paciente, justificativa, conduta, fonte, suprime) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const r of k.interacoes) {
    insInt.run(r.id, JSON.stringify(r.termos), r.severidade, r.titulo, r.mensagem_paciente, r.justificativa, r.conduta ?? null, r.fonte, JSON.stringify(r.suprime || []));
  }

  const insCi = db.prepare('INSERT INTO contraindicacoes (id, alvo, comorbidade, severidade, titulo, mensagem_paciente, justificativa, conduta, fonte) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const r of k.contraindicacoes) insCi.run(r.id, r.alvo, r.comorbidade, r.severidade, r.titulo, r.mensagem_paciente, r.justificativa, r.conduta ?? null, r.fonte);

  const insFx = db.prepare('INSERT INTO faixas_dose (principio, dose_min_dia, dose_usual_max_dia, dose_max_dia, contexto, fonte) VALUES (?, ?, ?, ?, ?, ?)');
  for (const f of k.faixas) insFx.run(f.principio, f.min, f.max_usual, f.max, f.contexto, f.fonte);

  const insAl = db.prepare('INSERT OR IGNORE INTO alergias_mapa (alergia, termo, severidade, nota, fonte) VALUES (?, ?, ?, ?, ?)');
  for (const [alergia, regras] of Object.entries(k.alergias)) {
    if (alergia.startsWith('_')) continue;
    for (const r of regras) insAl.run(norm(alergia), r.termo, r.severidade, r.nota ?? null, r.fonte ?? null);
  }

  const insDup = db.prepare('INSERT OR IGNORE INTO duplicidade_classes (classe) VALUES (?)');
  for (const c of k.duplicidadeClasses) insDup.run(c);
}

const dataLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function recriarDemonstracao() {
  // Remove só o que é de demonstração.
  for (const e of [...Object.values(EMAILS_DEMO), ...EMAILS_ANTIGOS]) db.prepare('DELETE FROM usuarios WHERE email = ?').run(e);
  db.exec('DELETE FROM pacientes WHERE sintetico = 1');
  const f = FARMACEUTICA_DEMO;
  const farmId = Number(db.prepare(`INSERT INTO usuarios (nome, email, senha_hash, papel, foto, crf, telefone, local_trabalho, sobre)
    VALUES (?, ?, ?, 'farmaceutico', ?, ?, ?, ?, ?)`)
    .run(f.nome, EMAILS_DEMO.farmaceutico, hashSenha(SENHA_DEMO), f.foto, f.crf, f.telefone, f.local_trabalho, f.sobre).lastInsertRowid);

  const idMed = db.prepare("SELECT id FROM medicamentos WHERE nome = ? AND origem = 'curado'");
  const hoje = new Date();

  for (const p of lerPacientesSinteticos()) {
    const pid = Number(db.prepare('INSERT INTO pacientes (nome, idade, peso_kg, sintetico, farmaceutico_id) VALUES (?, ?, ?, 1, ?)').run(p.nome, p.idade, p.peso_kg, farmId).lastInsertRowid);
    for (const c of p.comorbidades) db.prepare('INSERT INTO paciente_comorbidades VALUES (?, ?)').run(pid, c);
    for (const a of p.alergias) db.prepare('INSERT INTO paciente_alergias VALUES (?, ?)').run(pid, a);

    const dias = p.adesao?.dias ?? 0;
    const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - dias);
    let k = 0;
    for (const r of p.prescricoes) {
      const med = idMed.get(r.medicamento);
      if (!med) throw new Error(`Medicamento não encontrado no catálogo: ${r.medicamento}`);
      const rid = Number(db.prepare(
        'INSERT INTO prescricoes (paciente_id, medicamento_id, dose_mg, vezes_dia, horarios, se_necessario, inicio) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(pid, med.id, r.dose_mg, r.vezes_dia, JSON.stringify(r.horarios), r.se_necessario ? 1 : 0, dataLocal(inicio)).lastInsertRowid);

      // Histórico de doses dos dias anteriores, com a taxa de adesão do arquivo (padrão determinístico).
      for (let d = 1; d <= dias; d++) {
        const dia = dataLocal(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - d));
        for (const h of r.horarios) {
          k++;
          if ((k * 37) % 100 >= (p.adesao.taxa * 100)) continue;
          db.prepare('INSERT INTO doses_registradas (prescricao_id, horario, tomada_em) VALUES (?, ?, ?)').run(rid, h, `${dia} ${h}:00`);
        }
      }
    }
    if (p.usuario) {
      db.prepare('INSERT INTO usuarios (nome, email, senha_hash, papel, paciente_id) VALUES (?, ?, ?, ?, ?)')
        .run(p.nome, p.usuario.email, hashSenha(SENHA_DEMO), p.usuario.papel, pid);
    }
  }
}
