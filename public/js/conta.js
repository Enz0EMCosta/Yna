// Pedaços da conta usados em várias telas: avatar com foto ou iniciais, o cartão da farmacêutica
// e o modo de letras maiores.
import { esc } from '/js/api.js';

export const iniciais = (nome = '') => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

/** Aceita só fotos enviadas (data URL) ou imagens da própria YNA. */
export const fotoValida = (f) => (typeof f === 'string' && /^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|\/assets\/[\w-]+\.(svg|png|jpe?g|webp))$/.test(f) ? f : null);

/** Foto redonda (ou iniciais) de qualquer pessoa. */
export function fotoPessoa(p, classe = 'foto-pessoa') {
  const f = fotoValida(p?.foto);
  return f
    ? `<span class="${classe}"><img src="${esc(f)}" alt="" loading="lazy"></span>`
    : `<span class="${classe} sem-foto" aria-hidden="true">${esc(iniciais(p?.nome))}</span>`;
}

/** Link de telefone (só dígitos, com DDI do Brasil). */
export const linkTel = (t) => {
  const d = String(t || '').replace(/\D/g, '');
  return d.length >= 8 ? `tel:+${d.startsWith('55') ? d : `55${d}`}` : null;
};

const IC = {
  crf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4M15 10h3M15 13h3"/></svg>',
  local: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  tel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
};
export const icone = (k) => IC[k] || '';

/**
 * Cartão da farmacêutica como o paciente a vê: foto, nome, CRF, local, apresentação e botão de ligar.
 * rotulo: texto pequeno acima do nome. sobre: mostra a apresentação.
 */
export function cartaoFarmaceutica(f, { rotulo = 'Sua farmacêutica', sobre = true, ligar = true } = {}) {
  if (!f) return '';
  const tel = linkTel(f.telefone);
  return `
  <div class="farma">
    <div class="farma__topo">
      ${fotoPessoa(f, 'farma__foto')}
      <div class="farma__id">
        <small>${esc(rotulo)}</small>
        <b>${esc(f.nome)}</b>
        ${f.crf ? `<span class="farma__linha">${IC.crf}${esc(f.crf)}</span>` : ''}
      </div>
    </div>
    ${f.local_trabalho ? `<span class="farma__linha">${IC.local}${esc(f.local_trabalho)}</span>` : ''}
    ${f.telefone ? `<span class="farma__linha">${IC.tel}${esc(f.telefone)}</span>` : ''}
    ${sobre && f.sobre ? `<p class="farma__sobre">${esc(f.sobre)}</p>` : ''}
    ${ligar && tel ? `<a class="btn sec farma__ligar" href="${tel}">${IC.tel}Ligar para ${esc(f.nome.split(' ')[0])}</a>` : ''}
  </div>`;
}

/** Mostra a foto do paciente no avatar (ou as iniciais, se não houver foto). */
export function pintarAvatar(el, perfil) {
  if (!el || !perfil) return;
  const foto = fotoValida(perfil.foto);
  el.classList.toggle('com-foto', !!foto);
  el.style.backgroundImage = foto ? `url("${foto}")` : '';
  el.textContent = foto ? '' : iniciais(perfil.nome);
}

/** Liga ou desliga as letras maiores e lembra a escolha neste aparelho. */
export function textoGrande(ligado) {
  document.documentElement.classList.toggle('texto-grande', !!ligado);
  try { localStorage.setItem('yna.texto', ligado ? 'grande' : 'normal'); } catch { /* modo privado */ }
}
