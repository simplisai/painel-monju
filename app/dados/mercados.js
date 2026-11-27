// Mercados: decomposição por país (leilão × criativo × loja × app) e países-irmãos.
import { desdeDaJanela, div, suficiente, cpaReal } from './base.js';
import { nomePais } from './explorador.js';

// Grupos por idioma/região. Viram "correlação" quando há vídeos com CPA nos dois lados.
const GRUPOS = [
  ['México e América Central', ['MX', 'GT', 'HN', 'SV', 'NI', 'CR', 'PA']],
  ['Andinos', ['CO', 'EC', 'PE', 'BO', 'VE']],
  ['Caribe hispânico', ['DO', 'PR']],
  ['Cone Sul', ['CL', 'AR', 'UY', 'PY']],
];
const SOTAQUE = { MX: 'ES-MX', CO: 'ES-CO', DO: 'ES-DO', PE: 'ES-PE', CL: 'ES-CL', EC: 'ES-EC', CR: 'ES-CR', GT: 'ES-GT', AR: 'ES-AR' };

function correl(xs, ys) {
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sx += (xs[i] - mx) ** 2; sy += (ys[i] - my) ** 2; }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : null;
}

export default {
  patches: [
    ['<a class="ent" href="Ativos.dc.html">{{v}}</a>', '<a class="ent" href="Ativos.dc.html?cr={{v}}">{{v}}</a>'],
    ['<a class="btn pri" href="Explorador.dc.html">cruzar no Explorador</a>', '<a class="btn pri" href="Explorador.dc.html?foco={{sel.nome}}">cruzar no Explorador</a>'],
    ['<a class="ent" href="Explorador.dc.html" style="justify-self: start">{{d.nome}}</a>', '<a class="ent" href="Explorador.dc.html?foco={{d.nome}}" style="justify-self: start">{{d.nome}}</a>'],
    ['<a class="ent" href="Explorador.dc.html">{{p}}</a>', '<a class="ent" href="Explorador.dc.html?foco={{p}}">{{p}}</a>'],
    ['<a class="btn min" href="Teses.dc.html">virar tese</a>', '<a class="btn min" href="Teses.dc.html?nova={{b.pais}}">virar tese</a>'],
  ],
  estadoInicial: (p) => (p.get('pais') ? { sel: p.get('pais') } : {}),

  async dados(ctx, state) {
    const R = await ctx.regras();
    const desde = desdeDaJanela(state.jan || '7d', ctx.ref);
    const [porPais, porCrPais, ativos] = await Promise.all([
      ctx.agg(['pais'], { desde, nivel: 'pais' }),
      ctx.agg(['cr', 'pais'], { desde, nivel: 'pais' }),
      ctx.tabela('ativos', 'cr,idioma,tipo'),
    ]);
    const P = porPais.filter((r) => +r.spend > 0).sort((a, b) => b.spend - a.spend).slice(0, 10).map((r) => {
      const vids = porCrPais.filter((q) => q.pais === r.pais && q.cr).sort((a, b) => b.spend - a.spend).slice(0, 4).map((q) => q.cr);
      return [r.pais, nomePais(r.pais), +r.spend, +r.compras, div(+r.spend * 1000, +r.impressoes), div(+r.cliques * 100, +r.impressoes),
        div(+r.instalacoes * 100, +r.cliques), div(+r.compras * 100, +r.instalacoes), vids];
    });
    const testados = new Set(P.map((p) => p[0]));
    const cpaPor = {};
    for (const q of porCrPais.filter((x) => x.cr && suficiente(R, +x.spend, +x.compras))) (cpaPor[q.cr] ||= {})[q.pais] = cpaReal(R, +q.spend, +q.compras);

    const irmaos = GRUPOS.map(([nome, membros]) => {
      const t = membros.filter((m) => testados.has(m)), b = membros.filter((m) => !testados.has(m));
      // correlação do CPA real dos mesmos vídeos entre pares de países testados do grupo
      const xs = [], ys = [];
      for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++)
        for (const cr of Object.keys(cpaPor)) if (cpaPor[cr][t[i]] != null && cpaPor[cr][t[j]] != null) { xs.push(cpaPor[cr][t[i]]); ys.push(cpaPor[cr][t[j]]); }
      const r = xs.length >= 3 ? correl(xs, ys) : null;
      return { t, b, row: [nome, t, b, r == null ? 'hipótese' : 'correlação ' + r.toFixed(2).replace('.', ','),
        r == null ? (t.length ? `Agrupado por idioma e região; ${xs.length ? xs.length + ' par(es) de vídeo com CPA' : 'nenhum vídeo com CPA em dois países'} ainda.` : 'Nenhum país do grupo testado.')
          : `${xs.length} pares de vídeos com CPA nos dois países.`] };
    }).filter((g) => g.t.length);
    const brancos = [];
    for (const g of irmaos) for (const c of g.b) {
      const dub = ativos.find((a) => a.idioma === SOTAQUE[c]);
      const ref = P.find((p) => p[0] === g.t[0]);
      brancos.push([nomePais(c), `Irmão de ${g.t.map(nomePais).join(', ')} (US$ ${Math.round(ref[2])} testados).` + (dub ? ` Dublagem ${dub.idioma} pronta (${dub.cr}).` : ' Sem dublagem própria; reaproveitar a do país vizinho.')]);
    }
    const ins = !P.some((p) => suficiente(R, p[2], p[3]));
    return {
      __estado: ins ? 'hoje' : 'escala',
      paises: P, padrao: P[0]?.[0], irmaos: irmaos.map((g) => g.row), brancos: brancos.slice(0, 6),
    };
  },
};
