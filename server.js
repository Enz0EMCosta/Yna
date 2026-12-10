// YNA · servidor: API (/api) + telas estáticas (public/).
import express from 'express';
import { fileURLToPath } from 'node:url';
import { rotasAuth } from './src/rotas/auth.js';
import { rotasPacientes } from './src/rotas/pacientes.js';
import { rotasSad } from './src/rotas/sad.js';
import { rotasFarmaceutico } from './src/rotas/farmaceutico.js';
import { rotasLocais, aquecerLocais } from './src/rotas/locais.js';
import { popular } from './src/seed.js';

// Sincroniza catálogo e base de conhecimento (JSON -> banco) e prepara a demonstração.
popular();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' })); // a foto do perfil vem como data URL

app.use('/api', rotasAuth);
app.use('/api', rotasPacientes);
app.use('/api', rotasSad);
app.use('/api', rotasFarmaceutico);
app.use('/api', rotasLocais);
app.use('/api', (_req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

app.get('/boas-vindas', (req, res) => res.redirect(301, '/'));
app.use(express.static(fileURLToPath(new URL('./public', import.meta.url)), { extensions: ['html'] }));

app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ erro: 'JSON inválido.' });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ erro: err.status ? err.message : 'Erro interno. Tente novamente.' });
});

const porta = Number(process.env.PORT) || 3000;
app.listen(porta, () => {
  console.log(`YNA rodando em http://localhost:${porta}`);
  aquecerLocais(-10.9472, -37.0731); // Aracaju: ponto inicial do mapa quando a pessoa não libera a localização
});
