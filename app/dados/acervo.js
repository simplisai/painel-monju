// Acervo: inventário completo (anúncios → mídias CR → peças), sem escopo de conta.
// Só lê: veiculacoes, contas, ativos, mapa_midias, componentes, ativo_componentes, conceitos, teses,
// mapa_cobertura e mapa_pendencias. Os filtros do explorador rodam no navegador.

// O Supabase devolve no máximo 1000 linhas por pedido: busca em blocos até acabar.
async function tudo(ctx, nome, sel, ordem) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const bloco = await ctx.tabela(nome, sel, (q) => q.order(ordem).range(i, i + 999));
    out.push(...bloco);
    if (bloco.length < 1000) return out;
  }
}

export default {
  recarrega: [],
  async dados(ctx) {
    const [midiaLocal, minis, contas, veic, ativos, mapa, pecas, usos, conceitos, teses, cobertura, pend] = await Promise.all([
      // prévia só existe no servidor local do Mac (app/servidor.py, com o td logado)
      fetch('/midia/status', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => !!j?.ok).catch(() => false),
      ctx.tabela('ativo_miniatura', 'cr,miniatura'),
      ctx.tabela('contas', 'act_id,papel'),
      tudo(ctx, 'veiculacoes', 'meta_ad_id,conta,status', 'meta_ad_id'),
      ctx.tabela('ativos', 'cr,conceito,familia,tipo,idioma,origem_cr,status,arquivo,arquivo_link', (q) => q.order('cr')),
      tudo(ctx, 'mapa_midias', 'cr,conta,partes,anuncios_ativos,spend_7d,compras_7d', 'cr'),
      tudo(ctx, 'componentes', 'chave,unidade,midia,papel,estado,conceito,pessoa,mercado,idioma,acao,lote,arquivo,origem_cr', 'chave'),
      tudo(ctx, 'ativo_componentes', 'cr,componente', 'cr'),
      ctx.tabela('conceitos', 'conceito'),
      ctx.tabela('teses', 't'),
      ctx.tabela('mapa_cobertura', '*'),
      ctx.tabela('mapa_pendencias', 'tipo'),
    ]);

    // anúncios por papel da conta (operação, outras Monju e benchmark nunca se somam)
    const papel = Object.fromEntries(contas.map((c) => [c.act_id, c.papel]));
    const anuncios = ['operacao', 'monju', 'benchmark'].map((p) => {
      const l = veic.filter((v) => papel[v.conta] === p);
      return { papel: p, total: l.length, ativos: l.filter((v) => v.status === 'ACTIVE').length };
    }).filter((a) => a.total);

    // mapa_midias vem por CR × conta: soma as contas de cada CR
    const porCr = {};
    for (const m of mapa) {
      const x = (porCr[m.cr] ||= { partes: +m.partes || 0, ativos: 0, spend: 0, compras: 0 });
      x.ativos += +m.anuncios_ativos || 0; x.spend += +m.spend_7d || 0; x.compras += +m.compras_7d || 0;
    }
    const mini = Object.fromEntries(minis.map((m) => [m.cr, m.miniatura]));
    const midias = ativos.map((a) => ({ ...a, tg: a.arquivo_link || '', mini: mini[a.cr] || '', ...(porCr[a.cr] || { partes: 0, ativos: 0, spend: 0, compras: 0 }) }))
      .sort((p, q) => q.ativos - p.ativos || q.spend - p.spend || p.cr.localeCompare(q.cr));

    const crsDe = {};
    for (const u of usos) (crsDe[u.componente] ||= []).push(u.cr);
    const pendCont = {};
    for (const p of pend) pendCont[p.tipo] = (pendCont[p.tipo] || 0) + 1;

    return {
      __estado: 'escala', midiaLocal,
      anuncios, midias,
      // peças com arquivo no TG Drive primeiro (são as que dá para ver e ouvir)
      pecas: pecas.map((p) => ({ ...p, crs: [...new Set(crsDe[p.chave] || [])].sort() })).sort((p, q) => (!p.arquivo - !q.arquivo) || p.chave.localeCompare(q.chave)),
      cobertura,
      pendencias: Object.entries(pendCont).map(([tipo, n]) => ({ tipo, n })).sort((a, b) => b.n - a.n),
      conceitos: conceitos.length, teses: teses.length,
    };
  },
};
