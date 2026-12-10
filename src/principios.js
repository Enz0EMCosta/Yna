// Reduz o nome de um princípio ativo da Anvisa ao nome-base usado pela base de conhecimento.
// Ex.: "cloridrato de metformina" → "metformina"; "losartana potássica" → "losartana";
//      "dipirona monoidratada" → "dipirona"; "besilato de anlodipino" → "anlodipino".

const SAIS_PREFIXO = [
  'cloridrato', 'dicloridrato', 'bromidrato', 'iodidrato', 'maleato', 'dimaleato', 'besilato', 'mesilato', 'dimesilato',
  'succinato', 'tartarato', 'bitartarato', 'hemitartarato', 'fumarato', 'hemifumarato', 'citrato', 'sulfato', 'hemissulfato',
  'fosfato', 'difosfato', 'nitrato', 'lactato', 'gluconato', 'oxalato', 'pamoato', 'tosilato', 'xinafoato', 'malato',
  'propionato', 'dipropionato', 'valerato', 'furoato', 'butirato', 'cipionato', 'enantato', 'decanoato', 'undecilato',
  'estearato', 'palmitato', 'embonato', 'cloreto', 'brometo', 'iodeto', 'acetato', 'bissulfato', 'butilbrometo',
  'metilbrometo', 'hiclato', 'hidrobrometo', 'besilato', 'ciclato', 'hemi-hidrato', 'fosfato', 'dissodico', 'sodico', 'trometamol',
];
const SUFIXOS = new Set([
  'sodico', 'sodica', 'dissodico', 'dissodica', 'potassico', 'potassica', 'calcico', 'calcica', 'magnesico', 'magnesica',
  'monoidratado', 'monoidratada', 'di-hidratado', 'di-hidratada', 'diidratado', 'diidratada', 'tri-hidratado', 'tri-hidratada',
  'triidratado', 'triidratada', 'sesqui-hidratado', 'sesqui-hidratada', 'hemi-hidratado', 'hemi-hidratada', 'hemiidratado',
  'hemiidratada', 'pentaidratado', 'pentaidratada', 'tetraidratado', 'heptaidratado', 'hexaidratado', 'anidro', 'anidra',
  'dietilamonio', 'trometamol', 'resinato', 'micronizado', 'micronizada', 'hidratado', 'hidratada', 'base', 'colestiramina',
  'arginina', 'lisina', 'meglumina', 'olamina', 'terc-butilamina', 'erbumina', 'cloridrato', 'sesquissodico',
  'medoxomila', 'cilexetila', 'axetila', 'mofetila', 'trihidratado', 'trihidratada', 'propanodiol', 'acetonida', 'dipotassico',
  'betaciclodextrina', 'hemihidratado', 'hemihidratada', 'monossodico', 'monossodica',
]);
const CATIONS = /\s+de\s+(sodio|potassio|calcio|magnesio|zinco|aluminio|litio)$/;

const SINONIMOS = { losartan: 'losartana', 'acido acetilsalicilico': 'ácido acetilsalicílico', lidocaina: 'lidocaína', cafeina: 'cafeína' };

const semAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function principioBase(bruto) {
  // Trabalha com o texto acentuado (para exibir bonito) e compara sempre sem acento.
  let partes = String(bruto).toLowerCase().replace(/\s+/g, ' ').trim().split(' ');
  const cmp = (i) => semAcento(partes[i] ?? '');
  // "cloridrato de X", "besilato de X" → "X" (mas "cloreto de sódio" continua inteiro)
  const de = partes.findIndex((p, i) => i > 0 && p === 'de');
  if (de > 0 && de < partes.length - 1 && partes.slice(0, de).every((p) => SAIS_PREFIXO.includes(semAcento(p)) || SUFIXOS.has(semAcento(p)))
      && !/^(sodio|potassio|calcio|magnesio|zinco)$/.test(semAcento(partes.slice(de + 1).join(' ')))) {
    partes = partes.slice(de + 1);
  }
  // "trometamol cetorolaco" → "cetorolaco"
  if (partes.length > 1 && semAcento(partes[0]) === 'trometamol') partes = partes.slice(1);
  // sufixos de sal e hidratação: "losartana potássica", "dipirona monoidratada"
  while (partes.length > 1 && SUFIXOS.has(semAcento(partes.at(-1))) && partes.at(-2) !== 'de') partes.pop();
  let s = partes.join(' ');
  if (!/^(cloreto|bicarbonato|carbonato|citrato|gluconato|sulfato|fosfato|acetato|valproato|hidroxido|oxido|alginato) /.test(semAcento(s))) {
    const m = semAcento(s).match(CATIONS);
    if (m) s = s.slice(0, s.length - m[0].length);
  }
  s = s.trim();
  return SINONIMOS[semAcento(s)] ?? s;
}

/** Lista de princípios de um produto, já reduzidos e sem repetição. */
export function principiosDoProduto(campo) {
  return [...new Set(String(campo || '').split(/\s*[,;+]\s*/).map((p) => p.trim()).filter(Boolean).map(principioBase).filter(Boolean))];
}
