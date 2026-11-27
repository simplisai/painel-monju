// Depois de desenhar: mantém rótulos posicionados (régua, comparação de teses, eixos,
// textos de gráfico) dentro do próprio cartão e afasta bolhas sobrepostas.

function dentro(el, caixa) {
  const r = el.getBoundingClientRect(), c = caixa.getBoundingClientRect();
  if (r.right > c.right - 1) {
    el.style.transform = 'translateX(-100%)';
    if (getComputedStyle(el).display === 'flex') el.style.alignItems = 'flex-end';
  } else if (r.left < c.left + 1) {
    el.style.transform = 'none';
    if (getComputedStyle(el).display === 'flex') el.style.alignItems = 'flex-start';
  }
}

function svgDentro(svg) {
  const vb = svg.viewBox && svg.viewBox.baseVal;
  if (!vb || !vb.width) return;
  for (const t of svg.querySelectorAll('text')) {
    let b;
    try { b = t.getBBox(); } catch { continue; }
    if (!b.width) continue;
    const x = Number(t.getAttribute('x'));
    if (b.x + b.width > vb.x + vb.width + 0.5) {
      t.setAttribute('text-anchor', 'end');
      t.setAttribute('x', String(Math.min(x, vb.x + vb.width - 2)));
    } else if (b.x < vb.x - 0.5) {
      t.setAttribute('text-anchor', 'start');
      t.setAttribute('x', String(Math.max(x, vb.x + 2)));
    }
  }
}

function afastarBolhas(quad) {
  const bs = [...quad.querySelectorAll('.bolha')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  const postos = [];
  for (const b of bs) {
    let dy = 0;
    for (let tent = 0; tent < 8; tent++) {
      const r = b.getBoundingClientRect();
      const bate = postos.some((p) => r.left < p.right + 2 && r.right > p.left - 2 && r.top < p.bottom + 1 && r.bottom > p.top - 1);
      if (!bate) break;
      dy -= r.height + 2;
      b.style.transform = `translate(-7px, calc(50% + ${dy}px))`;
    }
    postos.push(b.getBoundingClientRect());
  }
}

export function ajustar(raiz) {
  for (const el of raiz.querySelectorAll('.regua-mk')) dentro(el, el.closest('.regua') || el.parentElement);
  for (const el of raiz.querySelectorAll('.regua-esc span')) dentro(el, el.closest('.regua-esc'));
  for (const el of raiz.querySelectorAll('.cmp-braco span, .cmp-alvo span')) dentro(el, el.closest('.cmp'));
  for (const svg of raiz.querySelectorAll('svg.viz')) svgDentro(svg);
  for (const q of raiz.querySelectorAll('.quad')) afastarBolhas(q);
}
