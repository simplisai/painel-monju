// Cockpit econômico: janelas 24h/48h/72h/7d/geral da operação + funil + alertas.
import { janelas, soma, suficiente, div, brAno, br, metaDoMes } from './base.js';
import { F } from '../runtime.js';
import { calcularAlertas, paraCockpit } from './alertas.js';

const funil = (t) => ({
  cpm: div(t.spend * 1000, t.impressoes), ctr: div(t.cliques, t.impressoes),
  cliqueInst: div(t.instalacoes, t.cliques), instCompra: div(t.compras, t.instalacoes),
});

export default {
  patches: [
    ['sincronizado há 12 min', '{{x_sync}}'],
    ['dado insuficiente · 0 compras, US$ 137 investidos', 'dado insuficiente · {{x_insTxt}}'],
    ['US$ 137 até agora, em 14 anúncios', '{{x_gastoTxt}}'],
    ['maturando · fecha em ~{{lucroHojeProj}}', '{{x_matTxt}}'],
    ['<p>bruto do mês × ritmo necessário</p>', '<p>{{x_metaSub}}</p>'],
    ['<span class="lbl">Para a meta com CPA 8–9</span>', '<span class="lbl">{{x_metaLbl}}</span>'],
    ['<span style="left: 35.4%">meta 8–9</span>', '<span style="left: {{x_metaP}}%">{{x_metaTxt}}</span>'],
    ['<span style="left: 60.4%">14,50</span>', '<span style="left: 60.4%">{{x_f15Txt}}</span>'],
  ],
  extrasMock: (v) => ({
    x_sync: 'sincronizado há 12 min', x_insTxt: '0 compras, US$ 137 investidos',
    x_gastoTxt: 'US$ 137 até agora, em 14 anúncios', x_matTxt: 'maturando · fecha em ~' + v.lucroHojeProj,
    x_metaSub: 'bruto do mês × ritmo necessário', x_metaLbl: 'Para a meta com CPA 8–9', x_metaP: 35.4, x_metaTxt: 'meta 8–9', x_f15Txt: '14,50',
  }),

  async dados(ctx) {
    const R = await ctx.regras();
    const J = janelas(ctx.ref);
    const [linhas, sync, al] = await Promise.all([
      Promise.all(J.map((j) => ctx.aggC([], { desde: j.desde, ate: ctx.ref }))),
      ctx.sync(),
      calcularAlertas(ctx),
    ]);
    const tot = linhas.map(soma);
    const janelasD = J.map((j, i) => ({ k: j.k, spend: tot[i].spend, compras: tot[i].compras, instalacoes: tot[i].instalacoes, ...(i < 2 ? { mat: 1 } : {}) }));
    const mes = tot[4], dia = tot[0], ref7 = tot[3];
    const ins = !suficiente(R, mes.spend, mes.compras);

    // Decomposição: contribuição de cada termo de CPA = CPM ÷ (1000 × CTR × clique→inst × inst→compra), hoje × 7d
    const a = funil(dia), b = funil(ref7);
    const pct = (x, y, inverso) => (x && y ? ((inverso ? y / x : x / y) - 1) * 100 : 0);
    const decomp = [
      { nome: 'Leilão', sub: 'CPM', pct: pct(a.cpm, b.cpm, false) },
      { nome: 'Criativo', sub: 'CTR único', pct: pct(a.ctr, b.ctr, true) },
      { nome: 'Loja', sub: 'clique → instalação', pct: pct(a.cliqueInst, b.cliqueInst, true) },
      { nome: 'App / paywall', sub: 'instalação → compra', pct: pct(a.instCompra, b.instCompra, true) },
    ];
    const anuncios = Math.max(...linhas[4].map((r) => +r.anuncios || 0), 0);
    const M = R.temMeta ? metaDoMes(R, ctx.ref) : null;
    const fatMes = (mes.compras / R.subatrib) * R.preco;
    const fmt = (n, d = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const prim = linhas[4][0]?.primeiro_dia;
    // Sem carteira: números da operação, sem comissão nem meta pessoal
    const semCarteira = {
      x_metaSub: 'você ainda não tem carteira: monte a sua para ver meta e comissão', x_metaLbl: 'Meta', metaExige: 'sem carteira',
      x_metaP: 0, x_metaTxt: '', x_f15Txt: F.f15T, metaV: '—', fatPct: 0, fatPctTxt: '—', projPct: 0, projV: '—', ritmoPct: 0, ritmoAtual: '—', ritmoNec: '—',
      comHoje: '—', faixaTxt: 'sem carteira', comPorVenda: 'monte sua carteira', comMes: '—', comProj: '—',
    };
    const semMeta = {
      x_metaSub: 'sua carteira ainda não tem meta', x_metaLbl: 'Meta', metaExige: 'defina em Minha carteira',
      x_metaP: 0, x_metaTxt: '', x_f15Txt: F.f15T, metaV: '—', fatPct: 0, fatPctTxt: '—', projPct: 0, projV: '—', ritmoPct: 0, ritmoAtual: '—', ritmoNec: '—',
    };

    return {
      __estado: ins ? 'hoje' : 'escala',
      REGRAS: { preco: R.preco, liquida: R.liquida, subatrib: R.subatrib, cambio: R.cambio, meta: R.meta, diasMes: R.diasMes },
      periodo: `${br(J[4].desde)} a ${brAno(ctx.ref)}`,
      diaDoMes: Number(ctx.ref.slice(8, 10)),
      janelas: janelasD,
      funil: funil(mes),
      decomp,
      alertas: paraCockpit(al.alertas),
      __extra: (v) => ({
        x_sync: sync.erro ? `sincronização falhou às ${sync.hhmm}` : sync.txt,
        x_insTxt: `${mes.compras} compra(s), US$ ${Math.round(mes.spend)} investidos`,
        x_gastoTxt: `US$ ${Math.round(mes.spend)} até agora, em ${anuncios} anúncios${prim ? ' desde ' + br(prim) : ''}`,
        x_matTxt: 'maturando · conversões ainda chegam por até 7 dias',
        // Meta progressiva (rampa de R.rampaDias dias até US$ R.meta/mês)
        ...(!R.carteira ? semCarteira : !M ? semMeta : (() => {
          // Ritmo pelos dias em que houve operação no mês (não pelo dia do calendário)
          const ini = [J[4].desde, prim || ctx.ref].sort()[1];
          const diasAtivos = Math.round((new Date(ctx.ref) - new Date(ini)) / 86400000) + 1;
          const ritmo = fatMes / diasAtivos;
          const m = v.moeda === 'R$' ? R.cambio : 1, proj = fatMes + ritmo * M.restantes;
          const cpaMeta = R.cpaMeta ?? R.faixa15;
          const perto = Math.abs(cpaMeta - R.faixa15) < 1.5;
          const vendasHoje = M.hoje / R.preco;
          return {
            x_metaSub: `bruto do mês · rampa até US$ ${fmt(R.meta / 1000)} mil/mês em ${R.rampaDias} dias (desde ${br(R.metaInicio)}) · preço de cada país`,
            x_metaLbl: `Meta de hoje com CPA ${fmt(cpaMeta, 2)}`,
            x_metaP: Math.min(100, (cpaMeta / F.max) * 100), x_metaTxt: perto ? '' : `meta ${fmt(cpaMeta, 2)}`,
            x_f15Txt: !perto ? F.f15T : Math.abs(cpaMeta - R.faixa15) < 0.005 ? `${F.f15T} · meta` : `${F.f15T} · meta ${fmt(cpaMeta, 2)}`,
            metaExige: `~${fmt(vendasHoje)} vendas reais · US$ ${fmt(vendasHoje * cpaMeta)} em tráfego`,
            metaV: fmt(M.total * m), fatPct: M.total ? (fatMes / M.total) * 100 : 0, fatPctTxt: fmt(M.total ? (fatMes / M.total) * 100 : 0, 1),
            projPct: M.total ? Math.min(100, (proj / M.total) * 100) : 0, projV: fmt(proj * m),
            ritmoPct: M.total ? (M.ateHoje / M.total) * 100 : 0,
            ritmoAtual: fmt(ritmo * m),
            ritmoNec: fmt((Math.max(0, M.total - fatMes) / Math.max(1, M.restantes + 1)) * m),
          };
        })()),
        // Sem "-0" vindo do arredondamento do mock
        ...(R.carteira ? {} : { comHoje: '—', faixaTxt: 'sem carteira', comMes: '—', comProj: '—' }),
        comPorVenda: !R.carteira ? 'monte sua carteira' : /^US\$ -0,00/.test(v.comPorVenda) || v.faixaTxt === 'faixa 0%' ? 'sem comissão nesta faixa' : v.comPorVenda,
        comProj: !R.carteira ? '—' : String(v.comProj).replace(/^US\$ -0$/, 'US$ 0'), comVendaNum: String(v.comVendaNum).replace(/^-0,00$/, '0,00'), comMes: !R.carteira ? '—' : String(v.comMes).replace(/^US\$ -0$/, 'US$ 0'),
        alertas: v.alertas.length ? v.alertas : [{ imp: '—', impSub: '', t: 'Nada pedindo ação agora', d: 'Nenhuma regra disparou no mês atual.', href: '#/Alertas' }],
      }),
    };
  },
};
