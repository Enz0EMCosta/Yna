// YNA · efeitos de interface: anel do cursor, onda do clique, entrada dos elementos e contagem do índice.
(() => {
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const CLICAVEL = 'a, button, summary, label, select, [role=button], .chip span, .pac summary';

  /* ---------- anel que segue o mouse ---------- */
  if (mouse && !calmo) {
    const anel = document.createElement('div');
    anel.className = 'cursor-anel';
    anel.setAttribute('aria-hidden', 'true');
    document.addEventListener('DOMContentLoaded', () => document.body.append(anel));
    let x = -100, y = -100, ax = x, ay = y, rodando = false;
    const passo = () => {
      ax += (x - ax) * 0.22;
      ay += (y - ay) * 0.22;
      anel.style.transform = `translate(${ax}px, ${ay}px)`;
      rodando = Math.abs(x - ax) > 0.1 || Math.abs(y - ay) > 0.1;
      if (rodando) requestAnimationFrame(passo);
    };
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      x = e.clientX; y = e.clientY;
      anel.classList.add('ver');
      const alvo = e.target instanceof Element ? e.target : null;
      const desligado = alvo?.closest('button:disabled');
      anel.classList.toggle('sobre', !!alvo?.closest(CLICAVEL) && !desligado);
      anel.classList.toggle('texto', !!alvo?.closest('input:not([type=checkbox]):not([type=radio]), textarea'));
      if (!rodando) { rodando = true; requestAnimationFrame(passo); }
    }, { passive: true });
    document.addEventListener('pointerleave', () => anel.classList.remove('ver'));
    addEventListener('blur', () => anel.classList.remove('ver'));
    addEventListener('pointerdown', () => anel.classList.add('aperta'));
    addEventListener('pointerup', () => anel.classList.remove('aperta'));
  }

  /* ---------- onda ao clicar ---------- */
  if (!calmo) {
    addEventListener('pointerdown', (e) => {
      const b = e.target instanceof Element && e.target.closest('.btn, .botao, .tomei');
      if (!b || b.disabled) return;
      const r = b.getBoundingClientRect();
      const d = Math.hypot(r.width, r.height) * 2;
      const o = document.createElement('span');
      o.className = 'onda';
      o.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
      b.append(o);
      o.addEventListener('animationend', () => o.remove());
    }, { passive: true });
  }

  /* ---------- entrada escalonada ---------- */
  // Blocos da página e itens de listas entram em cascata. Cada lista anima só na primeira vez
  // que é preenchida, para não "piscar" quando o conteúdo é redesenhado (ex.: ao marcar uma dose).
  const BLOCOS = [
    '.cab h1', '.cab .data', '.cab p', '.yna-msg', '.numeros > div',
    '.seguranca', '.demo', '.grade > .secao', '.secao:not(.grade .secao)',
    '.resumo', '.s-conta', '.s-adesao', '.s-alertas', '.titulo-desk', '.nota',
    '.marca', '.acoes > *', '.lado__corpo > *',
    '.passo-n', '.cab__txt', '.passo:not([hidden]) > *',
  ].join(',');
  const LISTAS = '.doses, .meds, .alertas, .lista, .resultados, .conta, .adesao, .numeros';
  const vistas = new WeakSet();

  function marcar(el, i) {
    if (el.classList.contains('entra') || el.closest('.folha:not(.aberta)')) return;
    el.style.setProperty('--i', i);
    el.classList.add('entra');
    el.addEventListener('animationend', () => el.classList.remove('entra'), { once: true });
  }
  function lista(ul) {
    if (vistas.has(ul) || !ul.children.length) return;
    vistas.add(ul);
    [...ul.children].forEach((li, i) => marcar(li, i));
  }

  if (!calmo) {
    document.addEventListener('DOMContentLoaded', () => {
      document.querySelectorAll(BLOCOS).forEach((el, i) => marcar(el, i));
      document.querySelectorAll(LISTAS).forEach(lista);
      new MutationObserver((ms) => {
        for (const m of ms) {
          const alvo = m.target;
          if (!(alvo instanceof Element)) continue;
          if (alvo.matches(LISTAS)) lista(alvo);
          for (const n of m.addedNodes) {
            if (!(n instanceof Element)) continue;
            if (n.matches(LISTAS)) lista(n);
            n.querySelectorAll?.(LISTAS).forEach(lista);
            n.querySelectorAll?.('.anel b').forEach(contar);
            if (n.matches('.anel')) n.querySelectorAll('b').forEach(contar);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
      document.querySelectorAll('.anel b').forEach(contar);
    });
  }

  /* ---------- cabeçalho do computador: pílula que desliza e sombra ao rolar ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    const topo = document.querySelector('.topo-desk');
    if (!topo) return;
    const nav = topo.querySelector('nav');
    if (nav) {
      const pilula = document.createElement('span');
      pilula.className = 'pilula';
      pilula.setAttribute('aria-hidden', 'true');
      nav.prepend(pilula);
      const ativo = () => nav.querySelector('a[aria-current=page]');
      const mover = (a, instantaneo) => {
        if (!a) { pilula.style.width = '0px'; return; }
        if (instantaneo) pilula.style.transition = 'none';
        pilula.style.width = `${a.offsetWidth}px`;
        pilula.style.transform = `translateX(${a.offsetLeft}px)`;
        if (instantaneo) requestAnimationFrame(() => (pilula.style.transition = ''));
      };
      const inicial = () => mover(ativo(), true);
      inicial();
      document.fonts?.ready.then(inicial);
      addEventListener('resize', inicial);
      nav.querySelectorAll('a').forEach((a) => a.addEventListener('pointerenter', () => { nav.classList.add('pairando'); mover(a); }));
      nav.addEventListener('pointerleave', () => { nav.classList.remove('pairando'); mover(ativo()); });
    }
    const rolagem = document.querySelector('.rolagem');
    rolagem?.addEventListener('scroll', () => topo.classList.toggle('rolou', rolagem.scrollTop > 8), { passive: true });
  });

  /* ---------- número do índice conta de 0 até o valor ---------- */
  function contar(b) {
    const fim = Number(b.textContent);
    if (!Number.isFinite(fim) || fim <= 0 || b.dataset.contado) return;
    b.dataset.contado = '1';
    const ini = performance.now(), dur = 1000;
    const quadro = (t) => {
      const p = Math.min(1, (t - ini) / dur);
      b.textContent = Math.round(fim * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(quadro);
    };
    b.textContent = '0';
    requestAnimationFrame(quadro);
  }
})();
