// Vínculos: fila de vídeos sem CR (midias_fila), catálogo de referência e decisão
// manual ou por sugestão da IA (função vinculo-ia). Confirmar usa a RPC vinculo_confirmar.
import { br } from './base.js';

const PADRAO_IMG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="#2a2f37"/></svg>');
const estado = { msg: '', ia: null };

export default {
  recarrega: ['pag'],
  async dados(ctx, state = {}) {
    const POR_PAGINA = 30, ate = POR_PAGINA * (state.pag || 1) - 1;
    const [fila, ativos, vinc, contas] = await Promise.all([
      // mídia antiga só importa se tem anúncio ativo (regra do gestor, 28/11): ativos primeiro, depois gasto
      ctx.tabela('midias_fila', '*', (q) => q.order('anuncios_ativos', { ascending: false, nullsFirst: false }).order('spend', { ascending: false }).range(0, ate)),
      ctx.tabela('ativos', 'cr,familia,tipo,idioma,origem_cr,arquivo_link', (q) => q.eq('status', 'ativo').order('cr')),
      ctx.tabela('ativo_videos', 'cr,meta_video_id'),
      ctx.tabela('contas', 'act_id,nome', (q) => q.eq('ativa', true).order('nome')),
    ]);
    // uma miniatura por CR, preferindo a cópia permanente do Storage
    const thumb = Object.fromEntries((await ctx.tabela('ativo_miniatura', 'cr,miniatura')).map((m) => [m.cr, m.miniatura]));
    const total = (await ctx.sb.from('midias_fila').select('meta_video_id', { count: 'exact', head: true })).count ?? fila.length;
    const redesenha = () => ctx.redesenhar && ctx.redesenhar();

    const lista = fila.map((x) => ({
      id: x.meta_video_id, contaId: x.conta, conta: x.conta_nome, titulo: x.titulo || x.texto?.slice(0, 60) || `vídeo ${x.meta_video_id}`,
      texto: x.texto, spend: +x.spend, compras: +x.compras, anuncios: x.anuncios, miniatura: x.miniatura || PADRAO_IMG,
      periodo: x.primeira_vez ? `${br(x.primeira_vez)} a ${br(x.ultima_vez)}` : '',
      sug: x.sugestao_relacao ? { cr: x.sugestao_cr, relacao: x.sugestao_relacao, tipo: x.sugestao_tipo, confianca: +x.sugestao_confianca, motivo: x.sugestao_motivo } : null,
    }));

    const confirmar = async (video, rel, campos) => {
      estado.msg = 'Salvando…'; redesenha();
      const { error } = rel === 'ignorar'
        ? await ctx.sb.rpc('midia_ignorar', { p_video: video })
        : await ctx.sb.rpc('vinculo_confirmar', {
          p_video: video, p_relacao: rel, p_cr: campos.cr || null, p_tipo: campos.tipo || null,
          p_idioma: campos.idioma || null, p_familia: campos.familia || null, p_nota: null, p_origem: campos.origem || 'manual',
        });
      if (error) { estado.msg = error.message; redesenha(); return; }
      estado.msg = ''; location.reload();
    };

    return {
      __estado: 'escala',
      contas: [{ id: 'todas', nome: 'todas' }, ...contas.filter((c) => lista.some((x) => x.contaId === c.act_id)).map((c) => ({ id: c.act_id, nome: c.nome }))],
      fila: lista, ativos,
      catalogo: ativos.filter((a) => thumb[a.cr] || a.arquivo_link).map((a) => ({ cr: a.cr, desc: `${a.familia} · ${a.idioma} · ${a.tipo}`, miniatura: thumb[a.cr] || PADRAO_IMG, tg: a.arquivo_link || '', temTg: !!a.arquivo_link })),
      total, vinculados: vinc.length,
      __extra: (v) => {
        const sel = v.temSel ? v.s : null;
        const atual = sel ? lista.find((x) => x.id === sel.id) : null;
        const relAtual = (v.relacoes.find((r) => r.cls === 'on') || {}).nome;
        const relKey = { 'é este ativo': 'mesmo', 'é variação de': 'variacao', 'ativo novo': 'novo', ignorar: 'ignorar' }[relAtual] || 'mesmo';
        const q = (n) => document.querySelector(`[name="${n}"]`)?.value || '';
        return {
          msg: estado.msg,
          iaTxt: estado.ia === sel?.id ? 'consultando a IA…' : 'sugerir com IA',
          sugerirIA: async () => {
            if (!sel) return;
            estado.ia = sel.id; estado.msg = ''; redesenha();
            const { data, error } = await ctx.sb.functions.invoke('vinculo-ia', { body: { meta_video_id: sel.id } });
            estado.ia = null;
            if (error || !data?.ok) { estado.msg = data?.erro || error?.message || 'A IA não respondeu.'; redesenha(); return; }
            location.reload();
          },
          aceitarSug: () => atual?.sug && confirmar(atual.id, atual.sug.relacao === 'nenhum' ? 'novo' : atual.sug.relacao,
            { cr: atual.sug.cr, tipo: atual.sug.tipo, origem: 'ia', familia: atual.sug.relacao === 'nenhum' ? q('v_familia') : null }),
          confirmar: () => {
            if (!sel) return;
            if (relKey === 'ignorar' && !confirm('Tirar este vídeo da fila? Ele deixa de aparecer aqui, mas os dados continuam no painel.')) return;
            confirmar(sel.id, relKey, { cr: q('v_cr'), tipo: q('v_tipo'), idioma: q('v_idioma'), familia: q('v_familia') });
          },
        };
      },
    };
  },
};
