// YNA · tema claro/escuro. Carregado no <head> (sem defer) para aplicar o tema antes da primeira pintura.
// A troca usa View Transitions: o novo tema cresce num círculo a partir do botão (0,78 s, power2.inOut).
(() => {
  const CHAVE = 'yna.tema';
  const raiz = document.documentElement;
  const ler = () => { try { return localStorage.getItem(CHAVE); } catch { return null; } };
  const gravar = (t) => { try { localStorage.setItem(CHAVE, t); } catch { /* modo privado */ } };
  raiz.dataset.theme = ler() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  try { if (localStorage.getItem('yna.texto') === 'grande') raiz.classList.add('texto-grande'); } catch { /* modo privado */ }

  const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const power2InOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  function sincronizar() {
    const escuro = raiz.dataset.theme === 'dark';
    document.querySelectorAll('[data-tema]').forEach((b) => {
      b.setAttribute('aria-pressed', String(escuro));
      b.setAttribute('aria-label', escuro ? 'Desligar modo noite' : 'Ligar modo noite');
      b.title = escuro ? 'Modo dia' : 'Modo noite';
    });
  }
  function aplicar(t) { raiz.dataset.theme = t; gravar(t); sincronizar(); }

  async function trocar(botao) {
    const novo = raiz.dataset.theme === 'dark' ? 'light' : 'dark';
    if (!document.startViewTransition || calmo()) return aplicar(novo);
    const r = botao?.getBoundingClientRect();
    const x = r ? r.left + r.width / 2 : innerWidth / 2;
    const y = r ? r.top + r.height / 2 : 0;
    const raio = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    raiz.style.setProperty('--vt-x', `${x}px`);
    raiz.style.setProperty('--vt-y', `${y}px`);
    raiz.style.setProperty('--vt-r', '0px');
    raiz.style.setProperty('--vt-d', '0.8s');
    raiz.classList.add('tema-trocando');
    const vt = document.startViewTransition(() => aplicar(novo));
    vt.finished.finally(() => raiz.classList.remove('tema-trocando'));
    try { await vt.ready; } catch { return; }
    const inicio = performance.now(), dur = 780;
    const quadro = (agora) => {
      const p = Math.min(1, (agora - inicio) / dur);
      raiz.style.setProperty('--vt-r', `${raio * power2InOut(p)}px`);
      if (p < 1) requestAnimationFrame(quadro);
    };
    requestAnimationFrame(quadro);
  }

  document.addEventListener('click', (e) => {
    const b = e.target instanceof Element && e.target.closest('[data-tema]');
    if (b) trocar(b);
  });
  document.addEventListener('DOMContentLoaded', sincronizar);
  // Outra aba trocou o tema: acompanha.
  addEventListener('storage', (e) => { if (e.key === CHAVE && e.newValue) aplicar(e.newValue); });
})();
