import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { carregarTela, renderizar, definirFaixas } from './runtime.js';
import { ajustar } from './ajuste.js';
import { criarCtx } from './dados/base.js';
import { ADAPTADORES } from './dados/telas.js';

const TELAS = ['Main', 'Explorador', 'Teses', 'Ativos', 'Fronteira', 'Mercados', 'Pipeline', 'Alertas', 'Carteira', 'Conexoes', 'Sistema'];
const app = document.getElementById('app');
const sb = createClient(window.MONJU_CFG.url, window.MONJU_CFG.key);
const lerTema = () => { try { return localStorage.getItem('monju.tema') || 'escuro'; } catch { return 'escuro'; } };
const gravarTema = (t) => { try { localStorage.setItem('monju.tema', t); } catch { /* sem storage */ } };

function rotaAtual() {
  const [nome, q] = (location.hash.replace(/^#\/?/, '') || 'Main').split('?');
  return { nome: TELAS.includes(nome) ? nome : 'Main', params: new URLSearchParams(q || '') };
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
    if (!cacheTelas.has(nome)) cacheTelas.set(nome, await carregarTela(`../ui_canvas/${nome}.dc.html`, adapt.patches || []));
    const t = cacheTelas.get(nome);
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
    let live = null;
    const ctx = criarCtx(sb, params);
    const host = {
      async onState(patch) {
        if (patch.tema) gravarTema(patch.tema);
        const gatilhos = adapt.recarrega || ['jan'];
        if (!mock && adapt.dados && Object.keys(patch).some((k) => gatilhos.includes(k))) {
          if (patch.jan) ctx.params.set('jan', patch.jan);
          app.style.opacity = '0.6';
          try {
            live = await adapt.dados(ctx, inst.state);
            props.estado = live.__estado;
          } catch (e) {
            console.error(e);
            return erroTela(String(e.message || e), abrir);
          } finally { app.style.opacity = ''; }
        }
        desenhar();
      },
    };
    const inst = new t.Component(props, host);
    if (params.get('jan')) inst.state.jan = params.get('jan');
    if (adapt.estadoInicial) Object.assign(inst.state, adapt.estadoInicial(params));
    if (typeof inst.dados === 'function') {
      const dadosMock = inst.dados.bind(inst);
      inst.dados = (estado) => (live ? live : dadosMock(estado));
    }

    // Faixas de comissão da carteira em uso (no modo de exemplo, as originais do canvas)
    definirFaixas(mock ? undefined : await ctx.faixas());
    if (!mock && adapt.dados) {
      live = await adapt.dados(ctx, inst.state);
      props.estado = live.__estado;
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
      // Telas novas no menu de todas as telas (o canvas original não tem esses links)
      const nav = app.querySelector('.mj-nav');
      for (const [tela, rotulo] of [['Carteira', 'Minha carteira'], ['Conexoes', 'Conexões']]) {
        if (!nav || nav.querySelector(`[data-extra="${tela}"]`)) continue;
        const l = document.createElement('a');
        l.href = `#/${tela}`; l.textContent = rotulo; l.setAttribute('data-extra', tela);
        if (nome === tela) { l.className = 'on'; l.setAttribute('aria-current', 'page'); }
        nav.appendChild(l);
      }
      // "sair" fica na barra (o escopo some no celular)
      const barra = app.querySelector('.mj-bar');
      if (!mock && barra && !barra.querySelector('[data-sair]')) {
        const b = document.createElement('button');
        b.className = 'btn min'; b.type = 'button'; b.textContent = 'sair'; b.setAttribute('data-sair', '');
        b.onclick = async () => { await sb.auth.signOut(); login(); };
        barra.appendChild(b);
      }
      requestAnimationFrame(() => ajustar(app));
    }
    redesenhar = desenhar;
    ctx.redesenhar = desenhar;
    desenhar();
  } catch (e) {
    console.error(e);
    if (minha === geracao) erroTela(String(e.message || e), abrir);
  }
}

window.addEventListener('hashchange', abrir);
abrir();
