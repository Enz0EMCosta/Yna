# YNA — Sistema de Apoio à Decisão Farmacoterapêutica

> **Plataforma Inteligente de Segurança Farmacoterapêutica** · Precisão · Cuidado · Segurança

Projeto acadêmico da disciplina **Sistemas de Apoio à Decisão** da **Universidade Federal de Sergipe (UFS)**.

A YNA nasceu como um protótipo navegável, com telas HTML estáticas e dados fixos. Este repositório o transforma numa **aplicação funcional**, com banco de dados, API e um **motor de apoio à decisão**. O motor analisa os medicamentos de um paciente e gera alertas priorizados e explicáveis, cada um com a conduta sugerida.

> ⚠️ **Aviso.** Protótipo acadêmico. A YNA **não substitui** avaliação médica ou farmacêutica. Os pacientes cadastrados são **sintéticos**. As regras clínicas servem para demonstração e não foram validadas para uso real.

---

## 1. O problema de decisão

Quem usa vários medicamentos de uso contínuo está exposto a problemas que passam despercebidos na rotina: interações, duplicidades, doses inadequadas e alergias. O risco cresce na **polifarmácia** (5 ou mais medicamentos) e quando há mais de um prescritor.

A YNA apoia duas decisões:

| # | Decisão | Quem decide | Saída do sistema |
|---|---------|-------------|------------------|
| D1 | **Este medicamento pode entrar no esquema do paciente?** | Paciente, orientado; farmacêutico | *Liberar*, *liberar com alerta* ou *não iniciar sem orientação* |
| D2 | **Quais pacientes e problemas devem ser tratados primeiro?** | Farmacêutico | Lista de pacientes ordenada por risco e problemas priorizados com conduta |

O **decisor principal é o farmacêutico**. O paciente fornece os dados e recebe orientações em linguagem simples. O sistema **recomenda e explica**. A decisão final é sempre de um profissional.

---

## 2. Pilares do motor de decisão

Cada pilar é um módulo independente. Ele recebe o perfil do paciente e seus medicamentos e devolve **achados**, cada um com severidade, justificativa, fonte e conduta.

| Pilar | O que verifica | Exemplo |
|-------|----------------|---------|
| **1. Interação medicamentosa** | Pares de princípios ativos com interação conhecida | Sinvastatina + Claritromicina → **contraindicada** |
| **2. Duplicidade terapêutica** | Mesmo princípio ativo (inclusive dentro de combinações) ou mesma classe | Hidroclorotiazida + Clorana; Losartana + Captopril (duplo bloqueio do SRAA) |
| **3. Alergias** | Medicamento do mesmo princípio ou classe de uma alergia registrada | Alergia a penicilinas → Amoxicilina |
| **4. Comorbidades** | Medicamento que agrava ou exige cautela numa condição do paciente | AINE em hipertenso; tiazídico em diabético |
| **5. Dose** | Dose diária fora da faixa de referência | Hidroclorotiazida 50 mg/dia na hipertensão |
| **6. Adesão** | Percentual de doses confirmadas nos últimos 7 e 30 dias | 6 de 7 doses (86%) |
| **7. Índice de Segurança** | Nota de 0 a 100 que consolida os achados e mostra **quanto cada um pesou** | 85 = 100 − 10 (moderado) − 5 (adesão) |

### Severidade e conduta

| Severidade | Conduta padrão (D1) | Penalidade no índice |
|------------|---------------------|:--------------------:|
| **Contraindicado** | Não iniciar sem orientação profissional | 40 |
| **Grave** | Liberar com alerta e encaminhar ao farmacêutico | 25 |
| **Moderado** | Liberar com alerta e orientação | 10 |
| **Leve** | Apenas informar | 3 |

```
índice = max(0, 100 − Σ penalidades)
```

A adesão entra no índice como penalidade própria: abaixo de 80% de doses confirmadas, desconta 10 pontos. Os pesos são um ponto de partida e podem ser revistos, por exemplo com um método multicritério como o AHP.

---

## 3. Tecnologias

As escolhas priorizam **o mínimo de instalação e de conceitos novos**.

| Camada | Tecnologia | Por quê |
|--------|------------|---------|
| Linguagem | **JavaScript** (Node.js 24+) | Uma só linguagem no navegador e no servidor |
| Servidor/API | **Express** | O framework web mais simples e documentado do Node |
| Banco de dados | **SQLite** (módulo `node:sqlite`, nativo do Node) | Não precisa instalar nem configurar servidor: o banco é um arquivo (`db/yna.db`) |
| Interface | **HTML + Tailwind (CDN) + JavaScript puro** | Reaproveita as telas do protótipo; sem React nem etapa de build |
| Testes | **`node:test`** (nativo do Node) | Testa o motor sem instalar nada |
| Catálogo de medicamentos | **Dados abertos da Anvisa** | Lista oficial de medicamentos registrados, com princípio ativo e classe terapêutica |

**Dependência externa única:** `express`.

### De onde vêm os dados

| Dado | Origem |
|------|--------|
| Catálogo de medicamentos (nome, princípio ativo, classe, registro) | Arquivo `DADOS_ABERTOS_MEDICAMENTOS.csv` da Anvisa, importado por script (só registros ativos) |
| Interações, classes farmacológicas, contraindicações e faixas de dose | **Base de conhecimento curada** pela equipe em JSON, com fonte em cada regra (bulas da Anvisa e diretrizes). Não existe base aberta brasileira de interações, então ela é limitada aos medicamentos usados nos casos de teste. |
| Pacientes | Sintéticos, criados por script |

---

## 4. Escopo

### Entra
- Cadastro e edição do perfil do paciente: idade, peso, comorbidades e alergias
- Busca no catálogo da Anvisa por nome comercial ou princípio ativo
- Cadastro de medicamentos do paciente com posologia (dose em mg, vezes ao dia, horários)
- **Simulação antes de adicionar (D1):** o motor avalia o medicamento antes de salvá-lo
- Tela de alertas e Índice de Segurança calculados pelo motor
- Registro de dose tomada e cálculo de adesão
- Painel do farmacêutico: pacientes ordenados pelo Índice de Segurança (D2)

### Fica de fora
- Localização e mapa de unidades de saúde
- Leitura de receita por foto (OCR/IA)
- Histórico de exames e consultas
- Leitura por voz, vídeos e compartilhamento com cuidador
- Login com senha: a primeira versão usa uma **tela de seleção de usuário** para a demonstração
- Publicação online (o projeto roda localmente; ver [Seção 10](#10-como-executar))

---

## 5. Arquitetura

O sistema segue a estrutura clássica de um SAD, com três componentes:

```
┌───────────────────────────┐   ┌───────────────────────────┐   ┌───────────────────────────┐
│ BASE DE DADOS (SQLite)    │   │ BASE DE MODELOS (motor)   │   │ INTERFACE (HTML + JS)     │
│                           │   │                           │   │                           │
│ • pacientes, alergias,    │──▶│ • pilares 1–6             │──▶│ • telas do paciente       │
│   comorbidades            │   │ • priorização             │   │ • tela de alertas         │
│ • prescrições e doses     │   │ • Índice de Segurança     │   │ • painel do farmacêutico  │
│ • catálogo Anvisa         │   │ • justificativa + fonte   │   │                           │
│ • base de conhecimento    │   │                           │   │                           │
└───────────────────────────┘   └───────────────────────────┘   └───────────────────────────┘
                    ▲                                                       │
                    └──────────────── API Express (/api/...) ◀──────────────┘
```

Princípios do motor:
- **Funções puras.** O motor não acessa o banco: recebe os dados prontos e devolve os achados. Assim, cada pilar é testado isoladamente.
- **Conhecimento fora do código.** As regras clínicas ficam em JSON versionado e são carregadas no banco.
- **Toda recomendação é explicável.** Cada achado informa *o quê*, *por quê*, *quão grave* e *o que fazer*.

### Exemplo de achado

```json
{
  "pilar": "interacao",
  "severidade": "contraindicado",
  "principios": ["sinvastatina", "claritromicina"],
  "mensagem_paciente": "Esses dois remédios não devem ser usados juntos. Fale com seu farmacêutico antes de começar.",
  "justificativa": "A claritromicina inibe a CYP3A4 e eleva os níveis de sinvastatina, com risco de miopatia e rabdomiólise.",
  "conduta": "Não iniciar sem orientação profissional",
  "fonte": "Bula da sinvastatina (Anvisa)"
}
```

---

## 6. Modelo de dados

| Tabela | Conteúdo |
|--------|----------|
| `pacientes` | nome, idade, peso, limitação visual/cognitiva |
| `paciente_comorbidades` | comorbidades do paciente |
| `paciente_alergias` | alergias do paciente (princípio ativo ou classe) |
| `medicamentos` | catálogo da Anvisa: nome do produto, registro, classe terapêutica |
| `medicamento_principios` | princípios ativos de cada medicamento (uma combinação gera várias linhas) |
| `prescricoes` | medicamentos do paciente: dose (mg), vezes ao dia, horários, início e fim |
| `doses_registradas` | cada dose confirmada (prescrição, data e hora) |
| `classes` | classe farmacológica de cada princípio ativo (ex.: tiazídico, BRA, IECA, AINE, betalactâmico) |
| `interacoes` | princípio/classe A, princípio/classe B, severidade, mecanismo, conduta, fonte |
| `contraindicacoes` | princípio/classe, comorbidade, severidade, conduta, fonte |
| `faixas_dose` | princípio ativo, dose diária mínima e máxima, fonte |

---

## 7. API

| Método | Rota | Uso |
|--------|------|-----|
| `GET` | `/api/medicamentos?busca=` | Busca no catálogo |
| `GET` · `POST` | `/api/pacientes` | Lista e cria pacientes |
| `GET` · `PUT` | `/api/pacientes/:id` | Lê e edita o perfil |
| `GET` · `POST` | `/api/pacientes/:id/prescricoes` | Lista e adiciona medicamentos do paciente |
| `DELETE` | `/api/prescricoes/:id` | Remove um medicamento do paciente |
| `POST` | `/api/pacientes/:id/simular` | **D1:** avalia um medicamento antes de adicioná-lo |
| `GET` | `/api/pacientes/:id/analise` | Achados e Índice de Segurança do esquema atual |
| `POST` | `/api/prescricoes/:id/doses` | Registra uma dose tomada |
| `GET` | `/api/painel` | **D2:** pacientes ordenados por risco |

---

## 8. Casos de teste clínicos

Paciente de referência: **Ana Luiza**, com hipertensão, diabetes e asma, em uso de Metformina 500 mg 2x/dia, Hidroclorotiazida 50 mg 1x/dia, Losartana 50 mg 2x/dia, Sinvastatina 40 mg à noite e Salbutamol spray se necessário.

| Caso | Ação | Pilar | Resultado esperado |
|------|------|-------|--------------------|
| C1 | Adicionar **Clorana** | Duplicidade | Mesmo princípio ativo da Hidroclorotiazida |
| C2 | Adicionar **Losartana + Hidroclorotiazida** (combinação) | Duplicidade | Os dois princípios já estão no esquema |
| C3 | Adicionar **Captopril** | Duplicidade/Interação | **Grave**: duplo bloqueio do SRAA com Losartana |
| C4 | Adicionar **Claritromicina** | Interação | **Contraindicado** com Sinvastatina |
| C5 | Adicionar **Ibuprofeno** | Interação + Comorbidade | **Grave**: AINE + BRA + diurético (risco de lesão renal aguda); AINE em hipertensa |
| C6 | Paciente com alergia a penicilinas adiciona **Amoxicilina** | Alergia | **Contraindicado** |
| C7 | Adicionar **Empagliflozina** | Interação | **Moderado**: efeito diurético somado ao da Hidroclorotiazida |
| C8 | Esquema atual | Interação | **Moderado**: Salbutamol + Hidroclorotiazida, risco de hipocalemia |
| C9 | Esquema atual | Comorbidade | **Moderado**: tiazídico em diabética, monitorar a glicemia |
| C10 | Esquema atual | Dose | **Atenção**: Hidroclorotiazida 50 mg/dia acima da faixa usual na hipertensão (12,5 a 25 mg) |
| C11 | 6 de 7 doses confirmadas na semana | Adesão | 86%, sem penalidade |
| C12 | Adicionar **Paracetamol** | — | Sem achados, liberar |

Cada caso vira um teste automatizado em `tests/`.

---

## 9. Estrutura do repositório

```
yna/
├── package.json
├── server.js                  # inicia o Express: API + arquivos de public/
├── db/
│   ├── schema.sql             # criação das tabelas
│   ├── conexao.js             # abre o SQLite
│   └── yna.db                 # gerado pelos scripts (não versionado)
├── scripts/
│   ├── importar-anvisa.js     # baixa e importa o catálogo da Anvisa
│   └── popular-banco.js       # carrega o conhecimento e os pacientes sintéticos
├── conhecimento/              # base de conhecimento curada (JSON)
│   ├── classes.json
│   ├── interacoes.json
│   ├── contraindicacoes.json
│   ├── faixas-dose.json
│   └── pacientes-sinteticos.json
├── src/
│   ├── motor/                 # funções puras, uma por pilar
│   │   ├── interacoes.js
│   │   ├── duplicidade.js
│   │   ├── alergias.js
│   │   ├── comorbidades.js
│   │   ├── dose.js
│   │   ├── adesao.js
│   │   ├── indice.js
│   │   └── index.js           # executa os pilares e ordena os achados
│   └── rotas/                 # rotas da API
├── public/                    # telas da aplicação (adaptadas do protótipo)
├── prototipo/                 # telas originais do MVP, só para referência
├── tests/                     # casos C1–C12
└── docs/                      # relatório da disciplina e diagramas
```

---

## 10. Como executar

**Pré-requisitos:** [Node.js](https://nodejs.org) 24 ou superior, e Git.

```bash
git clone <url-do-repositorio>
cd yna
npm install                  # instala o Express
npm run importar-anvisa      # baixa o catálogo da Anvisa (~46 MB) e importa os registros ativos
npm run popular              # cria as tabelas e carrega o conhecimento e os pacientes sintéticos
npm run dev                  # abre a aplicação em http://localhost:3000
npm test                     # roda os casos de teste do motor
```

O arquivo da Anvisa e o `db/yna.db` são gerados localmente e **não vão para o Git**.

### Publicação online (opcional)

A Vercel, onde o protótipo está hoje, não guarda alterações num arquivo SQLite. Para colocar a versão funcional online, há dois caminhos: um serviço com disco persistente, ou trocar o SQLite por um banco hospedado, como Turso ou Supabase. Como o motor não acessa o banco diretamente, a troca afeta só a camada `db/`.

---

## 11. Roadmap

**Fase 1 — Base**
- [ ] Estrutura do projeto, Express e SQLite
- [ ] Importação do catálogo da Anvisa
- [ ] Base de conhecimento curada para os medicamentos dos casos de teste
- [ ] Pacientes sintéticos

**Fase 2 — Motor de decisão**
- [ ] Pilares 1 a 5, com testes C1–C10 e C12
- [ ] Adesão (C11) e Índice de Segurança
- [ ] Rotas `/simular` e `/analise`

**Fase 3 — Interface**
- [ ] Telas do protótipo ligadas à API: perfil, medicamentos, adicionar medicamento e alertas
- [ ] Registro de doses
- [ ] Painel do farmacêutico
- [ ] Tela de seleção de usuário

**Fase 4 — Entrega**
- [ ] Relatório da disciplina e roteiro de demonstração
- [ ] (Opcional) Login com senha e publicação online

---

## 12. Dados, privacidade e responsabilidade

- Dados de saúde são **dados pessoais sensíveis** (LGPD, art. 11). Este repositório usa **apenas pacientes sintéticos**.
- A base de conhecimento foi curada para fins didáticos, e cada regra indica sua fonte. O ideal é que um farmacêutico ou o professor a revise. Ela **não substitui** uma base clínica validada.
- O sistema não declara validação clínica nem parceria institucional.

---

## 13. Referências

- SPRAGUE, R. H.; CARLSON, E. D. *Building Effective Decision Support Systems*. Prentice-Hall, 1982.
- Anvisa — Dados Abertos: Medicamentos Registrados no Brasil. <https://dados.anvisa.gov.br>
- Anvisa — Bulário Eletrônico.
- Sociedade Brasileira de Cardiologia. *Diretrizes Brasileiras de Hipertensão Arterial* (2020).
- American Geriatrics Society. *Beers Criteria® for Potentially Inappropriate Medication Use in Older Adults* (2023).
- Brasil. Lei nº 13.709/2018 — Lei Geral de Proteção de Dados Pessoais (LGPD).

---

## Equipe

| Integrante | GitHub |
|------------|--------|
| Adam Guilherme Mendes Lima | [@adam-gui](https://github.com/adam-gui) |
| Augusto Henrique da Silva Santana | [@GUS2-SAN](https://github.com/GUS2-SAN) |
| Deividy dos Santos Barbosa | [@deividyBarbosa](https://github.com/deividyBarbosa) |
| Enzo Emanuel Maia Costa | [@enz0emcosta](https://github.com/enz0emcosta) |

Professor(a): _[nome]_ · Disciplina: Sistemas de Apoio à Decisão · UFS · _[semestre]_
