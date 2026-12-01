import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { carregarTela, renderizar, definirFaixas } from './runtime.js';
import { ajustar } from './ajuste.js';
import { criarSecoes } from './secoes.js';
import { criarCtx, carregarCiclos, limparCache } from './dados/base.js';
import { ADAPTADORES } from './dados/telas.js';

const MENU = [['Caixa', 'Caixa'], ['Metodo', 'Método'], ['Explorador', 'Explorador'], ['Mercados', 'Mercados'], ['Teses', 'Teses'], ['Ativos', 'Ativos criativos']];
const TELAS = ['Caixa', 'Main', 'Explorador', 'Teses', 'Ativos', 'Fronteira', 'Mercados', 'Metodo', 'Alertas', 'Carteira', 'Conexoes', 'Vinculos', 'Acervo', 'Sistema'];
const app = document.getElementById('app');
const sb = createClient(window.MONJU_CFG.url, window.MONJU_CFG.key);
const lerTema = () => { try { return localStorage.getItem('monju.tema') || 'escuro'; } catch { return 'escuro'; } };
const gravarTema = (t) => { try { localStorage.setItem('monju.tema', t); } catch { /* sem storage */ } };

function rotaAtual() {
  let [nome, q] = (location.hash.replace(/^#\/?/, '') || 'Caixa').split('?');
  if (nome === 'Pipeline') nome = 'Metodo'; // o Pipeline virou Método (29/11/2026)
  // Telas que viraram seções (29/11/2026): o link antigo abre a página que as recebeu
  if (nome === 'Main') nome = 'Caixa';
  if (nome === 'Fronteira') nome = 'Metodo';
  return { nome: TELAS.includes(nome) ? nome : 'Caixa', params: new URLSearchParams(q || '') };
}

function casca(html) {
  app.innerHTML = `<div class="mj" data-tema="${lerTema()}">${html}</div>`;
}
function esqueleto() {
  casca('<div class="host-skel"><div class="skel" style="height:56px"></div><div class="skel"></div><div class="skel"></div></div>');
}
function erroTela(msg, retry) {
  casca(`<div class="host-centro"><div class="erro host-card"><b>Não foi possível carregar os números</b><span>${msg.replace(/</g, '&lt;')}</span><button type="button" class="btn">tentar de novo</button></div></div>`);
  app.querySelector('button').onclick = retry;
}

async function login() {
  casca(`<div class="host-centro"><form class="card host-card">
    <div class="card-h"><h2>Painel estratégico</h2><p>entre com seu usuário Monju</p></div>
    <input name="email" type="email" autocomplete="username" placeholder="e-mail" required>
    <input name="senha" type="password" autocomplete="current-password" placeholder="senha" required>
    <button class="btn pri" type="submit">entrar</button>
    <span class="dim3" id="msg" style="font-size:12px"></span>
    <a class="lnk" href="#/Main?fonte=mock">ver com dados de exemplo</a></form></div>`);
  const form = app.querySelector('form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: form.email.value, password: form.senha.value });
    if (error) app.querySelector('#msg').textContent = error.message;
    else abrir();
  };
}

const cacheTelas = new Map();
let geracao = 0;
let redesenhar = null;

// Ao mudar a largura da janela, redesenha (os ajustes de rótulo dependem da largura)
let ultimaLargura = innerWidth, espera = 0;
new ResizeObserver(() => {
  if (Math.abs(innerWidth - ultimaLargura) < 4) return;
  ultimaLargura = innerWidth;
  clearTimeout(espera);
  espera = setTimeout(() => redesenhar && redesenhar(), 120);
}).observe(document.documentElement);

async function abrir() {
  const minha = ++geracao;
  redesenhar = null;
  const { nome, params } = rotaAtual();
  const mock = params.get('fonte') === 'mock';
  if (!mock) {
    const { data } = await sb.auth.getSession();
    if (!data.session) return login();
  }
  esqueleto();
  const adapt = ADAPTADORES[nome] || {};
  try {
    // modelo da tela e ciclos da Apple ao mesmo tempo (antes um esperava o outro)
    const [tpl] = await Promise.all([
      cacheTelas.get(nome) || carregarTela(`../ui_canvas/${nome}.dc.html`, adapt.patches || []),
      mock ? null : carregarCiclos(sb),
      // já começa carteira, regras e contas (ficam no cache da sessão para o resto da abertura)
      mock ? null : (() => { const c = criarCtx(sb, params); return Promise.all([c.faixas(), c.escopo(), c.tabela('contas', 'act_id,nome', (q) => q.eq('ativa', true).order('nome'))]).catch(() => null); })(),
    ]);
    cacheTelas.set(nome, tpl);
    const t = tpl;
    document.title = `${t.titulo} · Monju`;
    document.querySelectorAll('[data-helmet]').forEach((n) => n.remove());
    for (const n of t.helmet?.children || []) {
      const c = n.cloneNode(true);
      c.setAttribute('data-helmet', '');
      document.head.appendChild(c);
    }
    // responsivo.css sempre por último, para valer sobre o CSS da tela
    let resp = document.getElementById('monju-responsivo');
    if (!resp) { resp = document.createElement('link'); resp.id = 'monju-responsivo'; resp.rel = 'stylesheet'; resp.href = './responsivo.css'; }
    document.head.appendChild(resp);

    const props = { ...t.props, tema: lerTema() };
    if (mock && params.get('estado')) props.estado = params.get('estado');
    let live = null, pedido = 0;
    const ctx = criarCtx(sb, params);
    const host = {
      async onState(patch) {
        if (patch.tema) gravarTema(patch.tema);
        const gatilhos = adapt.recarrega || ['jan'];
        if (!mock && adapt.dados && Object.keys(patch).some((k) => gatilhos.includes(k))) {
          const vez = ++pedido; // cliques rápidos de período: só a resposta do último pedido desenha
          if (patch.jan) ctx.params.set('jan', patch.jan);
          app.style.opacity = '0.6';
          try {
            const novo = await adapt.dados(ctx, inst.state);
            if (vez !== pedido || minha !== geracao) return;
            live = novo;
            props.estado = live.__estado;
          } catch (e) {
            console.error(e);
            if (vez === pedido && minha === geracao) erroTela(String(e.message || e), abrir);
            return;
          } finally { if (vez === pedido) app.style.opacity = ''; }
        }
        if (minha === geracao) desenhar();
      },
    };
    const inst = new t.Component(props, host);
    if (params.get('jan')) inst.state.jan = params.get('jan');
    if (adapt.estadoInicial) Object.assign(inst.state, adapt.estadoInicial(params));
    if (typeof inst.dados === 'function') {
      const dadosMock = inst.dados.bind(inst);
      inst.dados = (estado) => (live ? live : dadosMock(estado));
    }

    // Tudo em paralelo: escopo, contas, faixas e os dados da tela
    let escopoInfo = null;
    if (mock) definirFaixas(undefined);
    else {
      const [atual, cart, contas, faixas] = await Promise.all([
        ctx.escopo(), ctx.carteira(), ctx.tabela('contas', 'act_id,nome', (q) => q.eq('ativa', true).order('nome')), ctx.faixas(),
      ]);
      escopoInfo = { atual, carteira: !!cart, contas };
      // Faixas de comissão da carteira em uso (no modo de exemplo, as originais do canvas)
      definirFaixas(faixas);
      if (adapt.dados) {
        live = await adapt.dados(ctx, inst.state);
        props.estado = live.__estado;
      }
    }
    // Cards de outras telas que esta página mostra como seção (ex.: faixa e meta na Caixa)
    let secoes = null;
    if (!mock && adapt.secoes?.length) {
      secoes = criarSecoes(adapt.secoes, { ctx, tema: props.tema, cacheTelas, adaptadores: ADAPTADORES, aoMudar: () => requestAnimationFrame(() => ajustar(app)) });
      await secoes.carregar();
    }
    if (minha !== geracao) return;

    function desenhar() {
      const vals = inst.renderVals();
      let extra = mock ? (adapt.extrasMock || {}) : (live?.__extra || {});
      if (typeof extra === 'function') extra = extra(vals);
      const tudo = { ...vals, ...extra };
      if (!vals.tema) tudo.tema = inst.state.tema || props.tema;
      renderizar(app, t.template, tudo);
      if (!mock) app.querySelectorAll('[aria-label="Estado dos dados"]').forEach((n) => n.remove());
      if (mock) {
        const esc = app.querySelector('.mj-escopo');
        if (esc) esc.textContent = 'dados de exemplo do canvas · não são números reais';
      }
      // Menu principal (29/11/2026): seis telas de análise. As demais viraram seções ou ficam em
      // "Minha conta" (carteira e conexões); Alertas e Vínculos abrem a partir da Caixa e de Ativos.
      const nav = app.querySelector('.mj-nav');
      if (nav && !nav.dataset.menu) {
        const grupo = { Caixa: ['Caixa', 'Main', 'Alertas'], Metodo: ['Metodo', 'Fronteira'], Ativos: ['Ativos', 'Vinculos', 'Acervo'] };
        nav.replaceChildren(...MENU.map(([tela, rotulo]) => {
          const l = document.createElement('a');
          l.href = `#/${tela}`; l.textContent = rotulo;
          if ((grupo[tela] || [tela]).includes(nome)) { l.className = 'on'; l.setAttribute('aria-current', 'page'); }
          return l;
        }));
        nav.dataset.menu = '1';
      }
      // Abas: "Minha conta" (Carteira e Conexões) e Ativos criativos (desempenho e acervo completo)
      const ABAS = { Carteira: 'conta', Conexoes: 'conta', Ativos: 'ativos', Acervo: 'ativos' };
      const GRUPO_ABAS = { conta: [['Carteira', 'Minha carteira'], ['Conexoes', 'Conexões e sync']], ativos: [['Ativos', 'Desempenho'], ['Acervo', 'Acervo completo']] };
      if (!mock && ABAS[nome] && !app.querySelector('[data-abas-conta]')) {
        const tit = app.querySelector('.mj-titulo');
        if (tit) {
          const abas = document.createElement('div');
          abas.className = 'seg'; abas.setAttribute('role', 'tablist'); abas.setAttribute('data-abas-conta', '');
          abas.style.margin = '0 0 4px';
          for (const [tela, rotulo] of GRUPO_ABAS[ABAS[nome]]) {
            const b = document.createElement('button');
            b.type = 'button'; b.textContent = rotulo; b.setAttribute('role', 'tab');
            if (tela === nome) { b.className = 'on'; b.setAttribute('aria-selected', 'true'); }
            b.onclick = () => { location.hash = `#/${tela}`; };
            abas.appendChild(b);
          }
          tit.parentNode.insertBefore(abas, tit);
        }
      }
      // Seletor de escopo na barra (todas as telas de dados)
      const barraE = app.querySelector('.mj-bar');
      if (!mock && barraE && adapt.dados && !['Carteira', 'Conexoes', 'Vinculos', 'Acervo'].includes(nome) && !barraE.querySelector('[data-escopo]')) {
        const box = document.createElement('div');
        box.className = 'row'; box.style.gap = '8px'; box.setAttribute('data-escopo', '');
        box.innerHTML = '<span class="lbl">Escopo</span>';
        const sel = document.createElement('select');
        sel.className = 'btn min'; sel.setAttribute('aria-label', 'Escopo dos dados');
        const opcoes = [...(escopoInfo.carteira ? [['carteira', 'Minha carteira']] : []), ['operacao', 'Operação externa'], ['monju', 'Monju geral'], ['benchmark', 'Benchmark'],
          ...escopoInfo.contas.map((c) => [c.act_id, `conta · ${c.nome}`])];
        for (const [v, t] of opcoes) { const o = document.createElement('option'); o.value = v; o.textContent = t; if (v === escopoInfo.atual) o.selected = true; sel.appendChild(o); }
        sel.onchange = () => {
          try { sessionStorage.setItem('monju.escopo', sel.value); } catch { /* sem storage */ }
          const p = new URLSearchParams(location.hash.split('?')[1] || ''); p.set('escopo', sel.value);
          location.hash = `#/${nome}?${p}`;
        };
        box.appendChild(sel);
        const sp = barraE.querySelector('.sp');
        barraE.insertBefore(box, sp || null);
      }
      // Texto de escopo no topo segue o escopo escolhido
      const escTopo = app.querySelector('.mj-escopo');
      if (!mock && escTopo && escopoInfo && adapt.dados && !['Carteira', 'Conexoes', 'Vinculos', 'Acervo'].includes(nome)) {
        const conta = escopoInfo.contas.find((c) => c.act_id === escopoInfo.atual);
        escTopo.textContent = ({ carteira: 'minha carteira', operacao: 'operação · Monju - Externo · sem Brasil', monju: 'Monju geral · todas as contas Monju', benchmark: 'benchmark' }[escopoInfo.atual]
          || `conta · ${conta?.nome || escopoInfo.atual}`) + ' · somente leitura';
      }
      // "sair" fica na barra (o escopo some no celular)
      const barra = app.querySelector('.mj-bar');
      if (!mock && barra && !barra.querySelector('[data-sair]')) {
        const b = document.createElement('button');
        b.className = 'btn min'; b.type = 'button'; b.textContent = 'sair'; b.setAttribute('data-sair', '');
        b.onclick = async () => { await sb.auth.signOut(); login(); };
        // "atualizar": busca a versão nova do app e os números de agora (apaga caches e recarrega)
        const atual = document.createElement('button');
        atual.className = 'btn min'; atual.type = 'button'; atual.textContent = 'atualizar'; atual.setAttribute('data-atualizar', '');
        atual.title = 'Buscar a versão mais nova do painel e recarregar os dados';
        atual.onclick = () => atualizarTudo(atual);
        barra.appendChild(atual);
        const conta = document.createElement('a');
        conta.className = 'btn min' + (['Carteira', 'Conexoes'].includes(nome) ? ' pri' : ''); conta.href = '#/Carteira';
        conta.textContent = 'minha conta'; conta.setAttribute('data-conta', '');
        barra.appendChild(conta);
        barra.appendChild(b);
      }
      if (secoes) secoes.inserir(app);
      // ajusta os rótulos já no desenho (sem piscar fora do card) e de novo no quadro seguinte
      ajustar(app);
      requestAnimationFrame(() => ajustar(app));
    }
    redesenhar = desenhar;
    ctx.redesenhar = desenhar;
    desenhar();
    if (!mock) preCarregar(nome);
  } catch (e) {
    console.error(e);
    if (minha === geracao) erroTela(String(e.message || e), abrir);
  }
}

// Pré-carga: depois que a tela aberta aparece, busca em segundo plano o modelo e os dados
// das outras telas, uma de cada vez, para a navegação abrir na hora. Repete a cada 4 min.
let preCarga = null;
function preCarregar(atual) {
  if (preCarga) return;
  const ordem = ['Caixa', 'Main', 'Metodo', 'Explorador', 'Ativos', 'Alertas', 'Mercados', 'Teses', 'Fronteira', 'Vinculos', 'Acervo'];
  const rodar = async () => {
    for (const nome of ordem) {
      if (nome === atual && cacheTelas.has(nome)) continue;
      await new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 2000 }) : setTimeout(r, 200)));
      try {
        const adapt = ADAPTADORES[nome] || {};
        if (!cacheTelas.has(nome)) cacheTelas.set(nome, await carregarTela(`../ui_canvas/${nome}.dc.html`, adapt.patches || []));
        if (adapt.dados) {
          const pp = new URLSearchParams(), e = rotaAtual().params.get('escopo');
          if (e) pp.set('escopo', e); // mesmo escopo da tela aberta, para a pré-carga servir
          const t = cacheTelas.get(nome), c = criarCtx(sb, pp);
          const inst = new t.Component({ ...t.props }, { onState() {} });
          if (adapt.estadoInicial) Object.assign(inst.state, adapt.estadoInicial(new URLSearchParams()));
          await adapt.dados(c, inst.state);
        }
      } catch (e) { console.warn('pré-carga', nome, e); }
    }
  };
  preCarga = rodar().finally(() => setTimeout(() => { preCarga = null; preCarregar(rotaAtual().nome); }, 240000));
}

// Atualização completa: dados em memória, caches do service worker e versão nova do app.
async function atualizarTudo(botao) {
  if (botao) { botao.disabled = true; botao.textContent = 'atualizando…'; }
  try {
    limparCache();
    if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) {
      await reg.update().catch(() => null);
      (reg.waiting || reg.installing)?.postMessage('pular-espera');
    }
  } catch (e) { console.warn('atualizar', e); }
  location.reload();
}

// PWA: service worker na raiz (escopo do app inteiro, inclusive ../ui_canvas)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['127.0.0.1', 'localhost'].includes(location.hostname))) {
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((e) => console.warn('service worker', e));
}

// Abre sempre na Caixa, no escopo da carteira de quem entra (o escopo escolhido vale até fechar o app)
if (!location.hash || location.hash === '#' || location.hash === '#/') {
  history.replaceState(null, '', location.pathname + location.search + '#/Caixa?escopo=carteira');
}
if (!rotaAtual().params.get('escopo')) { try { sessionStorage.setItem('monju.escopo', 'carteira'); } catch { /* sem storage */ } }

window.addEventListener('hashchange', abrir);
abrir();
