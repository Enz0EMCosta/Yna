-- YNA · esquema do banco (SQLite). Idempotente: pode rodar a cada início.

CREATE TABLE IF NOT EXISTS pacientes (
  id                   INTEGER PRIMARY KEY,
  nome                 TEXT    NOT NULL,
  idade                INTEGER,
  peso_kg              REAL,
  limitacao_visual     INTEGER NOT NULL DEFAULT 0,
  limitacao_cognitiva  INTEGER NOT NULL DEFAULT 0,
  foto                 TEXT,             -- data URL (JPEG reduzido no navegador)
  sintetico            INTEGER NOT NULL DEFAULT 0,
  farmaceutico_id      INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,  -- farmacêutico(a) responsável
  criado_em            TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS paciente_comorbidades (
  paciente_id  INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
  comorbidade  TEXT    NOT NULL,
  PRIMARY KEY (paciente_id, comorbidade)
);

CREATE TABLE IF NOT EXISTS paciente_alergias (
  paciente_id  INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
  alergia      TEXT    NOT NULL,          -- princípio ativo ou classe
  PRIMARY KEY (paciente_id, alergia)
);

CREATE TABLE IF NOT EXISTS usuarios (
  id           INTEGER PRIMARY KEY,
  nome         TEXT    NOT NULL,
  email        TEXT    NOT NULL UNIQUE,
  senha_hash   TEXT    NOT NULL,
  papel        TEXT    NOT NULL DEFAULT 'paciente' CHECK (papel IN ('paciente', 'farmaceutico')),
  paciente_id  INTEGER REFERENCES pacientes(id) ON DELETE SET NULL,
  -- perfil profissional (só farmacêuticos): aparece para os pacientes nos avisos de intervenção
  foto           TEXT,
  crf            TEXT,
  telefone       TEXT,
  local_trabalho TEXT,
  sobre          TEXT,
  criado_em    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash  TEXT    PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em   TEXT    NOT NULL DEFAULT (datetime('now')),
  expira_em   TEXT    NOT NULL
);

-- Catálogo (Anvisa ou base curada)
CREATE TABLE IF NOT EXISTS medicamentos (
  id                  INTEGER PRIMARY KEY,
  nome                TEXT NOT NULL,
  apresentacao        TEXT,
  registro            TEXT,
  classe_terapeutica  TEXT,
  origem              TEXT NOT NULL DEFAULT 'curado',
  busca               TEXT              -- nome + princípios, minúsculo e sem acento, para a busca
);
CREATE INDEX IF NOT EXISTS idx_medicamentos_nome ON medicamentos(nome);

CREATE TABLE IF NOT EXISTS medicamento_principios (
  medicamento_id  INTEGER NOT NULL REFERENCES medicamentos(id) ON DELETE CASCADE,
  principio       TEXT    NOT NULL,
  PRIMARY KEY (medicamento_id, principio)
);
CREATE INDEX IF NOT EXISTS idx_principio ON medicamento_principios(principio);

CREATE TABLE IF NOT EXISTS prescricoes (
  id              INTEGER PRIMARY KEY,
  paciente_id     INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
  medicamento_id  INTEGER NOT NULL REFERENCES medicamentos(id),
  dose_mg         REAL,
  vezes_dia       INTEGER NOT NULL DEFAULT 1,
  horarios        TEXT    NOT NULL DEFAULT '[]',   -- JSON: ["08:00","20:00"]
  se_necessario   INTEGER NOT NULL DEFAULT 0,
  inicio          TEXT    NOT NULL DEFAULT (date('now', 'localtime')),
  fim             TEXT
);

CREATE TABLE IF NOT EXISTS doses_registradas (
  id             INTEGER PRIMARY KEY,
  prescricao_id  INTEGER NOT NULL REFERENCES prescricoes(id) ON DELETE CASCADE,
  horario        TEXT,                              -- horário previsto ("08:00"); nulo se "se necessário"
  tomada_em      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_doses_prescricao ON doses_registradas(prescricao_id, tomada_em);

-- Base de conhecimento (sincronizada a partir de conhecimento/*.json a cada início)
CREATE TABLE IF NOT EXISTS classes (
  principio  TEXT NOT NULL,
  classe     TEXT NOT NULL,
  PRIMARY KEY (principio, classe)
);

CREATE TABLE IF NOT EXISTS interacoes (
  id                 TEXT PRIMARY KEY,
  termos             TEXT NOT NULL,          -- JSON: princípios ou classes, 2 ou 3 termos
  severidade         TEXT NOT NULL CHECK (severidade IN ('contraindicado','grave','moderado','leve')),
  titulo             TEXT NOT NULL,
  mensagem_paciente  TEXT NOT NULL,
  justificativa      TEXT NOT NULL,
  conduta            TEXT,
  fonte              TEXT NOT NULL,
  suprime            TEXT NOT NULL DEFAULT '[]'  -- JSON: ids de regras mais fracas cobertas por esta
);

CREATE TABLE IF NOT EXISTS contraindicacoes (
  id                 TEXT PRIMARY KEY,
  alvo               TEXT NOT NULL,          -- princípio ou classe
  comorbidade        TEXT NOT NULL,
  severidade         TEXT NOT NULL CHECK (severidade IN ('contraindicado','grave','moderado','leve')),
  titulo             TEXT NOT NULL,
  mensagem_paciente  TEXT NOT NULL,
  justificativa      TEXT NOT NULL,
  conduta            TEXT,
  fonte              TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS faixas_dose (
  principio     TEXT PRIMARY KEY,
  dose_min_dia  REAL,
  dose_usual_max_dia REAL,
  dose_max_dia  REAL,
  contexto      TEXT,
  fonte         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alergias_mapa (
  alergia     TEXT NOT NULL,                 -- normalizada (sem acento, minúscula)
  termo       TEXT NOT NULL,
  severidade  TEXT NOT NULL,
  nota        TEXT,
  fonte       TEXT,
  PRIMARY KEY (alergia, termo)
);

CREATE TABLE IF NOT EXISTS duplicidade_classes (
  classe  TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS meta (
  chave  TEXT PRIMARY KEY,
  valor  TEXT
);

-- Intervenções do farmacêutico sobre os alertas (fecha o ciclo da decisão)
CREATE TABLE IF NOT EXISTS intervencoes (
  id               INTEGER PRIMARY KEY,
  paciente_id      INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
  farmaceutico_id  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  achado_id        TEXT,
  achado_titulo    TEXT,
  severidade       TEXT,
  conduta          TEXT    NOT NULL,
  nota             TEXT,
  mudancas         TEXT,                 -- JSON: descrição das mudanças aplicadas no esquema
  indice_antes     INTEGER,
  indice_depois    INTEGER,
  status           TEXT    NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'resolvida')),
  criada_em        TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  resolvida_em     TEXT,
  vista_paciente_em TEXT                 -- quando o paciente leu o aviso desta intervenção
);
CREATE INDEX IF NOT EXISTS idx_intervencoes_paciente ON intervencoes(paciente_id, criada_em);

-- Evolução do Índice de Segurança: um ponto sempre que o valor muda
CREATE TABLE IF NOT EXISTS indice_historico (
  id           INTEGER PRIMARY KEY,
  paciente_id  INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
  valor        INTEGER NOT NULL,
  motivo       TEXT,
  em           TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_indice_historico ON indice_historico(paciente_id, em);

-- Locais de saúde do OpenStreetMap já consultados (evita depender dos servidores públicos a cada busca)
CREATE TABLE IF NOT EXISTS locais_cache (
  chave  TEXT PRIMARY KEY,
  dados  TEXT NOT NULL,
  em     INTEGER NOT NULL
);
