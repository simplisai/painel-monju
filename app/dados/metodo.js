// Método (antigo Pipeline): gasto por estrutura, funil e vereditos dos criativos nos lotes de
// limite de lance (view lote_criativos, regras da estrategista-monju), equação da escala e fila
// de vídeos prontos que ainda não rodaram no país do próprio sotaque.
import { menosDias, alvoDia } from './base.js';
import { nomePais } from './explorador.js';

const SOTAQUE_PAIS = { 'ES-MX': 'MX', 'ES-CO': 'CO', 'ES-DO': 'DO', 'ES-PE': 'PE', 'ES-CL': 'CL', 'ES-EC': 'EC', 'ES-CR': 'CR', 'ES-GT': 'GT' };
// Referência da estrategista (27/11/2026): um vencedor sustenta de US$ 95 a 157 por dia
const GASTO_VENCEDOR_REF = 126;

export default {
  recarrega: [],
  // Antiga Fronteira de escala: onde pôr o próximo dólar e se a meta é viável
  secoes: [
    { id: 'escala', tela: 'Fronteira', antes: 'Taxa de acerto por origem', titulo: 'Escala: onde pôr o próximo dólar',
      sub: 'curva de saturação dos conjuntos sem teto nos últimos 60 dias e a viabilidade da meta',
      cards: [['Curva de saturação', 'c8'], ['Onde colocar o próximo dólar', 'c4'], ['Viabilidade da meta', 'c7'], ['Confiança da estimativa', 'c5']] },
  ],
  async dados(ctx) {
    const ref = ctx.ref;
    const [R, escopo, contas, regras, lote, conjuntos, ativos, fin7] = await Promise.all([
      ctx.regras(), ctx.escopo(),
      ctx.tabela('contas', 'act_id,nome,papel', (q) => q.eq('ativa', true)),
      ctx.tabela('regras', 'conta_operacao,teto_cpa,teto_cpa_br'),
      ctx.tabela('lote_criativos', '*'),
      ctx.tabela('conjuntos_hoje', 'meta_adset_id,meta_campaign_id,campanha_nome,conta,estrutura,lance_valor,orcamento_diario,campanha_orc_diario,gasto_medio_3d,dias_historico,ativo'),
      ctx.tabela('ativos', 'cr,tipo,idioma,origem_cr,status'),
      ctx.financeiro(menosDias(ref, 6), ref),
    ]);
    const reg = regras[0] || {};
    const cart = R.carteira;
    const noEscopo = (c) => ({
      carteira: () => !!cart?.carteira_contas.some((x) => x.conta === c.act_id),
      operacao: () => c.act_id === reg.conta_operacao,
      monju: () => ['operacao', 'monju'].includes(c.papel),
      benchmark: () => c.papel === 'benchmark',
    }[escopo] || (() => c.act_id === escopo))();
    const contasE = new Set(contas.filter(noEscopo).map((c) => c.act_id));
    const A = Object.fromEntries(ativos.map((a) => [a.cr, a]));
    // miniaturas: por CR (ativo_miniatura) e, para vídeo sem CR, pela mídia
    const vidsSemCr = [...new Set(lote.filter((c) => !c.cr && c.meta_video_id).map((c) => c.meta_video_id))];
    const [mCr, mVid] = await Promise.all([
      ctx.tabela('ativo_miniatura', 'cr,miniatura'),
      vidsSemCr.length ? ctx.tabela('midias', 'meta_video_id,miniatura,miniatura_arquivo', (q) => q.in('meta_video_id', vidsSemCr)) : [],
    ]);
    const minis = { ...Object.fromEntries(mVid.map((m) => [m.meta_video_id, m.miniatura_arquivo || m.miniatura])), ...Object.fromEntries(mCr.map((m) => [m.cr, m.miniatura])) };
    const cri = lote.filter((c) => contasE.has(c.conta)).map((c) => ({
      ...c, spend: +c.spend, compras: +c.compras, compras_d3: +c.compras_d3, lance: c.lance == null ? null : +c.lance,
      tipo: A[c.cr]?.tipo || null, mini: minis[c.cr] || minis[c.meta_video_id] || null,
    }));

    // Gasto dos últimos 7 dias por estrutura (estrutura atual de cada conjunto)
    const est = Object.fromEntries(conjuntos.map((c) => [c.meta_adset_id, c.estrutura]));
    const estrutura = { limite: 0, sem_teto: 0, vitalicio: 0 };
    for (const a of fin7) { const e = est[a.meta_adset_id]; if (e in estrutura) estrutura[e] += +a.spend; }

    // Formatos (campanhas) dos lotes: lance, orçamento de hoje, gasto médio e CPA do gerenciador
    const formatos = {};
    for (const c of conjuntos.filter((x) => x.estrutura === 'limite' && contasE.has(x.conta))) {
      const m = (formatos[c.campanha_nome] ||= { lance: null, orc: 0, gasto: 0, camp: {}, dias: 0 });
      m.dias = Math.max(m.dias, +c.dias_historico || 0);
      if (c.lance_valor != null) m.lance = m.lance ? [Math.min(m.lance[0], +c.lance_valor), Math.max(m.lance[1], +c.lance_valor)] : [+c.lance_valor, +c.lance_valor];
      if (c.ativo) {
        if (c.orcamento_diario != null) m.orc += +c.orcamento_diario;
        else if (c.campanha_orc_diario != null && !m.camp[c.meta_campaign_id]) { m.camp[c.meta_campaign_id] = 1; m.orc += +c.campanha_orc_diario; }
        m.gasto += +c.gasto_medio_3d || 0;
      }
    }
    for (const [nome, m] of Object.entries(formatos)) {
      const l = cri.filter((c) => c.campanha_nome === nome);
      const s = l.reduce((x, c) => x + c.spend, 0), k = l.reduce((x, c) => x + c.compras, 0);
      m.cpaGer = k > 0 ? s / k : null;
      if (!m.orc) m.orc = null;
    }

    // Meta de tráfego de hoje (rampa da carteira) e gasto que um vencedor sustenta
    let metaDia = null;
    if (cart && R.temMeta && R.cpaMeta) {
      const vendas = alvoDia(R, ref) / R.preco;
      metaDia = { trafego: vendas * R.cpaMeta, fonte: 'rampa da sua carteira, hoje' };
    }
    // só conta como vencedor em escala o criativo que foi validado no limite de lance
    const emEscala = new Set(cri.filter((c) => c.em_escala && c.cr && ['sinal_vencedor', 'validado'].includes(c.veredito)).map((c) => c.cr));
    let gastoVencedor = { v: GASTO_VENCEDOR_REF, fonte: 'referência da estrategista, US$ 95 a 157 por dia (ainda sem vencedor validado em escala para medir)' };
    if (emEscala.size) {
      const g = fin7.filter((a) => emEscala.has(a.cr) && ['sem_teto', 'vitalicio'].includes(est[a.meta_adset_id])).reduce((s, a) => s + +a.spend, 0);
      if (g > 0) gastoVencedor = { v: g / 7 / emEscala.size, fonte: `medido: média dos ${emEscala.size} vencedor(es) validados em escala nos últimos 7 dias` };
    }

    // Fila: vídeos prontos que ainda não rodaram no país do próprio sotaque (como no antigo Pipeline)
    const [porCr, porCrPais] = await Promise.all([ctx.agg(['cr'], {}), ctx.agg(['cr', 'pais'], { nivel: 'pais' })]);
    const rodou = porCr.filter((r) => r.cr && +r.spend > 0);
    const fila = [];
    for (const a of ativos.filter((x) => x.status !== 'arquivado')) {
      const pais = SOTAQUE_PAIS[a.idioma];
      if (!pais) continue;
      const noPais = porCrPais.find((q) => q.cr === a.cr && q.pais === pais);
      if (noPais && +noPais.spend >= R.minSpend) continue;
      const algum = rodou.find((r) => r.cr === a.cr);
      fila.push([a.cr, a.tipo, `rodar em ${nomePais(pais)}`, noPais ? `Só US$ ${Math.round(noPais.spend)} no país do sotaque até agora.` : algum ? `Já rodou fora do país do sotaque (US$ ${Math.round(algum.spend)}), nunca no próprio.` : 'Pronto e nunca veiculado.']);
    }

    return {
      __estado: 'escala',
      sub: R.subatrib, teto: { fora: +reg.teto_cpa || 14.5, br: +reg.teto_cpa_br || 16 },
      contas: Object.fromEntries(contas.map((c) => [c.act_id, c.nome])),
      estrutura, criativos: cri, formatos, metaDia, gastoVencedor, fila: fila.slice(0, 6),
    };
  },
};
