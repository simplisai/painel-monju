// Ativos criativos: tudo por CR (vídeo), somando todos os anúncios e conjuntos.
import { desdeDaJanela, div, suficiente, cpaReal } from './base.js';
import { formulario } from '../form.js';

const PAIS = { 'ES-MX': ['MX', 'México'], 'ES-CO': ['CO', 'Colômbia'], 'ES-DO': ['DO', 'Rep. Dominicana'], 'ES-PE': ['PE', 'Peru'],
  'ES-CL': ['CL', 'Chile'], 'ES-EC': ['EC', 'Equador'], 'ES-CR': ['CR', 'Costa Rica'], 'ES-GT': ['GT', 'Guatemala'], 'ES-AR': ['AR', 'Argentina'] };

export const metricas = (r, ref) => ({
  spend: +r.spend, compras: +r.compras,
  hook: div(+r.video_3s * 100, +r.impressoes), ctr: div(+r.cliques * 100, +r.impressoes), cpi: div(+r.spend, +r.instalacoes),
  ret: ['p25', 'p50', 'p75', 'p95'].map((k) => (+r.video_3s ? Math.round((+r[k] / +r.video_3s) * 100) : 0)),
  dias: r.primeiro_dia ? Math.round((new Date(ref) - new Date(r.primeiro_dia)) / 86400000) + 1 : 0,
  posts: +r.posts || 1, ads: +r.anuncios || 0,
});

const galeriaLimite = { n: 24 };

const CAMPOS = [
  ['cr', 'Código (CR####)'], ['familia', 'Família'], ['origem_cr', 'Origem (CR do original, se for variação)'],
  ['tipo', 'Tipo', 'select', ['ORIGINAL', 'DUB', 'AVATAR', 'TRADUCAO', 'CORTE', 'REEXPORT', 'TARJA']],
  ['idioma', 'Idioma (ex.: ES-MX)'], ['arquivo', 'Arquivo no catálogo'], ['nota', 'Nota'],
];

export default {
  patches: [
    ['</button>\n</sc-for>\n</div>\n</section>', '</button>\n</sc-for>\n</div>\n<sc-if value="{{x_galMais}}" hint-placeholder-val="{{ false }}"><button type="button" class="btn" style="align-self: center" onClick="{{x_galMaisFn}}">{{x_galMaisTxt}}</button></sc-if>\n</section>'],
    // fila de vídeos sem mídia (antiga tela Vínculos, fora do menu): aviso no topo de Ativos
    ['<p>Quanto um vídeo vale somando tudo onde ele roda, e as variações escalam?</p>\n</div>',
     '<p>Quanto um vídeo vale somando tudo onde ele roda, e as variações escalam?</p>\n</div>\n<sc-if value="{{x_temFila}}" hint-placeholder-val="{{ false }}"><div class="aviso row" style="justify-content: space-between; gap: 8px 16px; margin-bottom: 16px"><span><b>{{x_filaN}} vídeos</b> · {{x_filaSub}}</span><a class="btn min" href="#/Vinculos">ligar vídeos às mídias</a></div></sc-if>'],
    ['<span class="thumb">{{g.cr}}</span>', '<span class="thumb com-img" style="{{g.miniEstilo}}">{{g.cr}}</span>'],
    // preview: link da mensagem do vídeo no Telegram (ativos.arquivo_link)
    ['<div class="thumb" style="width: 104px">{{s.cr}}.mp4</div>', '<div class="col" style="gap: 6px; align-items: flex-start"><div class="thumb com-img" style="width: 104px; {{x_miniS}}">{{s.cr}}</div><sc-if value="{{x_temTg}}" hint-placeholder-val="{{ false }}"><a class="lnk" href="{{x_tg}}" target="_blank" rel="noopener" style="font-size: 12px">abrir no Telegram</a></sc-if></div>'],
    ["fam = todos.filter((a) => a.familia === 'NADIE'), raiz = fam.find((a) => a.tipo === 'ORIGINAL');",
     "famNome = ((D.ativos.find((a) => a.cr === selCr) || {}).familia || 'NADIE'), fam = todos.filter((a) => a.familia === famNome), raiz = fam.find((a) => a.tipo === 'ORIGINAL') || fam[0];"],
    ["const ramos = ['DUB', 'AVATAR', 'TARJA'].map(", "const ramos = ['DUB', 'AVATAR', 'TARJA', 'TRADUCAO', 'CORTE', 'REEXPORT'].filter((tp) => fam.some((a) => a.tipo === tp)).map("],
    ["TARJA: 'tarja na abertura' }", "TARJA: 'tarja na abertura', TRADUCAO: 'tradução para outro idioma', CORTE: 'novo corte', REEXPORT: 'reexportação' }"],
    ["orig = m('CR0001');", 'orig = m(raiz.cr) || { ret: [0, 0, 0, 0] };'],
    ["s.cr === 'CR0001' ?", 's.cr === raiz.cr ?'],
    ['raiz: { ...raiz, cls:', 'famNome, raiz: { ...raiz, cls:'],
    ['<i>família</i>NADIE</span>', '<i>família</i>{{famNome}}</span>'],
    ['Árvore da família NADIE', 'Árvore da família {{famNome}}'],
    ['NADIE · ES neutro · 28,4 s', '{{raiz.familia}} · {{raiz.idioma}} · original'],
    ['20 ativos em 6 famílias', '{{x_galSub}}'],
    ['<a class="btn" href="Explorador.dc.html">cruzar no Explorador</a>', '<a class="btn" href="Explorador.dc.html?foco={{s.cr}}">cruzar no Explorador</a>'],
    ['<a class="btn" href="Teses.dc.html">virar tese</a>', '<a class="btn" href="Teses.dc.html?nova={{s.cr}}">virar tese</a>'],
    ['<button type="button" class="btn pri">cadastrar ativo</button>', '<button type="button" class="btn pri" onClick="{{x_cadastrar}}">cadastrar ativo</button>'],
  ],
  extrasMock: { x_galSub: '20 ativos em 6 famílias' },
  estadoInicial: (p) => (p.get('cr') ? { sel: p.get('cr') } : {}),

  async dados(ctx, state) {
    const R = await ctx.regras();
    const desde = state.jan && state.jan !== 'geral' ? desdeDaJanela(state.jan, ctx.ref) : null;
    const [fila, minis, ativos, porCr, porCrConj, porCrPais] = await Promise.all([
      // só as contagens (sem baixar a fila)
      Promise.all([
        ctx.sb.from('midias_fila').select('meta_video_id', { count: 'exact', head: true }),
        ctx.sb.from('midias_fila').select('meta_video_id', { count: 'exact', head: true }).gt('anuncios_ativos', 0),
      ]).then(([t, a]) => ({ total: t.count || 0, ativos: a.count || 0 })),
      ctx.tabela('ativo_miniatura', 'cr,miniatura'),
      ctx.tabela('ativos', 'cr,familia,origem_cr,tipo,idioma,arquivo_link', (q) => q.order('cr')),
      ctx.agg(['cr'], { desde }),
      ctx.agg(['cr', 'meta_adset_id'], { desde }),
      ctx.agg(['cr', 'pais'], { desde, nivel: 'pais' }),
    ]);
    const M = {};
    const algumOk = porCr.some((r) => r.cr && suficiente(R, +r.spend, +r.compras));
    const ins = !algumOk;
    for (const r of porCr.filter((x) => x.cr)) {
      const x = metricas(r, ctx.ref);
      // Diferença contra o original só nos conjuntos em que os dois rodaram
      const a = ativos.find((q) => q.cr === r.cr);
      let delta = null;
      if (a?.origem_cr) {
        const conjs = porCrConj.filter((q) => q.cr === r.cr).map((q) => q.meta_adset_id);
        const va = porCrConj.filter((q) => q.cr === r.cr && conjs.includes(q.meta_adset_id));
        const vo = porCrConj.filter((q) => q.cr === a.origem_cr && conjs.includes(q.meta_adset_id));
        if (vo.length) {
          const s = (l, k) => l.reduce((t, q) => t + (+q[k] || 0), 0);
          if (!ins && suficiente(R, s(va, 'spend'), s(va, 'compras')) && suficiente(R, s(vo, 'spend'), s(vo, 'compras'))) {
            const ca = cpaReal(R, s(va, 'spend'), s(va, 'compras')), co = cpaReal(R, s(vo, 'spend'), s(vo, 'compras'));
            delta = Math.round(((ca - co) / co) * 100);
          } else if (ins && s(va, 'impressoes') && s(vo, 'impressoes')) {
            delta = Math.round((s(va, 'video_3s') / s(va, 'impressoes') - s(vo, 'video_3s') / s(vo, 'impressoes')) * 1000) / 10;
          }
        }
      }
      M[r.cr] = [x.spend, x.compras, x.hook, x.ctr, x.cpi, x.ret, delta, x.dias, x.posts, x.ads];
    }
    // Prêmio de localização: dublagem regional × original, no país do sotaque
    const premio = [];
    for (const a of ativos.filter((q) => q.tipo === 'DUB' && PAIS[q.idioma])) {
      const [cod, nome] = PAIS[a.idioma];
      const d = porCrPais.find((q) => q.cr === a.cr && q.pais === cod);
      if (!d) continue;
      const o = porCrPais.find((q) => q.cr === a.origem_cr && q.pais === cod);
      let pct = null;
      if (o && suficiente(R, +d.spend, +d.compras) && suficiente(R, +o.spend, +o.compras)) {
        pct = Math.round(((cpaReal(R, +d.spend, +d.compras) - cpaReal(R, +o.spend, +o.compras)) / cpaReal(R, +o.spend, +o.compras)) * 100);
      }
      premio.push([nome, a.cr, pct, +d.compras]);
    }
    const top = porCr.filter((x) => x.cr).sort((p, q) => q.spend - p.spend)[0]?.cr;
    const familias = new Set(ativos.map((a) => a.familia));
    const M2 = Object.fromEntries(minis.map((m) => [m.cr, m.miniatura]));
    return {
      __estado: ins ? 'hoje' : 'escala',
      ativos, M, meiaVida: null, padrao: top || ativos[0]?.cr, premio,
      __extra: (v) => ({
        x_galSub: `${ativos.length} ativos em ${familias.size} famílias`,
        // miniatura do vídeo no lugar do retângulo com o nome do arquivo
        // galeria em páginas de 24 (cada ficha carrega uma imagem)
        galeria: (v.galeria || []).slice(0, galeriaLimite.n).map((g) => ({ ...g, miniEstilo: M2[g.cr] ? `background-image: url('${M2[g.cr]}')` : '' })),
        x_galMais: (v.galeria || []).length > galeriaLimite.n,
        x_galMaisTxt: `mostrar mais (${(v.galeria || []).length - galeriaLimite.n} restantes)`,
        x_galMaisFn: () => { galeriaLimite.n += 24; ctx.redesenhar && ctx.redesenhar(); },
        // mídia antiga só importa com anúncio ativo (regra do gestor): o aviso conta os ativos
        x_temFila: fila.ativos > 0, x_filaN: fila.ativos,
        x_filaSub: `com anúncio ativo e sem mídia · ${fila.total} na fila no total · vincule ao CR do catálogo ou ignore`,
        x_miniS: M2[v.s?.cr] ? `background-image: url('${M2[v.s.cr]}')` : '',
        x_tg: ativos.find((a) => a.cr === v.s?.cr)?.arquivo_link || '', x_temTg: !!ativos.find((a) => a.cr === v.s?.cr)?.arquivo_link,
        premioTxt: premio.some((p) => p[2] != null)
          ? 'Barra à esquerda = a dublagem regional tem CPA real menor que o original no mesmo país.'
          : premio.length ? 'Ainda sem compras suficientes nos dois lados para comparar sotaque × original no mesmo país.' : 'Nenhuma dublagem regional rodou no país do sotaque ainda.',
        s: { ...v.s, vidaPct: isFinite(v.s.vidaPct) ? v.s.vidaPct : 0, vidaTxt: v.s.vidaTxt.replace(/ de ~null dias/, ' dias no ar · meia-vida ainda sem estimativa'),
          vidaObs: v.s.vidaObs.startsWith('Passou') || v.s.vidaObs.startsWith('Dentro') ? 'A meia-vida dos vencedores precisa de algumas semanas de CPA diário.' : v.s.vidaObs },
        x_cadastrar: async () => {
          const r = await formulario('Cadastrar ativo', CAMPOS, { tipo: 'DUB' });
          if (!r) return;
          for (const k of Object.keys(r)) if (r[k] === '') r[k] = null;
          const { error } = await ctx.sb.from('ativos').insert({ ...r, cr: String(r.cr).toUpperCase() });
          if (error) alert('Não foi possível salvar: ' + error.message); else location.reload();
        },
      }),
    };
  },
};
