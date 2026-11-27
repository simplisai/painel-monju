// Acesso aos dados reais. painel_agg = operação (Monju - Externo, sem Brasil);
// carteira_agg = contas da carteira do usuário, com receita pelo preço de cada país.
// Tabelas de cadastro: regras, carteiras, teses, ativos.

export const TZ = 'America/Sao_Paulo'; // fuso da conta Monju - Externo

export const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const menosDias = (iso, n) => {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
export const br = (iso) => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
export const brAno = (iso) => br(iso) + '/' + iso.slice(0, 4);

// Janelas padrão: 24h = hoje; 48h = hoje e ontem; ...; geral = mês de apuração
export function janelas(ref = hoje()) {
  return [
    { k: '24h', desde: ref },
    { k: '48h', desde: menosDias(ref, 1) },
    { k: '72h', desde: menosDias(ref, 2) },
    { k: '7d', desde: menosDias(ref, 6) },
    { k: 'geral', desde: ref.slice(0, 8) + '01' },
  ];
}
export const desdeDaJanela = (jan, ref = hoje()) => (janelas(ref).find((j) => j.k === jan) || janelas(ref)[4]).desde;

export function criarCtx(sb, params) {
  const cache = new Map();
  const ctx = {
    sb, params, ref: hoje(),
    async agg(dims = [], { desde = null, ate = null, filtros = {}, nivel = '*' } = {}) {
      const key = JSON.stringify([dims, desde, ate, filtros, nivel]);
      if (!cache.has(key)) {
        cache.set(key, sb.rpc('painel_agg', { p_dims: dims, p_desde: desde, p_ate: ate, p_filtros: filtros, p_nivel: nivel })
          .then(({ data, error }) => { if (error) throw new Error(error.message); return data || []; }));
      }
      return cache.get(key);
    },
    async tabela(nome, sel = '*', fn) {
      let q = sb.from(nome).select(sel);
      if (fn) q = fn(q);
      const { data, error } = await q;
      if (error) throw new Error(`${nome}: ${error.message}`);
      return data || [];
    },
    // Carteira em uso: a própria, ou a de outra pessoa (?de=<user_id>, só admin enxerga)
    async carteira() {
      if (ctx._C === undefined) {
        const de = params.get('de');
        const { data: u } = await sb.auth.getUser();
        const dono = de || u?.user?.id;
        const [c] = dono ? await ctx.tabela('carteiras', '*, carteira_contas(conta, excluir_paises)', (q) => q.eq('dono', dono)) : [];
        ctx._C = c && c.carteira_contas?.length ? c : null;
      }
      return ctx._C;
    },
    // Agregado da carteira (contas + recortes de país + receita por país)
    async aggC(dims = [], { desde = null, ate = null, filtros = {}, nivel = '*' } = {}) {
      const c = await ctx.carteira();
      if (!c) return ctx.agg(dims, { desde, ate, filtros, nivel });
      const key = JSON.stringify(['C', c.id, dims, desde, ate, filtros, nivel]);
      if (!cache.has(key)) {
        cache.set(key, sb.rpc('carteira_agg', { p_dims: dims, p_desde: desde, p_ate: ate, p_filtros: filtros, p_nivel: nivel, p_carteira: c.id })
          .then(({ data, error }) => { if (error) throw new Error(error.message); return data || []; }));
      }
      return cache.get(key);
    },
    async regras() {
      if (!ctx._R) {
        const [[r], c] = await Promise.all([ctx.tabela('regras'), ctx.carteira()]);
        const R = {
          ...r,
          preco: +r.preco, liquida: +r.preco * (1 - +r.taxa_loja), subatrib: +r.subatrib, taxaLoja: +r.taxa_loja,
          faixa15: +r.faixa15, faixa10: +r.faixa10, meta: +r.meta_mes, cambio: +r.cambio,
          diasMes: r.dias_mes, minCompras: r.min_compras, minSpend: +r.min_spend, alvo: r.alvo_braco,
          cpaMeta: +r.cpa_meta, metaInicio: r.meta_inicio, rampaDias: r.rampa_dias,
          p1: 0.15, p2: 0.1, p3: 0, carteira: c, temMeta: true, precoPadrao: true,
        };
        if (c) {
          Object.assign(R, {
            faixa15: +c.f1_ate, faixa10: +c.f2_ate, p1: +c.f1_pct, p2: +c.f2_pct, p3: +c.f3_pct,
            meta: c.meta_mes == null ? null : +c.meta_mes, cpaMeta: c.cpa_meta == null ? null : +c.cpa_meta,
            metaInicio: c.meta_inicio, rampaDias: c.rampa_dias,
          });
          R.temMeta = R.meta != null && R.metaInicio && R.rampaDias;
          // Receita líquida média por venda da carteira, pelo preço de cada país (últimos 30 dias)
          const porPais = await ctx.aggC(['pais'], { desde: menosDias(ctx.ref, 29), nivel: 'pais' });
          const vendas = porPais.reduce((s, x) => s + (+x.compras || 0), 0) / R.subatrib;
          const rec = porPais.reduce((s, x) => s + (+x.receita_liq || 0), 0);
          let liq = vendas > 0 ? rec / vendas : null;
          if (liq == null) { // sem vendas: média dos países ponderada pelo gasto
            const precos = await ctx.tabela('receita_pais', 'pais,liquido_usd');
            const P = Object.fromEntries(precos.map((p) => [p.pais, +p.liquido_usd]));
            const g = porPais.filter((x) => P[x.pais] != null);
            const sp = g.reduce((s, x) => s + +x.spend, 0);
            if (sp > 0) liq = g.reduce((s, x) => s + P[x.pais] * +x.spend, 0) / sp;
          }
          if (liq) { R.liquida = liq; R.preco = liq / (1 - R.taxaLoja); R.precoPadrao = false; }
        }
        ctx._R = R;
      }
      return ctx._R;
    },
    async faixas() {
      const R = await ctx.regras();
      return { f1: R.faixa15, f2: R.faixa10, eq: R.liquida, p1: R.p1, p2: R.p2, p3: R.p3 };
    },
    async sync() {
      const [a] = await ctx.tabela('auditoria', 'em,depois', (q) => q.eq('autor', 'meta-sync').order('em', { ascending: false }).limit(1));
      if (!a) return { txt: 'sem sincronização registrada', erro: null, em: null };
      const min = Math.round((Date.now() - new Date(a.em)) / 60000);
      const erro = (a.depois?.report || []).find((r) => r.erro)?.erro || null;
      const hhmm = new Date(a.em).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
      return { txt: min < 1 ? 'sincronizado agora' : min < 120 ? `sincronizado há ${min} min` : `sincronizado às ${hhmm}`, erro, em: a.em, hhmm };
    },
  };
  return ctx;
}

// Soma linhas de agregado
export function soma(rows) {
  const o = { spend: 0, impressoes: 0, cliques: 0, instalacoes: 0, compras: 0, video_3s: 0, p25: 0, p50: 0, p75: 0, p95: 0, anuncios: 0 };
  for (const r of rows) for (const k of Object.keys(o)) o[k] += +r[k] || 0;
  return o;
}
export const suficiente = (R, spend, compras) => compras >= R.minCompras && spend >= R.minSpend;
export const cpaReal = (R, spend, compras) => (compras > 0 ? (spend / compras) * R.subatrib : null);
export const div = (a, b) => (b ? a / b : null);

// Meta progressiva: faturamento diário sobe em linha reta do início até o ritmo cheio
// (meta mensal ÷ dias daquele mês) em rampaDias; depois cada mês fecha a meta cheia.
const diasNoMes = (iso) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).getUTCDate();
export function alvoDia(R, iso) {
  const d = Math.round((new Date(iso + 'T12:00:00Z') - new Date(R.metaInicio + 'T12:00:00Z')) / 86400000) + 1;
  if (d < 1) return 0;
  return (R.meta / diasNoMes(iso)) * Math.min(1, d / R.rampaDias);
}
export function metaDoMes(R, ref) {
  const ano = +ref.slice(0, 4), mes = +ref.slice(5, 7), dias = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  let total = 0, ateHoje = 0;
  for (let i = 1; i <= dias; i++) {
    const iso = `${ref.slice(0, 8)}${String(i).padStart(2, '0')}`, v = alvoDia(R, iso);
    total += v; if (iso <= ref) ateHoje += v;
  }
  return { total, ateHoje, dias, restantes: dias - +ref.slice(8, 10), hoje: alvoDia(R, ref), cheio: R.meta / R.diasMes };
}
