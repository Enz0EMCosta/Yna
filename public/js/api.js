// Chamada à API da YNA. Lança Error com a mensagem do servidor.
export async function api(caminho, { metodo = 'GET', corpo, redirecionar401 = true } = {}) {
  const resp = await fetch(`/api${caminho}`, {
    method: metodo,
    headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
    credentials: 'same-origin',
  });
  const dados = await resp.json().catch(() => ({}));
  if (resp.status === 401 && redirecionar401) {
    location.href = '/#entrar';
    throw new Error(dados.erro || 'Sessão encerrada.');
  }
  if (!resp.ok) {
    const e = new Error(dados.erro || 'Não foi possível concluir. Tente novamente.');
    e.status = resp.status;
    throw e;
  }
  return dados;
}

/** Escapa texto vindo do servidor antes de montar HTML. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Liga o botão de mostrar/ocultar senha. */
export function ligarOlho(botao, input) {
  botao.addEventListener('click', () => {
    const ver = input.type === 'password';
    input.type = ver ? 'text' : 'password';
    botao.setAttribute('aria-pressed', String(ver));
    botao.setAttribute('aria-label', ver ? 'Ocultar senha' : 'Mostrar senha');
  });
}

let timerToast;
export function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.querySelector('.app').append(el);
  }
  el.textContent = msg;
  el.classList.add('ver');
  clearTimeout(timerToast);
  timerToast = setTimeout(() => el.classList.remove('ver'), 2600);
}
