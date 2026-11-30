// Caixa: resumo, demonstrativo de resultado (hoje, previsto, ontem, semana, ciclos da Apple), árvore
// conta → anúncio e fechamento diário. Tudo no dia de Brasília. Fontes: financeiro() (escopo da barra;
// carteira para a comissão; monju para a operação total) e conjuntos_hoje (previsão, lance, orçamento).
import { menosDias, cicloDe, inicioSemana } from './base.js';

export default {
  recarrega: [],
  // Cards do antigo Cockpit, agora seções da Caixa (sem duplicar "Lucro e comissão", que o placar já mostra)
  secoes: [
    { id: 'faixa', tela: 'Main', antes: '', titulo: 'Faixa, CPA e meta',
      sub: 'em que faixa a operação está, quanto ainda dá para testar, por que o CPA mudou e o ritmo da meta do ciclo · a régua tem seu próprio período',
      cards: [['Posição na régua de faixas', 'c7'], ['Orçamento de CPA', 'c5'], ['Degrau de comissão', 'c5'], ['Decomposição do CPA', 'c7'], ['Progresso da meta', 'c12']] },
  ],
  async dados(ctx) {
    const ref = ctx.ref, ontem = menosDias(ref, 1), C = cicloDe(ref), CA = cicloDe(menosDias(C.inicio, 1));
    const [R, escopo, sync, regras] = await Promise.all([ctx.regras(), ctx.escopo(), ctx.sync(), ctx.tabela('regras', 'conta_operacao')]);
    const desdeDias = CA.inicio; // ciclo anterior inteiro, para o fechamento poder mostrá-lo
    const [dias, diasOp, diasCart, aHoje, aOntem, aSemana, aCiclo, base, contas, conjuntos] = await Promise.all([
      ctx.financeiro(desdeDias, ref, 'dia_conta'),
      // operação inteira (todas as contas nossas), sempre, para o placar
      ctx.financeiro(desdeDias, ref, 'dia_conta', 'monju'),
      // carteira de quem vê, sempre, para faixa e comissão
      R.carteira ? ctx.financeiro(desdeDias, ref, 'dia_conta', 'carteira') : [],
      ctx.financeiro(ref, ref), ctx.financeiro(ontem, ontem),
      ctx.financeiro(inicioSemana(ref), ref), ctx.financeiro(C.inicio, ref),
      ctx.financeiro(menosDias(ref, 9), menosDias(ref, 3), 'dia_conta'),
      ctx.tabela('contas', 'act_id,nome,fuso,papel', (q) => q.eq('ativa', true)),
      ctx.tabela('conjuntos_hoje', 'meta_adset_id,meta_campaign_id,conta,estrutura,lance_valor,orcamento_diario,campanha_orc_diario,gasto_previsto,dias_historico,ativo,snapshot_dia',
        (q) => q.gte('snapshot_dia', menosDias(ref, 4))),
    ]);

    // Contas do escopo (para filtrar os conjuntos; o financeiro já vem filtrado)
    const cart = R.carteira;
    const noEscopo = (c) => ({
      carteira: () => !!cart?.carteira_contas.some((x) => x.conta === c.act_id),
      operacao: () => c.act_id === regras[0]?.conta_operacao,
      monju: () => ['operacao', 'monju'].includes(c.papel),
      benchmark: () => c.papel === 'benchmark',
    }[escopo] || (() => c.act_id === escopo))();
    const contasE = new Set(contas.filter(noEscopo).map((c) => c.act_id));

    // CPA base (D-3 a D-9) por conta, para as vendas previstas
    const cpaBase = {};
    for (const r of base) {
      const b = (cpaBase[r.conta] ||= { spend: 0, compras: 0, receita: 0 });
      b.spend += +r.spend; b.compras += +r.compras; b.receita += +r.receita;
    }

    // Comissão: carteira de quem vê, no ciclo (faixa pelo CPA real misturado do ciclo)
    let carteira = null;
    if (cart) {
      const pd = {};
      for (const r of diasCart) { const x = (pd[r.dia] ||= [0, 0, 0]); x[0] += +r.spend; x[1] += +r.receita; x[2] += +r.compras; }
      carteira = { porDia: pd, f1: R.faixa15, f2: R.faixa10, p1: R.p1, p2: R.p2, p3: R.p3 };
    }

    // Miniatura do vídeo e link do Telegram do CR (preview)
    const todos = [...aHoje, ...aOntem, ...aSemana, ...aCiclo];
    const vids = [...new Set(todos.map((a) => a.meta_video_id).filter(Boolean))];
    const crs = [...new Set(todos.map((a) => a.cr).filter(Boolean))];
    const [mids, ats, minCr] = await Promise.all([
      vids.length ? ctx.tabela('midias', 'meta_video_id,miniatura,miniatura_arquivo', (q) => q.in('meta_video_id', vids)) : [],
      crs.length ? ctx.tabela('ativos', 'cr,arquivo_link', (q) => q.in('cr', crs)) : [],
      crs.length ? ctx.tabela('ativo_miniatura', 'cr,miniatura', (q) => q.in('cr', crs)) : [],
    ]);

    return {
      __estado: 'escala',
      sync: sync.erro ? `sincronização falhou às ${sync.hhmm}` : sync.txt,
      sub: R.subatrib, taxa: R.taxaLoja, escopoK: escopo, ref, ciclo: C, cicloAnt: CA,
      contas: Object.fromEntries(contas.map((c) => [c.act_id, { nome: c.nome, fuso: c.fuso }])),
      dias, diasOp, arvore: { hoje: aHoje, ontem: aOntem, semana: aSemana, ciclo: aCiclo },
      conjuntos: conjuntos.filter((c) => contasE.has(c.conta)),
      cpaBase, carteira,
      // miniatura permanente (Storage) primeiro; a da Meta expira em dias
      midias: Object.fromEntries(mids.filter((m) => m.miniatura_arquivo || m.miniatura).map((m) => [m.meta_video_id, m.miniatura_arquivo || m.miniatura])),
      minisCr: Object.fromEntries(minCr.map((m) => [m.cr, m.miniatura])),
      links: Object.fromEntries(ats.filter((a) => a.arquivo_link).map((a) => [a.cr, a.arquivo_link])),
    };
  },
};
