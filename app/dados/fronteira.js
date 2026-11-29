// Fronteira de escala: curva vendas reais = a × gasto^b por conjunto, ajustada em log-log
// com os dias reais (resultados × snapshot de orçamento). Só vira curva com volume mínimo.
import { menosDias } from './base.js';
import { nomePais } from './explorador.js';

const REQ = { dias: 14, niveis: 3, compras: 30 };

function ajustar(pts) {
  const v = pts.filter((p) => p[0] > 0 && p[1] > 0);
  if (v.length < 3) return null;
  const X = v.map((p) => Math.log(p[0])), Y = v.map((p) => Math.log(p[1]));
  const mx = X.reduce((a, b) => a + b) / X.length, my = Y.reduce((a, b) => a + b) / Y.length;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < X.length; i++) { sxy += (X[i] - mx) * (Y[i] - my); sxx += (X[i] - mx) ** 2; }
  if (!sxx) return null;
  const b = Math.min(0.95, Math.max(0.2, sxy / sxx));
  return { a: Math.exp(my - b * mx), b };
}
// Níveis de orçamento distintos (±10%)
const niveis = (vals) => {
  const s = vals.filter((v) => v > 0).sort((a, b) => a - b), out = [];
  for (const v of s) if (!out.length || v > out[out.length - 1] * 1.1) out.push(v);
  return out.length;
};

export default {
  patches: [
    // o seletor de janela do canvas não muda esta tela (a curva usa 60 dias): vira rótulo fixo
    ["<span class=\"lbl\">Janela</span>\n<div class=\"seg\" role=\"group\" aria-label=\"Janela de tempo\">\n<sc-for list=\"{{janBtns}}\" as=\"b\" hint-placeholder-count=\"5\">\n<button type=\"button\" class=\"{{b.cls}}\" onClick=\"{{b.pick}}\">{{b.k}}</button>\n</sc-for>\n</div>", '<span class="lbl">Janela</span><span class="chip"><i>fixa</i>últimos 60 dias</span>'],

    ['const pontos = []; for (let i = 0; i < e.dias; i++) {',
     "const pontos = []; if (e.pts) e.pts.forEach((q, i) => pontos.push({ x: X(q[0]).toFixed(1), y: Y(q[1]).toFixed(1), cls: i >= e.pts.length - 2 ? 'ptm' : 'ptd' })); else for (let i = 0; i < e.dias; i++) {"],
    ['Hoje são 16 dias de gasto (US$ 137), 0 compras e um único nível de orçamento por conjunto.', '{{x_vazio}}'],
    // Meta vinda da tabela regras (vendas reais/dia no ritmo cheio e CPA médio esperado)
    ['tot(m).c >= 278', 'tot(m).c >= (D.vendasDia || 278)'],
    ['return t.s / t.c >= 8.5;', 'return t.s / t.c >= (D.cpaMeta || 8.5);'],
    ['t85.c / 278 * 100', 't85.c / (D.vendasDia || 278) * 100'],
    ['(278 - t85.c)', '((D.vendasDia || 278) - t85.c)'],
    ['278 vendas reais/dia · US$', '{{x_vendasDia}} vendas reais/dia · US$'],
    ['capacidade atual a CPA 8,50', 'capacidade atual a CPA {{x_cpaMetaT}}'],
    ['meta: 278 vendas/dia', 'meta: {{x_vendasDia}} vendas/dia'],
  ],
  extrasMock: { x_vazio: 'Hoje são 16 dias de gasto (US$ 137), 0 compras e um único nível de orçamento por conjunto.', x_vendasDia: '278', x_cpaMetaT: '8,50' },

  async dados(ctx) {
    const R = await ctx.regras();
    const desde = menosDias(ctx.ref, 59);
    const [porConjDia, snaps, porPais, total] = await Promise.all([
      ctx.agg(['meta_adset_id', 'conjunto_nome', 'dia'], { desde }),
      ctx.tabela('snapshots_conjunto', 'dia,meta_adset_id,orcamento_diario', (q) => q.eq('conta', R.conta_operacao).gte('dia', desde)),
      ctx.agg(['pais'], { desde, nivel: 'pais' }),
      ctx.agg(['dia'], { desde }),
    ]);
    const conjs = {};
    for (const r of porConjDia) (conjs[r.meta_adset_id] ||= { nome: r.conjunto_nome, dias: [] }).dias.push(r);
    const curvas = [];
    let melhorDias = 0, melhorNiveis = 0;
    for (const [id, c] of Object.entries(conjs)) {
      c.dias.sort((a, b) => (a.dia < b.dia ? -1 : 1));
      const orc = snaps.filter((s) => s.meta_adset_id === id).map((s) => +s.orcamento_diario);
      const nv = orc.some((v) => v > 0) ? niveis(orc) : niveis(c.dias.map((d) => +d.spend));
      const compras = c.dias.reduce((s, d) => s + +d.compras, 0);
      melhorDias = Math.max(melhorDias, c.dias.length); melhorNiveis = Math.max(melhorNiveis, nv);
      if (c.dias.length < REQ.dias || nv < REQ.niveis || compras < REQ.compras) continue;
      const pts = c.dias.map((d) => [+d.spend, +d.compras / R.subatrib]);
      const fit = ajustar(pts.slice(0, -2)); // os 2 últimos dias ainda maturam
      if (!fit) continue;
      const atual = orc.filter((v) => v > 0).pop() || +c.dias[c.dias.length - 1].spend;
      curvas.push({ id, nome: c.nome, a: fit.a, b: fit.b, atual, niveis: nv, dias: c.dias.length, pts });
    }
    const compras = total.reduce((s, d) => s + +d.compras, 0), spend = total.reduce((s, d) => s + +d.spend, 0);
    const reqs = [
      ['Dias com gasto (melhor conjunto)', Math.min(melhorDias, REQ.dias), REQ.dias, `${melhorDias} de ${REQ.dias}`],
      ['Níveis de orçamento por conjunto', Math.min(melhorNiveis, REQ.niveis), REQ.niveis, `${melhorNiveis} de ${REQ.niveis}`],
      ['Compras registradas', Math.min(compras, REQ.compras), REQ.compras, `${compras} de ${REQ.compras}`],
    ];
    const cpis = porPais.filter((p) => +p.instalacoes > 0).map((p) => [nomePais(p.pais), +p.spend / +p.instalacoes, +p.instalacoes])
      .sort((a, b) => a[1] - b[1]).slice(0, 6);
    const ins = !curvas.length;
    return {
      __estado: ins ? 'hoje' : 'escala',
      curvas, reqs, cpis, vendasDia: R.meta / R.preco / R.diasMes, cpaMeta: R.cpaMeta,
      __extra: () => ({
        x_vendasDia: Math.round(R.meta / R.preco / R.diasMes), x_cpaMetaT: R.cpaMeta.toFixed(2).replace('.', ','),
        x_vazio: `Hoje são ${total.length} dias com gasto (US$ ${Math.round(spend)}), ${compras} compra(s) e no máximo ${melhorNiveis} nível(is) de orçamento por conjunto.`,
      }),
    };
  },
};
