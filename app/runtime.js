// Runtime das telas .dc.html (o support.js que a ferramenta de design não exporta).
// Lê o arquivo do ui_canvas sem alterá-lo, interpreta {{expr}}, <sc-for>, <sc-if>,
// onClick e this.setState, e troca só a fonte de dados.

export class DCLogic {
  constructor(props, host) { this.props = props; this.state = {}; this.__host = host; }
  setState(patch) {
    this.state = { ...this.state, ...patch };
    this.__host.onState(patch);
  }
}

function evalExpr(expr, scope) {
  const e = expr.trim();
  if (e === 'true') return true;
  if (e === 'false') return false;
  if (e === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(e)) return Number(e);
  if (/^'[^']*'$/.test(e)) return e.slice(1, -1);
  return e.split('.').reduce((o, k) => (o == null ? undefined : o[k]), scope);
}

function interp(str, scope) {
  const only = str.match(/^\s*\{\{([^}]*)\}\}\s*$/);
  if (only) return evalExpr(only[1], scope);
  return str.replace(/\{\{([^}]*)\}\}/g, (_, e) => {
    const v = evalExpr(e, scope);
    return v == null ? '' : String(v);
  });
}

// Links entre telas: "Teses.dc.html?t=T001" vira "#/Teses?t=T001"
export function rota(href) {
  const m = String(href).match(/^([A-Za-z]+)\.dc\.html(\?.*)?$/);
  return m ? `#/${m[1]}${m[2] || ''}` : href;
}

function build(node, scope, out) {
  for (const ch of node.childNodes) {
    if (ch.nodeType === 3) {
      const v = ch.data.includes('{{') ? interp(ch.data, scope) : ch.data;
      out.appendChild(document.createTextNode(v == null ? '' : String(v)));
      continue;
    }
    if (ch.nodeType !== 1) continue;
    const tag = ch.localName;
    if (tag === 'sc-for') {
      const list = interp(ch.getAttribute('list') || '', scope) || [];
      const as = ch.getAttribute('as') || 'item';
      for (const it of list) {
        const s = Object.create(scope);
        s[as] = it;
        build(ch, s, out);
      }
      continue;
    }
    if (tag === 'sc-if') {
      if (interp(ch.getAttribute('value') || '', scope)) build(ch, scope, out);
      continue;
    }
    if (tag === 'dc-import' || tag === 'helmet' || tag === 'script') continue;
    const el = document.createElementNS(ch.namespaceURI, tag);
    for (const a of ch.attributes) {
      const name = a.name;
      if (name.startsWith('hint-')) continue;
      if (name.startsWith('on')) {
        const fn = interp(a.value, scope);
        if (typeof fn === 'function') el.addEventListener(name.slice(2), (ev) => { ev.preventDefault(); fn(ev); });
        continue;
      }
      let v = a.value.includes('{{') ? interp(a.value, scope) : a.value;
      if (v == null || v === false) continue;
      if (v === true) v = '';
      if (name === 'href') v = rota(v);
      el.setAttribute(name, String(v));
    }
    build(ch, scope, el);
    out.appendChild(el);
  }
}

// Faixas de comissão da carteira em uso. Os mocks trazem 14,50 / 18,50 / 20,40 e a escala
// até 24 escritos no código; aqui eles passam a vir deste objeto (padrão = regra vigente desde 29/11/2026: 16 / 18,50).
export const F = {};
export function definirFaixas({ f1 = 16, f2 = 18.5, eq = 20.4, p1 = 0.15, p2 = 0.1, p3 = 0 } = {}) {
  const max = Math.max(24, Math.ceil(eq * 1.15));
  const pc = (v) => Math.round((v / max) * 1000) / 10;
  const br = (v) => v.toFixed(2).replace('.', ',');
  const pct = (p) => `${Math.round(p * 100)}%`;
  Object.assign(F, {
    f15: f1, f10: f2, eq, max, p1, p2, p3,
    w15: f1, w10: Math.max(0.01, f2 - f1), w0: Math.max(0.01, eq - f2), wp: Math.max(0.01, max - eq),
    p15: pc(f1), p10: pc(f2), peq: pc(eq),
    f15T: br(f1), f10T: br(f2), eqT: br(eq),
    // degrau: quanto a comissão por venda cai ao cruzar o limite da primeira faixa
    degV: br((eq - f1) * (p1 - p2)), degP: p1 ? Math.round((p1 - p2) / p1 * 100) : 0,
    // gráfico do degrau (Main): escala x de 6 a 22 (20 px por dólar), y = 125 − comissão × 50
    ...(() => {
      const X = (v) => Math.round((20 + (Math.min(22, Math.max(6, v)) - 6) * 20) * 10) / 10;
      const Y = (c) => Math.round((125 - c * 50) * 10) / 10;
      const x1 = X(f1), x2 = X(f2), xe = X(eq), y1 = Y((eq - f1) * p1), y2 = Y((eq - f1) * p2);
      return {
        gx1: x1, gx2: x2, gw15: x1 - 20, gx10: x1 + 2, gw10: Math.max(0, x2 - x1 - 2), gx0: x2 + 2, gw0: Math.max(0, xe - x2 - 2), gxp: xe + 2, gwp: Math.max(0, 340 - xe - 2),
        gLinha: `M20 ${Y((eq - 6) * p1)}L${x1} ${y1}L${x1} ${y2}L${x2} ${Y((eq - f2) * p2)}L${x2} 125L340 125`,
        gy1: y1, gy2: y2, gtx1: x1 - 6, gty1: Math.round(y1 - 8.8), gtx2: x1 + 8, gty2: Math.round(y2 - 3.5),
        gt1: `${br(f1 - 0.01)} → ${br((eq - f1 + 0.01) * p1)}`, gt2: `${br(f1 + 0.01)} → ${br((eq - f1 - 0.01) * p2)}`,
      };
    })(),
    t1: `${pct(p1)} de comissão`, t1c: pct(p1), t2: pct(p2), t3: pct(p3),
    // Mercados: faixas do quadrante (de cima para baixo, em % da altura)
    qp: pc(max - eq) , q0t: pc(max - eq), q0h: pc(eq - f2), q10t: pc(max - f2), q10h: pc(f2 - f1), q15t: pc(max - f1), q15h: pc(f1),
  });
}
definirFaixas();

function faixasDinamicas(txt) {
  const i = txt.indexOf('data-dc-script');
  if (i < 0) return txt;
  let html = txt.slice(0, i), js = txt.slice(i);
  // código: limites, equilíbrio, escala e percentuais
  js = js.replace(/\b14\.5\b/g, '__F.f15').replace(/\b18\.5\b/g, '__F.f10').replace(/\b20\.4\b/g, '__F.eq')
    .replace(/c \/ 24 \* 100/g, 'c / __F.max * 100').replace(/\/ 24 \* 100/g, '/ __F.max * 100')
    .replace('c < __F.f15 ? 0.15 : c <= __F.f10 ? 0.1 : 0', 'c < __F.f15 ? __F.p1 : c <= __F.f10 ? __F.p2 : __F.p3')
    .replace('(-neg + pos) * 0.15', '(-neg + pos) * __F.p1');
  html = html.replace('<b>US$ 0,30 por venda</b> de uma vez (−34%)', '<b>US$ {{__F.degV}} por venda</b> de uma vez (−{{__F.degP}}%)');
  html = html
    .replace('<rect class="zona" data-z="15" x="20" y="8" width="170" height="117">', '<rect class="zona" data-z="15" x="20" y="8" width="{{__F.gw15}}" height="117">')
    .replace('<rect class="zona" data-z="10" x="192" y="8" width="78" height="117">', '<rect class="zona" data-z="10" x="{{__F.gx10}}" y="8" width="{{__F.gw10}}" height="117">')
    .replace('<rect class="zona" data-z="0" x="272" y="8" width="36" height="117">', '<rect class="zona" data-z="0" x="{{__F.gx0}}" y="8" width="{{__F.gw0}}" height="117">')
    .replace('<rect class="zona" data-z="p" x="310" y="8" width="30" height="117">', '<rect class="zona" data-z="p" x="{{__F.gxp}}" y="8" width="{{__F.gwp}}" height="117">')
    .replace('<path class="ln" d="M20 17L190 80.8L190 95.5L270 115.5L270 125L340 125">', '<path class="ln" d="{{__F.gLinha}}">')
    .replace('<circle class="pt" cx="190" cy="80.8" r="4">', '<circle class="pt" cx="{{__F.gx1}}" cy="{{__F.gy1}}" r="4">')
    .replace('<circle class="pt" cx="190" cy="95.5" r="4">', '<circle class="pt" cx="{{__F.gx1}}" cy="{{__F.gy2}}" r="4">')
    .replace('<text class="tx" x="184" y="72" text-anchor="end">14,49 → 0,89</text>', '<text class="tx" x="{{__F.gtx1}}" y="{{__F.gty1}}" text-anchor="end">{{__F.gt1}}</text>')
    .replace('<text class="tx" x="198" y="92">14,51 → 0,59</text>', '<text class="tx" x="{{__F.gtx2}}" y="{{__F.gty2}}">{{__F.gt2}}</text>')
    .replace('<text x="190" y="140" text-anchor="middle">14,50</text><text x="270" y="140" text-anchor="middle">18,50</text>', '<text x="{{__F.gx1}}" y="140" text-anchor="middle">{{__F.f15T}}</text><text x="{{__F.gx2}}" y="140" text-anchor="middle">{{__F.f10T}}</text>');
  // régua de faixas
  html = html
    .replace(/data-z="15" style="flex: 14\.5">15% de comissão</g, 'data-z="15" style="flex: {{__F.w15}}">{{__F.t1}}<')
    .replace(/data-z="15" style="flex: 14\.5">15%</g, 'data-z="15" style="flex: {{__F.w15}}">{{__F.t1c}}<')
    .replace(/data-z="15" style="flex: 14\.5"/g, 'data-z="15" style="flex: {{__F.w15}}"')
    .replace(/data-z="10" style="flex: 4">10%</g, 'data-z="10" style="flex: {{__F.w10}}">{{__F.t2}}<')
    .replace(/data-z="10" style="flex: 4"/g, 'data-z="10" style="flex: {{__F.w10}}"')
    .replace(/data-z="0" style="flex: 1\.9">0%</g, 'data-z="0" style="flex: {{__F.w0}}">{{__F.t3}}<')
    .replace(/data-z="0" style="flex: 1\.9"/g, 'data-z="0" style="flex: {{__F.w0}}"')
    .replace(/data-z="p" style="flex: 3\.6"/g, 'data-z="p" style="flex: {{__F.wp}}"')
    .replace(/<span style="left: 60\.4%">14,50<\/span>/g, '<span style="left: {{__F.p15}}%">{{__F.f15T}}</span>')
    .replace(/<span style="left: 77\.1%">18,50<\/span>/g, '<span style="left: {{__F.p10}}%">{{__F.f10T}}</span>')
    .replace(/<span style="left: 85%">20,40<\/span>/g, '<span style="left: {{__F.peq}}%">{{__F.eqT}}</span>')
    .replace(/<span style="left: 60\.4%">/g, '<span style="left: {{__F.p15}}%">')
    // quadrante de Mercados
    .replace('data-z="p" style="top: 0; height: 15%;', 'data-z="p" style="top: 0; height: {{__F.qp}}%;')
    .replace('data-z="0" style="top: 15%; height: 7.9%;', 'data-z="0" style="top: {{__F.q0t}}%; height: {{__F.q0h}}%;')
    .replace('data-z="10" style="top: 22.9%; height: 16.7%;', 'data-z="10" style="top: {{__F.q10t}}%; height: {{__F.q10h}}%;')
    .replace('data-z="15" style="top: 39.6%; height: 60.4%;', 'data-z="15" style="top: {{__F.q15t}}%; height: {{__F.q15h}}%;')
    // textos com o limite da primeira faixa
    .replace(/14,50/g, '{{__F.f15T}}').replace(/18,50/g, '{{__F.f10T}}').replace(/20,40/g, '{{__F.eqT}}');
  return html + js;
}

// Carrega um .dc.html: devolve { template, helmet, Component, props }
export async function carregarTela(url, patches = []) {
  let txt = await (await fetch(url, { cache: 'no-cache' })).text();
  for (const [de, para] of patches) {
    if (!txt.includes(de)) console.warn(`[monju] trecho fixo não encontrado em ${url}: "${de}"`);
    txt = txt.split(de).join(para);
  }
  txt = faixasDinamicas(txt);
  const doc = new DOMParser().parseFromString(txt, 'text/html');
  const xdc = doc.querySelector('x-dc');
  const helmet = xdc.querySelector('helmet');
  if (helmet) helmet.remove();
  const sc = doc.querySelector('script[data-dc-script]');
  const meta = JSON.parse(sc.getAttribute('data-props') || '{}');
  const props = {};
  for (const [k, v] of Object.entries(meta)) if (!k.startsWith('$') && v && 'default' in v) props[k] = v.default;
  const Component = new Function('DCLogic', '__F', `${sc.textContent}\nreturn Component;`)(DCLogic, F);
  return { template: xdc, helmet, Component, props, titulo: doc.title };
}

export function renderizar(alvo, template, vals) {
  const frag = document.createDocumentFragment();
  build(template, { ...vals, __F: F }, frag);
  alvo.replaceChildren(frag);
}
