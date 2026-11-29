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

// Ciclos da Apple (mês fiscal de 4 ou 5 semanas, domingo a sábado). Comissão, faixa e meta
// são apuradas no ciclo. Carregado uma vez pelo host (main.js); sem ciclos, vale o mês do calendário.
let CICLOS = [];
export async function carregarCiclos(sb) {
  if (CICLOS.length) return CICLOS;
  const { data } = await sb.from('ciclos_apple').select('nome,inicio,fim,pagamento_estimado').order('inicio');
  CICLOS = data || [];
  return CICLOS;
}
const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000);
export function cicloDe(iso = hoje()) {
  const c = CICLOS.find((x) => x.inicio <= iso && iso <= x.fim);
  if (c) return { ...c, dias: diasEntre(c.inicio, c.fim) + 1 };
  const fim = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).toISOString().slice(0, 10);
  return { nome: null, inicio: iso.slice(0, 8) + '01', fim, pagamento_estimado: null, dias: +fim.slice(8, 10) };
}
// Semana da Apple: domingo a sábado (cabe inteira no ciclo)
export const inicioSemana = (iso = hoje()) => menosDias(iso, new Date(iso + 'T12:00:00Z').getUTCDay());

// Janelas padrão: 24h = hoje; 48h = hoje e ontem; ...; geral = ciclo da Apple em curso
export function janelas(ref = hoje()) {
  return [
    { k: '24h', desde: ref },
    { k: '48h', desde: menosDias(ref, 1) },
    { k: '72h', desde: menosDias(ref, 2) },
    { k: '7d', desde: menosDias(ref, 6) },
    { k: 'geral', desde: cicloDe(ref).inicio },
  ];
}
export const desdeDaJanela = (jan, ref = hoje()) => (janelas(ref).find((j) => j.k === jan) || janelas(ref)[4]).desde;

// Cache da sessão, compartilhado entre telas: trocar de tela não busca de novo o que já veio
// nos últimos 5 minutos (o sync da Meta roda a cada 30; a casca pré-carrega a cada 4).
// Gravações recarregam a página e limpam o cache.
const CACHE = new Map();
const TTL = 300000;
const cache = {
  has: (k) => { const e = CACHE.get(k); return !!e && Date.now() - e.t < TTL; },
  get: (k) => CACHE.get(k).p,
  set: (k, p) => { CACHE.set(k, { t: Date.now(), p }); p.catch?.(() => CACHE.delete(k)); },
};
export const memo = (k, fn) => { if (!cache.has(k)) cache.set(k, fn()); return cache.get(k); };
export const limparCache = () => CACHE.clear();

export function criarCtx(sb, params) {
  const ctx = {
    sb, params, ref: hoje(),
    // Escopo escolhido na barra: carteira | operacao | monju | benchmark | act_…
    async escopo() {
      if (!ctx._E) {
        let e = params.get('escopo');
        if (!e) { try { e = sessionStorage.getItem('monju.escopo'); } catch { /* sem storage */ } }
        const c = await ctx.carteira();
        if (!e || (e === 'carteira' && !c)) e = c ? 'carteira' : 'monju';
        ctx._E = e;
      }
      return ctx._E;
    },
    async agg(dims = [], opts = {}) {
      const e = await ctx.escopo();
      if (e === 'carteira') return ctx.aggC(dims, opts);
      if (e === 'operacao') return ctx.aggOperacao(dims, opts);
      const { desde = null, ate = null, filtros = {}, nivel = '*' } = opts;
      const key = JSON.stringify(['E', e, dims, desde, ate, filtros, nivel]);
      if (!cache.has(key)) {
        cache.set(key, sb.rpc('escopo_agg', { p_escopo: e, p_dims: dims, p_desde: desde, p_ate: ate, p_filtros: filtros, p_nivel: nivel })
          .then(({ data, error }) => { if (error) throw new Error(error.message); return data || []; }));
      }
      return cache.get(key);
    },
    async aggOperacao(dims = [], { desde = null, ate = null, filtros = {}, nivel = '*' } = {}) {
      const key = JSON.stringify(['O', dims, desde, ate, filtros, nivel]);
      if (!cache.has(key)) {
        cache.set(key, sb.rpc('painel_agg', { p_dims: dims, p_desde: desde, p_ate: ate, p_filtros: filtros, p_nivel: nivel })
          .then(({ data, error }) => { if (error) throw new Error(error.message); return data || []; }));
      }
      return cache.get(key);
    },
    async tabela(nome, sel = '*', fn) {
      // a chave é a URL da consulta (tabela, colunas, filtros e valores)
      let q = sb.from(nome).select(sel);
      if (fn) q = fn(q);
      return memo('T:' + q.url.toString(), async () => {
        const { data, error } = await q;
        if (error) throw new Error(`${nome}: ${error.message}`);
        return data || [];
      });
    },
    // Carteira em uso: a própria, ou a de outra pessoa (?de=<user_id>, só admin enxerga)
    async carteira() {
      if (ctx._C === undefined) {
        const de = params.get('de');
        // sessão local (sem ida ao servidor); o token já foi validado no login
        const { data: s } = await sb.auth.getSession();
        const dono = de || s?.session?.user?.id;
        const [c] = dono ? await memo('C:' + dono, async () => {
          const { data, error } = await sb.from('carteiras').select('*, carteira_contas(conta, excluir_paises)').eq('dono', dono);
          if (error) throw new Error(error.message);
          return data || [];
        }) : [];
        ctx._C = c && c.carteira_contas?.length ? c : null;
      }
      return ctx._C;
    },
    // Agregado da carteira (contas + recortes de país + receita por país)
    async aggC(dims = [], { desde = null, ate = null, filtros = {}, nivel = '*' } = {}) {
      const c = await ctx.carteira();
      if (!c) return ctx.aggOperacao(dims, { desde, ate, filtros, nivel });
      const key = JSON.stringify(['C', c.id, dims, desde, ate, filtros, nivel]);
      if (!cache.has(key)) {
        cache.set(key, sb.rpc('carteira_agg', { p_dims: dims, p_desde: desde, p_ate: ate, p_filtros: filtros, p_nivel: nivel, p_carteira: c.id })
          .then(({ data, error }) => { if (error) throw new Error(error.message); return data || []; }));
      }
      return cache.get(key);
    },
    // Financeiro (gasto, vendas reais, receita pelo mix de países, lucro) no escopo escolhido.
    // nivel: anuncio | dia_conta | anuncio_dia
    // escopo: o da barra, ou um fixo (ex.: 'monju' para a operação inteira)
    async financeiro(de, ate, nivel = 'anuncio', escopo = null) {
      const e = escopo || await ctx.escopo(), c = await ctx.carteira();
      const key = JSON.stringify(['F', e, de, ate, nivel]);
      if (!cache.has(key)) {
        cache.set(key, sb.rpc('financeiro', { p_de: de, p_ate: ate, p_nivel: nivel, p_escopo: e, p_carteira: e === 'carteira' ? c?.id ?? null : null })
          .then(({ data, error }) => { if (error) throw new Error(error.message); return data || []; }));
      }
      return cache.get(key);
    },
    async regras() {
      if (!ctx._R) ctx._R = await memo('R:' + (params.get('de') || '') + ctx.ref, () => ctx._regras());
      return ctx._R;
    },
    async _regras() {
      {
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
        return R;
      }
    },
    async faixas() {
      const R = await ctx.regras();
      return { f1: R.faixa15, f2: R.faixa10, eq: R.liquida, p1: R.p1, p2: R.p2, p3: R.p3 };
    },
    // Estado do sync das contas que importam para quem está vendo (carteira, ou a operação)
    async sync() {
      return memo('S:' + ctx.ref, () => ctx._sync());
    },
    async _sync() {
      const c = await ctx.carteira();
      const contas = c ? c.carteira_contas.map((x) => x.conta) : ['act_1797648228154865'];
      const est = await ctx.tabela('sync_estado', 'conta,parte,ultimo_ok_em,ultimo_erro,erros_seguidos', (q) => q.in('conta', contas).eq('parte', 'base'));
      const oks = est.map((e) => e.ultimo_ok_em).filter(Boolean).sort();
      const em = oks[0] || null; // a conta mais atrasada define o "sincronizado há"
      if (!em) return { txt: 'aguardando a primeira sincronização', erro: null, em: null };
      const min = Math.round((Date.now() - new Date(em)) / 60000);
      const falha = est.find((e) => e.ultimo_erro && e.erros_seguidos > 0);
      const hhmm = new Date(em).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
      return { txt: min < 1 ? 'sincronizado agora' : min < 120 ? `sincronizado há ${min} min` : `sincronizado às ${hhmm}`, erro: falha?.ultimo_erro || null, em, hhmm };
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
// (meta mensal × 12 ÷ 364 por dia) em rampaDias. A meta do ciclo é a soma dos alvos dos dias
// do ciclo da Apple (28 ou 35 dias).
const DIA_CHEIO = 12 / 364;
export function alvoDia(R, iso) {
  const d = diasEntre(R.metaInicio, iso) + 1;
  if (d < 1) return 0;
  return R.meta * DIA_CHEIO * Math.min(1, d / R.rampaDias);
}
export function metaDoMes(R, ref) {
  const c = cicloDe(ref);
  let total = 0, ateHoje = 0;
  for (let i = 0; i < c.dias; i++) {
    const iso = menosDias(c.inicio, -i), v = alvoDia(R, iso);
    total += v; if (iso <= ref) ateHoje += v;
  }
  return { total, ateHoje, dias: c.dias, restantes: diasEntre(ref, c.fim), hoje: alvoDia(R, ref), cheio: R.meta * DIA_CHEIO, ciclo: c };
}
