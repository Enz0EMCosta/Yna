import { ErroHttp } from './erros.js';

export const texto = (v, campo, { min = 1, max = 120, opcional = false } = {}) => {
  if (v == null || String(v).trim() === '') {
    if (opcional) return null;
    throw new ErroHttp(400, `Informe ${campo}.`);
  }
  const s = String(v).trim();
  if (s.length < min || s.length > max) throw new ErroHttp(400, `${campo[0].toUpperCase() + campo.slice(1)} deve ter entre ${min} e ${max} caracteres.`);
  return s;
};

export const numero = (v, campo, { min, max, opcional = false, inteiro = false } = {}) => {
  if (v == null || v === '') {
    if (opcional) return null;
    throw new ErroHttp(400, `Informe ${campo}.`);
  }
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < min || n > max || (inteiro && !Number.isInteger(n))) {
    throw new ErroHttp(400, `Valor inválido para ${campo}.`);
  }
  return n;
};

export const lista = (v, campo, { max = 40 } = {}) => {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > max) throw new ErroHttp(400, `Lista inválida em ${campo}.`);
  return [...new Set(v.map((x) => texto(x, campo, { max: 60 })))];
};

export const email = (v) => {
  const s = texto(v, 'o e-mail', { max: 160 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new ErroHttp(400, 'Informe um e-mail válido.');
  return s;
};

export const horario = (v) => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v))) throw new ErroHttp(400, 'Horário inválido. Use o formato HH:MM.');
  return String(v);
};

/** Valida os dados de um medicamento do paciente (usado ao salvar e ao simular). */
export function prescricao(b = {}) {
  const medicamento_id = numero(b.medicamento_id, 'o medicamento', { min: 1, max: 1e9, inteiro: true });
  const se_necessario = b.se_necessario === true;
  const dose_mg = numero(b.dose_mg, 'a dose', { min: 0.001, max: 100000, opcional: true });
  const vezes_dia = se_necessario ? 1 : numero(b.vezes_dia, 'quantas vezes ao dia', { min: 1, max: 6, inteiro: true });
  const horarios = se_necessario ? [] : (Array.isArray(b.horarios) ? b.horarios : []).map(horario).sort();
  if (!se_necessario && horarios.length !== vezes_dia) throw new ErroHttp(400, 'Informe um horário para cada dose do dia.');
  if (new Set(horarios).size !== horarios.length) throw new ErroHttp(400, 'Escolha um horário diferente para cada dose.');
  return { medicamento_id, dose_mg, vezes_dia, horarios, se_necessario };
}

/** Foto enviada pelo navegador (data URL já reduzida). null/'' remove a foto. */
export const foto = (v) => {
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) || v.length > 600_000) {
    throw new ErroHttp(400, 'Foto inválida. Use uma imagem JPG, PNG ou WebP.');
  }
  return v;
};
