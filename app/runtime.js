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
// até 24 escritos no código; aqui eles passam a vir deste objeto (padrão = regra original).
export const F = {};
export function definirFaixas({ f1 = 14.5, f2 = 18.5, eq = 20.4, p1 = 0.15, p2 = 0.1, p3 = 0 } = {}) {
  const max = Math.max(24, Math.ceil(eq * 1.15));
  const pc = (v) => Math.round((v / max) * 1000) / 10;
  const br = (v) => v.toFixed(2).replace('.', ',');
  const pct = (p) => `${Math.round(p * 100)}%`;
  Object.assign(F, {
    f15: f1, f10: f2, eq, max, p1, p2, p3,
    w15: f1, w10: Math.max(0.01, f2 - f1), w0: Math.max(0.01, eq - f2), wp: Math.max(0.01, max - eq),
    p15: pc(f1), p10: pc(f2), peq: pc(eq),
    f15T: br(f1), f10T: br(f2), eqT: br(eq),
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
