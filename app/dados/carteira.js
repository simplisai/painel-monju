// Minha carteira: contas com receita, faixas de comissão, meta com rampa e receita por país.
// Dono e admin leem e editam (RLS em carteiras e carteira_contas).
import { desdeDaJanela } from './base.js';

const NOMES = { act_1797648228154865: 'Monju - Externo', act_5771998239692036: 'Monju 4', act_1453023023520818: 'Lucas - Pessoal' };
const num = (v) => { const n = Number(String(v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
// aceita "14,50", "14.50" e "14.5"
const dec = (v) => { const s = String(v ?? '').trim(); if (!s) return null; const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return Number.isFinite(n) ? n : null; };

export default {
  async dados(ctx) {
    const de = ctx.params.get('de');
    const { data: u } = await ctx.sb.auth.getUser();
    const eu = u?.user?.id;
    const dono = de || eu;
    const [perfis, eh, veic, c, R] = await Promise.all([
      ctx.tabela('perfis', 'user_id,nome,papel'),
      ctx.sb.rpc('eh_admin').then((r) => !!r.data),
      ctx.tabela('veiculacoes', 'conta'),
      ctx.carteira(),
      ctx.regras(),
    ]);
    const [cart] = await ctx.tabela('carteiras', '*, carteira_contas(conta, excluir_paises)', (q) => q.eq('dono', dono));
    const contasIds = [...new Set([...veic.map((v) => v.conta), ...(cart?.carteira_contas || []).map((x) => x.conta)])].sort();
    const marc = Object.fromEntries((cart?.carteira_contas || []).map((x) => [x.conta, x]));
    const desde = desdeDaJanela('geral', ctx.ref);
    const porPais = c ? await ctx.aggC(['pais'], { desde, nivel: 'pais' }) : [];
    const rp = await ctx.tabela('receita_pais', 'pais,nome,moeda,preco_local,bruto_usd,liquido_usd');
    const P = Object.fromEntries(rp.map((p) => [p.pais, p]));
    const fmtLocal = (p) => `${p.moeda} ${Number(p.preco_local).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`;
    const precos = porPais.filter((x) => +x.spend > 0).sort((a, b) => b.spend - a.spend).slice(0, 10).map((x) => {
      const p = P[x.pais];
      return p ? [p.nome, x.pais, fmtLocal(p), +p.bruto_usd, +p.liquido_usd] : [x.pais, x.pais, 'sem preço · padrão', R.preco, R.preco * (1 - R.taxaLoja)];
    });
    const donos = eh
      ? perfis.map((p) => ({ id: p.user_id, nome: p.user_id === eu ? `${p.nome || 'eu'} (você)` : (p.nome || p.user_id.slice(0, 8)) }))
      : [{ id: eu, nome: 'você' }];
    const pctOuPadrao = (v, d) => (v == null ? d : Math.round(+v * 10000) / 100);
    const salvo = cart?.atualizado_em ? `salvo em ${new Date(cart.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'ainda não salva';

    return {
      __estado: 'escala',
      escopo: dono === eu ? 'sua carteira · só você e o admin veem' : 'carteira de outra pessoa · visão do admin',
      donos, dono,
      contas: contasIds.map((id) => ({
        id, nome: NOMES[id] || id, sub: id === 'act_1797648228154865' ? 'operação externa' : 'Monju', on: !!marc[id], excluir: (marc[id]?.excluir_paises || []).join(', '),
      })),
      faixas: {
        f1_ate: cart ? +cart.f1_ate : 14.5, f1_pct: pctOuPadrao(cart?.f1_pct, 15),
        f2_ate: cart ? +cart.f2_ate : 18.5, f2_pct: pctOuPadrao(cart?.f2_pct, 10), f3_pct: pctOuPadrao(cart?.f3_pct, 0),
      },
      meta: { meta_mes: cart?.meta_mes == null ? '' : +cart.meta_mes, meta_inicio: cart?.meta_inicio || '', rampa_dias: cart?.rampa_dias ?? '', cpa_meta: cart?.cpa_meta == null ? '' : +cart.cpa_meta },
      equilibrio: R.liquida, precoMedioBruto: R.preco,
      precos, salvo,
      __extra: () => ({
        donos: donos.map((d) => ({ ...d, cls: 'chip' + (d.id === dono ? ' on' : ''), pick: () => { location.hash = d.id === eu ? '#/Carteira' : `#/Carteira?de=${d.id}`; } })),
        avisoTxt: precos.some((p) => p[2].startsWith('sem preço')) ? 'Há países sem preço na tabela: usam US$ 24.' : '',
        salvar: async () => {
          const q = (n) => document.querySelector(`[name="${n}"]`)?.value;
          const reg = {
            dono, nome: cart?.nome || 'Minha carteira',
            f1_ate: dec(q('f1_ate')), f1_pct: dec(q('f1_pct')) / 100, f2_ate: dec(q('f2_ate')), f2_pct: dec(q('f2_pct')) / 100, f3_pct: (dec(q('f3_pct')) || 0) / 100,
            meta_mes: dec(q('meta_mes')), meta_inicio: q('meta_inicio') || null, rampa_dias: num(q('rampa_dias')), cpa_meta: dec(q('cpa_meta')),
            atualizado_em: new Date().toISOString(),
          };
          const erros = [];
          if (reg.f1_ate == null || reg.f2_ate == null || reg.f2_ate < reg.f1_ate) erros.push('a faixa 2 precisa ser maior ou igual à faixa 1');
          if ([reg.f1_pct, reg.f2_pct, reg.f3_pct].some((x) => !Number.isFinite(x) || x < 0 || x > 1)) erros.push('percentuais entre 0 e 100');
          if (reg.meta_mes != null && (!reg.meta_inicio || !reg.rampa_dias)) erros.push('meta precisa de início e dias de rampa');
          const marcadas = [...document.querySelectorAll('input[name="conta"]:checked')].map((i) => i.value);
          if (!marcadas.length) erros.push('marque ao menos uma conta com receita');
          if (erros.length) { alert('Não foi possível salvar: ' + erros.join('; ') + '.'); return; }
          const { data: salva, error } = await ctx.sb.from('carteiras').upsert(reg, { onConflict: 'dono' }).select('id').single();
          if (error) { alert('Não foi possível salvar: ' + error.message); return; }
          const linhas = marcadas.map((conta) => ({
            carteira: salva.id, conta,
            excluir_paises: (q(`excluir_${conta}`) || '').toUpperCase().split(/[^A-Z]+/).filter((x) => /^[A-Z]{2}$/.test(x)),
          }));
          const del = await ctx.sb.from('carteira_contas').delete().eq('carteira', salva.id);
          if (del.error) { alert('Não foi possível salvar as contas: ' + del.error.message); return; }
          const ins = await ctx.sb.from('carteira_contas').insert(linhas);
          if (ins.error) { alert('Não foi possível salvar as contas: ' + ins.error.message); return; }
          location.reload();
        },
      }),
    };
  },
};
