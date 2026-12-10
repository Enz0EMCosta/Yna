// Lê a base de conhecimento curada dos arquivos JSON em conhecimento/.
import { readFileSync } from 'node:fs';

const ler = (arq) => JSON.parse(readFileSync(new URL(`../conhecimento/${arq}`, import.meta.url), 'utf8'));

export function lerArquivosConhecimento() {
  return {
    classes: ler('classes.json'),
    interacoes: ler('interacoes.json'),
    contraindicacoes: ler('contraindicacoes.json'),
    faixas: ler('faixas-dose.json'),
    alergias: ler('alergias.json'),
    duplicidadeClasses: ler('duplicidade.json').classes,
  };
}

export const lerCatalogo = () => ler('medicamentos-base.json');
/** Catálogo da Anvisa gerado por scripts/importar-anvisa.js: [nome, categoria, classe, registro, princípios]. */
export const lerCatalogoAnvisa = () => ler('catalogo-anvisa.json');
export const lerAlternativas = () => ler('alternativas.json');
export const lerPacientesSinteticos = () => ler('pacientes-sinteticos.json');
