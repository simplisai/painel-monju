// Seções emprestadas: uma página mostra cards de outra tela sem copiar o design nem o cálculo.
// A tela de origem é carregada, ganha a própria instância (com estado e adaptador), é desenhada
// num bloco solto e os cards pedidos (pelo aria-label ou pelo título h2) entram na grade da
// página que recebe, num invólucro `display: contents`. Cliques dentro dos cards mudam o estado
// da instância de origem e redesenham só a seção.
import { carregarTela, renderizar } from './runtime.js';

const cssCarregado = new Set();

function injetarCss(tela, t) {
  if (cssCarregado.has(tela)) return;
  for (const n of t.helmet?.children || []) {
    if (n.tagName !== 'STYLE') continue;
    const c = n.cloneNode(true);
    c.setAttribute('data-secao', tela);
    document.head.appendChild(c);
  }
  cssCarregado.add(tela);
}

// spec: { id, tela, titulo, sub, antes (aria-label do card da página antes do qual entra; vazio = fim),
//         cards: [[aria-label ou título h2, classe de coluna]] }
export function criarSecoes(specs, { ctx, tema, cacheTelas, adaptadores, aoMudar }) {
  const secoes = specs.map((spec) => ({ spec, inst: null, live: null, t: null, adapt: adaptadores[spec.tela] || {} }));

  async function preparar(s) {
    const { spec, adapt } = s;
    if (!cacheTelas.has(spec.tela)) cacheTelas.set(spec.tela, await carregarTela(`../ui_canvas/${spec.tela}.dc.html`, adapt.patches || []));
    s.t = cacheTelas.get(spec.tela);
    injetarCss(spec.tela, s.t);
    const host = {
      async onState(patch) {
        const gatilhos = adapt.recarrega || ['jan'];
        if (adapt.dados && Object.keys(patch).some((k) => gatilhos.includes(k))) {
          try { s.live = await adapt.dados(ctx, s.inst.state); if (s.live?.__estado) s.props.estado = s.live.__estado; } catch (e) { console.error('seção', spec.tela, e); }
        }
        desenharSecao(s);
        aoMudar && aoMudar();
      },
    };
    s.props = { ...s.t.props, tema };
    s.inst = new s.t.Component(s.props, host);
    if (adapt.estadoInicial) Object.assign(s.inst.state, adapt.estadoInicial(new URLSearchParams()));
    const mock = typeof s.inst.dados === 'function' ? s.inst.dados.bind(s.inst) : null;
    if (mock) s.inst.dados = (estado) => (s.live ? s.live : mock(estado));
    if (adapt.dados) s.live = await adapt.dados(ctx, s.inst.state);
    // como a casca faz: o adaptador diz se há dado suficiente ("hoje") ou não ("escala")
    if (s.live?.__estado) s.props.estado = s.live.__estado;
  }

  function desenharSecao(s) {
    const caixa = document.querySelector(`[data-secao-id="${s.spec.id}"]`);
    if (!caixa || !s.inst) return;
    let vals;
    try { vals = s.inst.renderVals(); } catch (e) { console.error('seção', s.spec.tela, e); caixa.replaceChildren(); return; }
    let extra = s.live?.__extra || {};
    if (typeof extra === 'function') extra = extra(vals);
    const solto = document.createElement('div');
    renderizar(solto, s.t.template, { ...vals, ...extra, tema });
    const achar = (rotulo) => solto.querySelector(`section[aria-label="${rotulo}"]`)
      || [...solto.querySelectorAll('.card')].find((c) => c.querySelector('h2')?.textContent.trim().startsWith(rotulo));
    const nos = [];
    if (s.spec.titulo) {
      const h = document.createElement('div');
      h.className = 'c12 secao-tit';
      h.innerHTML = `<h2></h2>${s.spec.sub ? '<p></p>' : ''}`;
      h.querySelector('h2').textContent = s.spec.titulo;
      if (s.spec.sub) h.querySelector('p').textContent = s.spec.sub;
      nos.push(h);
    }
    for (const [rotulo, cls] of s.spec.cards) {
      const card = achar(rotulo);
      if (!card) { console.warn('seção sem card', s.spec.tela, rotulo); continue; }
      if (cls) card.className = card.className.replace(/\bc\d+\b/g, '').trim() + ' ' + cls;
      nos.push(card);
    }
    caixa.replaceChildren(...nos);
  }

  return {
    async carregar() { await Promise.all(secoes.map((s) => preparar(s).catch((e) => console.error('seção', s.spec.tela, e)))); },
    // depois de cada desenho da página: cria os invólucros na grade e desenha as seções
    inserir(app) {
      const grade = app.querySelector('main .g');
      if (!grade) return;
      for (const s of secoes) {
        let caixa = grade.querySelector(`[data-secao-id="${s.spec.id}"]`);
        if (!caixa) {
          caixa = document.createElement('div');
          caixa.style.display = 'contents';
          caixa.setAttribute('data-secao-id', s.spec.id);
          const ref = s.spec.antes ? grade.querySelector(`:scope > section[aria-label="${s.spec.antes}"]`) : null;
          grade.insertBefore(caixa, ref);
        }
        desenharSecao(s);
      }
    },
  };
}
