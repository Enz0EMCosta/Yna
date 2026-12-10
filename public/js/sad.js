// Componentes visuais do SAD (alertas, índice e decisão), usados por várias telas.
import { esc } from '/js/api.js';

export const ROTULO = { contraindicado: 'Contraindicado', grave: 'Grave', moderado: 'Moderado', leve: 'Leve' };
export const PILAR = {
  interacao: 'Interação entre remédios', duplicidade: 'Duplicidade', alergia: 'Alergia',
  comorbidade: 'Condição de saúde', dose: 'Dose', adesao: 'Adesão',
};

export const selo = (sev, n) => `<span class="sev sev-${esc(sev)}">${n ? `${esc(n)} ` : ''}${esc(ROTULO[sev] || sev)}</span>`;

/** Card de um achado: o quê (título), por quê, quão grave e o que fazer, com a fonte. */
export function cardAchado(a, { aberto = false, tecnico = false } = {}) {
  const meds = a.medicamentos.map((m) => `<span class="tag">${esc(m.id === 'novo' ? `${m.nome} (novo)` : m.nome)}</span>`).join('');
  return `
  <li class="alerta ${esc(a.severidade)}">
    <div class="alerta__topo">
      <div><span class="alerta__pilar">${esc(PILAR[a.pilar] || a.pilar)}</span></div>
      ${selo(a.severidade)}
    </div>
    <h3>${esc(a.titulo)}</h3>
    ${meds ? `<div class="alerta__meds">${meds}</div>` : ''}
    <p class="msg">${esc(tecnico ? a.justificativa : a.mensagem_paciente)}</p>
    <details${aberto ? ' open' : ''}>
      <summary>Por que e o que fazer</summary>
      <dl>
        ${tecnico ? `<dt>Para o paciente</dt><dd>${esc(a.mensagem_paciente)}</dd>` : `<dt>Explicação</dt><dd>${esc(a.justificativa)}</dd>`}
        <dt>Conduta sugerida</dt><dd>${esc(a.conduta)}</dd>
        <dt>Fonte</dt><dd>${esc(a.fonte)}</dd>
        <dt>Peso no Índice de Segurança</dt><dd>−${esc(a.penalidade)} pontos</dd>
      </dl>
    </details>
  </li>`;
}

/** Anel com o valor do índice (0–100). */
export function anel(valor, faixa, tamanho = 120, espessura = 12) {
  const r = (tamanho - espessura) / 2;
  const c = 2 * Math.PI * r;
  return `
  <div class="anel faixa-${esc(faixa)}" style="width:${tamanho}px;height:${tamanho}px" role="img" aria-label="Índice de Segurança ${valor} de 100">
    <svg width="${tamanho}" height="${tamanho}" viewBox="0 0 ${tamanho} ${tamanho}" aria-hidden="true">
      <circle cx="${tamanho / 2}" cy="${tamanho / 2}" r="${r}" fill="none" stroke="var(--lilas-3)" stroke-width="${espessura}"/>
      ${valor > 0 ? `<circle class="arco" style="--c:${c}" cx="${tamanho / 2}" cy="${tamanho / 2}" r="${r}" fill="none" stroke="var(--cor-faixa)" stroke-width="${espessura}" stroke-linecap="round"
        stroke-dasharray="${(c * valor) / 100} ${c}"/>` : ''}
    </svg>
    <b style="font-size:${Math.round(tamanho * 0.3)}px">${esc(valor)}</b>
  </div>`;
}
