// Explorador: o foco (até 3 pontos de partida) vira filtro real em painel_agg.
import { desdeDaJanela, div, suficiente, cpaReal } from './base.js';

export const PAISES = { MX: 'México', CO: 'Colômbia', DO: 'Rep. Dominicana', EC: 'Equador', PE: 'Peru', CL: 'Chile', CR: 'Costa Rica',
  PA: 'Panamá', GT: 'Guatemala', UY: 'Uruguai', AR: 'Argentina', PY: 'Paraguai', BO: 'Bolívia', HN: 'Honduras', SV: 'El Salvador',
  NI: 'Nicarágua', VE: 'Venezuela', PR: 'Porto Rico', US: 'Estados Unidos', ES: 'Espanha', PT: 'Portugal', FR: 'França', TR: 'Turquia' };
export const nomePais = (c) => PAISES[c] || c;
const codPais = (n) => Object.keys(PAISES).find((c) => PAISES[c] === n) || n;
const POS = (p) => String(p).replace('instagram:', 'IG ').replace('facebook:', 'FB ').replace('audience_network:', 'AN ').replace('messenger:', 'MSG ').replace(/_/g, ' ');

// "?foco=CR0013" ou "MX,CR0011" vindo de outras telas
export function focoDeTexto(txt) {
  return String(txt || '').split(',').filter(Boolean).slice(-3).map((r) => {
    r = decodeURIComponent(r).trim();
    if (/^CR\d{4,}$/.test(r)) return ['vídeo', r];
    if (/^T\d{3,}$/.test(r)) return ['tese', r];
    if (/^[A-Z]{2}$/.test(r)) return ['país', nomePais(r)];
    if (Object.values(PAISES).includes(r)) return ['país', r];
    if (/^\d{2}-\d{2}|^65/.test(r)) return ['idade', r];
    if (/^ES|^PT|^EN/.test(r)) return ['idioma', r];
    return ['família', r];
  });
}

const BREAK = { 'país': 'pais', idade: 'idade', 'posic.': 'posicionamento' };
function filtrosDe(foco, semNivel) {
  const filtros = {}; let nivel = '*'; const ignorados = [];
  for (const [tipo, rot] of foco) {
    const b = BREAK[tipo];
    if (b) {
      if (semNivel === b) continue;
      if (nivel !== '*' && nivel !== b) { ignorados.push(rot); continue; }
      if (semNivel) { ignorados.push(rot); continue; }
      nivel = b; filtros[b] = tipo === 'país' ? codPais(rot) : rot;
    } else {
      const k = { 'vídeo': 'cr', 'família': 'familia', idioma: 'idioma', tese: 't' }[tipo];
      if (k) filtros[k] = tipo === 'idioma' && rot === 'ES neutro' ? 'ES' : rot;
    }
  }
  return { filtros, nivel, ignorados };
}
const lerFocoSalvo = () => { try { return JSON.parse(sessionStorage.getItem('monju.foco') || 'null'); } catch { return null; } };
const salvarFoco = (f) => { try { sessionStorage.setItem('monju.foco', JSON.stringify(f)); } catch { /* sem storage */ } };

export default {
  recarrega: ['jan', 'foco', 'sel'],
  patches: [
    ['const padrao = chave === D.foco.map((x) => x[1]).join(\'+\');', "const padrao = D.__live ? true : chave === D.foco.map((x) => x[1]).join('+');"],
    ["ant: ins ? f(N.cliques / N.impressoes * 100) + '%' : '34%'", "ant: ins ? f(N.cliques / N.impressoes * 100) + '%' : (N.hook != null ? f(N.hook, 1) + '%' : '34%')"],
    ["t: ins ? 'nd' : 'queda', tTxt: ins ? 'sem dado suficiente' : 'em queda vs 7 dias'", "t: ins ? 'nd' : (N.t || 'queda'), tTxt: ins ? 'sem dado suficiente' : (N.tTxt || 'em queda vs 7 dias')"],
    ['<a class="btn pri" href="Teses.dc.html">virar tese</a>', '<a class="btn pri" href="Teses.dc.html?nova={{focoTitulo}}">virar tese</a>'],
    ['<a class="btn" href="Teses.dc.html">virar tese</a>', '<a class="btn" href="Teses.dc.html?nova={{sel.rot}}">virar tese</a>'],
    ['<a class="btn" href="Ativos.dc.html">abrir família do vídeo</a>', '<a class="btn" href="Ativos.dc.html?cr={{x_cr}}">abrir família do vídeo</a>'],
  ],
  extrasMock: { x_cr: 'CR0011' },
  estadoInicial(p) {
    const f = p.get('foco') ? focoDeTexto(p.get('foco')) : lerFocoSalvo();
    return f ? { foco: f, estadoFoco: '__live' } : {};
  },

  async dados(ctx, state) {
    const R = await ctx.regras();
    const desde = desdeDaJanela(state.jan || '7d', ctx.ref);
    const foco = state.foco || [];
    salvarFoco(foco);
    const base = filtrosDe(foco);
    const [ativos, teses, matriz, porCr, porPais, porIdade, porIdioma, nucleoR, n72, n7] = await Promise.all([
      ctx.tabela('ativos', 'cr,familia,tipo,idioma'),
      ctx.tabela('teses', 't'),
      ctx.agg(['cr', 'pais'], { desde, nivel: 'pais' }),
      ctx.agg(['cr', 'familia'], { desde }),
      ctx.agg(['pais'], { desde, nivel: 'pais' }),
      ctx.agg(['idade'], { desde, nivel: 'idade' }),
      ctx.agg(['idioma'], { desde }),
      ctx.agg([], { desde, filtros: base.filtros, nivel: base.nivel }),
      ctx.agg([], { desde: desdeDaJanela('72h', ctx.ref), filtros: base.filtros, nivel: base.nivel }),
      ctx.agg([], { desde: desdeDaJanela('7d', ctx.ref), filtros: base.filtros, nivel: base.nivel }),
    ]);
    const A = Object.fromEntries(ativos.map((a) => [a.cr, a]));
    const N0 = nucleoR[0] || {};
    const N = { spend: +N0.spend || 0, compras: +N0.compras || 0, cliques: +N0.cliques || 0, impressoes: +N0.impressoes || 0, instalacoes: +N0.instalacoes || 0,
      hook: div((+N0.video_3s || 0) * 100, +N0.impressoes) };
    const r72 = n72[0] || {}, r7 = n7[0] || {};
    if (suficiente(R, +r72.spend, +r72.compras) && suficiente(R, +r7.spend, +r7.compras)) {
      const d = (cpaReal(R, +r72.spend, +r72.compras) - cpaReal(R, +r7.spend, +r7.compras)) / cpaReal(R, +r7.spend, +r7.compras);
      [N.t, N.tTxt] = d > 0.1 ? ['queda', 'em queda vs 7 dias'] : d < -0.1 ? ['alta', 'em alta vs 7 dias'] : ['estavel', 'estável vs 7 dias'];
    } else [N.t, N.tTxt] = ['nd', 'sem tendência confiável'];

    // Painéis relacionados (cada um com o foco aplicado, menos a própria dimensão)
    const painel = async (dim, nivel, rotulo) => {
      const f = filtrosDe(foco, nivel === '*' ? null : nivel);
      const fl = { ...f.filtros };
      if (dim === 'cr') delete fl.cr;
      const rows = await ctx.agg([dim], { desde, filtros: fl, nivel });
      return { rows: rows.filter((r) => r[dim]).sort((a, b) => b.spend - a.spend).slice(0, 5).map((r) => [rotulo(r[dim]), +r.spend, +r.compras, +r.instalacoes, div(+r.cliques * 100, +r.impressoes) || 0]), ign: f.ignorados };
    };
    const crFoco = (foco.find((x) => x[0] === 'vídeo') || [])[1];
    const famFoco = (foco.find((x) => x[0] === 'família') || [])[1] || (crFoco && A[crFoco]?.familia);
    const famFiltro = famFoco ? (r) => A[r]?.familia === famFoco : () => true;
    const [pi, pp, pf, pc] = await Promise.all([
      painel('idade', 'idade', (x) => x), painel('posicionamento', 'posicionamento', POS),
      painel('cr', '*', (x) => x), painel('pais', 'pais', nomePais),
    ]);
    pf.rows = pf.rows.filter((r) => famFiltro(r[0]));
    const nota = (p, s) => (p.ign.length ? `${s} · sem recorte de ${p.ign.join(', ')} (a Meta não cruza estes cortes)` : s);
    const paineis = [
      ['por idade', nota(pi, 'onde o foco converte melhor'), pi.rows],
      ['por posicionamento', nota(pp, 'mesmo vídeo, superfícies diferentes'), pp.rows],
      ['na mesma família', famFoco ? `vídeos da família ${famFoco} neste recorte` : 'vídeos neste recorte', pf.rows],
      ['em outros países', nota(pc, 'o vencedor viaja?'), pc.rows],
    ];

    const top = (rows, k, n) => rows.filter((r) => r[k]).sort((a, b) => b.spend - a.spend).slice(0, n).map((r) => r[k]);
    const paises = top(porPais, 'pais', 8);
    const crs = top(porCr, 'cr', 10);
    const M = {};
    for (const r of matriz.filter((x) => x.cr)) (M[r.cr] ||= {})[r.pais] = [+r.spend, +r.compras];
    const videos = crs.map((c) => [c, [A[c]?.familia, A[c]?.idioma, A[c]?.tipo].filter(Boolean).join(' · ')]);
    const familias = [...new Set(porCr.map((r) => r.familia).filter(Boolean))];
    const dims = [
      ['País', 'país', paises.map(nomePais)],
      ['Vídeo', 'vídeo', crs.slice(0, 6)],
      ['Família', 'família', familias],
      ['Idade', 'idade', top(porIdade, 'idade', 6)],
      ['Idioma / sotaque', 'idioma', top(porIdioma, 'idioma', 6).map((i) => (i === 'ES' ? 'ES neutro' : i))],
      ['Tese', 'tese', teses.map((t) => t.t)],
    ];
    const ins = !suficiente(R, N.spend, N.compras);
    return {
      __live: true, __estado: ins ? 'hoje' : 'escala',
      paises, videos, dims, foco, nucleo: N, paineis, matriz: M,
      __extra: () => ({ x_cr: crFoco || crs[0] || '' }),
    };
  },
};
