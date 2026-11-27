// Teses de escala: braço da tese = anúncios com T### no nome; controle = vídeos
// citados no campo "controle" da ficha ou, sem isso, os originais (origem_cr) dos vídeos da tese.
import { desdeDaJanela, div, suficiente } from './base.js';
import { formulario } from '../form.js';

const CAMPOS = [
  ['t', 'Código (T###)'], ['titulo', 'Tese'], ['tipo', 'Tipo (ex.: LOCALIZAÇÃO, AVATAR, PAÍS NOVO, PÚBLICO, CORTE)'],
  ['mecanismo', 'Mecanismo'], ['controle', 'Controle (cite os CR do controle)'], ['sucesso', 'Critério de sucesso'],
  ['refutacao', 'Critério de refutação'], ['orcamento', 'Orçamento US$', 'number'], ['prazo', 'Prazo', 'date'],
  ['status', 'Status', 'select', ['rascunho', 'em_andamento', 'confirmada', 'refutada', 'inconclusiva']],
];

const braco = (rows) => {
  const s = rows.reduce((o, r) => { for (const k of ['spend', 'compras', 'impressoes', 'cliques', 'instalacoes', 'video_3s']) o[k] += +r[k] || 0; return o; },
    { spend: 0, compras: 0, impressoes: 0, cliques: 0, instalacoes: 0, video_3s: 0 });
  return { spend: s.spend, compras: s.compras, hook: div(s.video_3s * 100, s.impressoes), ctr: div(s.cliques * 100, s.impressoes), cpi: div(s.spend, s.instalacoes) };
};

async function salvar(ctx, antes, pre = {}) {
  const v = await formulario(antes ? `Editar ${antes.t}` : 'Nova tese', CAMPOS, antes || { status: 'rascunho', ...pre });
  if (!v) return false;
  const reg = { ...v, t: String(v.t).toUpperCase().replace(/^T(\d+)$/, (_, n) => 'T' + String(Number(n)).padStart(3, '0')),
    orcamento: v.orcamento === '' ? null : Number(v.orcamento), prazo: v.prazo || null };
  const { error } = antes ? await ctx.sb.from('teses').update(reg).eq('t', antes.t) : await ctx.sb.from('teses').insert(reg);
  if (error) { alert('Não foi possível salvar: ' + error.message); return false; }
  return true;
}

export default {
  patches: [
    ['<button type="button" class="btn pri">nova tese</button>', '<button type="button" class="btn pri" onClick="{{x_nova}}">nova tese</button>'],
    ['<button type="button" class="btn min">editar</button>', '<button type="button" class="btn min" onClick="{{x_editar}}">editar</button>'],
    ['<a class="ent" href="Explorador.dc.html">{{e}}</a>', '<a class="ent" href="Explorador.dc.html?foco={{e}}">{{e}}</a>'],
    ['Hoje são 2 em andamento, as duas sem compras.', '{{x_placarTxt}}'],
  ],
  extrasMock: { x_placarTxt: 'Hoje são 2 em andamento, as duas sem compras.' },
  estadoInicial: (p) => (p.get('t') ? { sel: p.get('t') } : {}),

  async dados(ctx, state) {
    const R = await ctx.regras();
    const desde = state.jan && state.jan !== 'geral' ? desdeDaJanela(state.jan, ctx.ref) : null;
    const [teses, ativos, linhas] = await Promise.all([
      ctx.tabela('teses', '*', (q) => q.order('t')),
      ctx.tabela('ativos', 'cr,origem_cr'),
      ctx.agg(['t', 'cr', 'meta_adset_id'], { desde }),
    ]);
    const origem = Object.fromEntries(ativos.map((a) => [a.cr, a.origem_cr]));
    const lista = teses.map((x) => {
      const da = linhas.filter((l) => l.t === x.t);
      const crs = [...new Set(da.map((l) => l.cr).filter(Boolean))];
      const citados = (x.controle || '').match(/CR\d{4,}/g);
      const ctrl = citados ? citados : [...new Set(crs.map((c) => origem[c]).filter(Boolean))];
      const db = linhas.filter((l) => l.t !== x.t && ctrl.includes(l.cr));
      const conjA = new Set(da.map((l) => l.meta_adset_id)), mesmo = db.some((l) => conjA.has(l.meta_adset_id));
      const a = braco(da), b = braco(db);
      return {
        t: x.t, tipo: x.tipo || 'SEM TIPO', titulo: x.titulo, mecanismo: x.mecanismo || '—',
        controle: x.controle || (ctrl.length ? `${ctrl.join(', ')} (originais dos vídeos da tese)` : '—'),
        sucesso: x.sucesso || '—', refutacao: x.refutacao || '—', orcamento: x.orcamento == null ? null : +x.orcamento,
        prazo: x.prazo ? x.prazo.slice(8, 10) + '/' + x.prazo.slice(5, 7) : 'a definir',
        ents: [...crs, ...(x.entidades || [])], status: x.status, a, b,
        aviso: db.length && !mesmo ? 'Comparação contaminada: tese e controle rodam em conjuntos diferentes. A diferença pode ser do público ou da data, não da tese.' : (!db.length && da.length ? 'Sem controle com veiculação: preencha os CR do controle na ficha.' : undefined),
        __raw: x,
      };
    });
    const conc = lista.filter((x) => ['confirmada', 'refutada', 'inconclusiva'].includes(x.status));
    const tipos = [...new Set(conc.map((x) => x.tipo))];
    const placar = tipos.map((tp) => [tp, conc.filter((x) => x.tipo === tp && x.status === 'confirmada').length, conc.filter((x) => x.tipo === tp).length, '']);
    const algumCmp = lista.some((x) => suficiente(R, x.a.spend, x.a.compras) && suficiente(R, x.b.spend, x.b.compras));
    const andamento = lista.filter((x) => x.status === 'em_andamento');
    const padrao = andamento.slice().sort((p, q) => q.a.spend - p.a.spend)[0]?.t || lista[0]?.t;
    const live = {
      __estado: conc.length || algumCmp ? 'escala' : 'hoje',
      teses: lista, padrao, placar,
      __extra: (v) => ({
        x_placarTxt: `Hoje são ${andamento.length} em andamento; ${andamento.filter((x) => x.a.compras === 0).length} ainda sem compras.`,
        x_nova: async () => { if (await salvar(ctx)) location.reload(); },
        x_editar: async () => { const x = lista.find((q) => q.t === v.t.t); if (x && await salvar(ctx, x.__raw)) location.reload(); },
        // Ficha sem orçamento: evita NaN na barra
        t: { ...v.t, orcPct: isFinite(v.t.orcPct) ? v.t.orcPct : 0 },
      }),
    };
    // "virar tese" vindo de outra tela: abre a ficha nova já com a entidade
    const nova = ctx.params.get('nova');
    if (nova) {
      const prox = 'T' + String(Math.max(0, ...teses.map((x) => Number(x.t.slice(1)))) + 1).padStart(3, '0');
      setTimeout(async () => {
        const ok = await salvar(ctx, null, { t: prox, titulo: '', controle: '', mecanismo: `A partir de: ${nova}` });
        location.hash = ok ? `#/Teses?t=${prox}` : '#/Teses';
        if (ok) location.reload();
      }, 50);
    }
    return live;
  },
};
