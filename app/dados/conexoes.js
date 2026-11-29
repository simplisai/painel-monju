// Conexões e contas: token por pessoa (Vault, via RPC), listagem das contas pela função
// meta-contas e marcação das contas Monju. O token nunca volta para o navegador.

const dataBr = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null);
const estado = { lista: [], listaDe: '', conexaoLista: null, msg: '' };

export default {
  // estado do sync (antes na tela Alertas): fica onde se conserta token e conta
  secoes: [{ id: 'sync', tela: 'Alertas', cards: [['Sincronização com a Meta', 'c12']] }],
  recarrega: ['papel'],
  async dados(ctx, state) {
    const { data: u } = await ctx.sb.auth.getUser();
    const eu = u?.user?.id;
    const [conexoes, contas, perfis, eh] = await Promise.all([
      ctx.tabela('conexoes_meta', 'id,dono,nome,status,erro,meta_usuario,checado_em', (q) => q.eq('dono', eu).order('criado_em')),
      ctx.tabela('contas', 'act_id,nome,bm,papel,ativa,marcada_por,marcada_em,conexao_id', (q) => q.order('marcada_em')),
      ctx.tabela('perfis', 'user_id,nome'),
      ctx.sb.rpc('eh_admin').then((r) => !!r.data),
    ]);
    const nomeDe = Object.fromEntries(perfis.map((p) => [p.user_id, p.nome || 'membro']));
    const porId = Object.fromEntries(contas.map((c) => [c.act_id, c]));
    const redesenha = () => ctx.redesenhar && ctx.redesenhar();

    const listar = async (x) => {
      estado.msg = 'Consultando a Meta…'; estado.lista = []; estado.conexaoLista = x.id; redesenha();
      const { data, error } = await ctx.sb.functions.invoke('meta-contas', { body: { conexao_id: x.id } });
      if (error || !data?.ok) { estado.msg = data?.erro || error?.message || 'Falhou.'; redesenha(); return; }
      estado.msg = '';
      estado.listaDe = `${x.nome} · usuário ${data.usuario} · ${data.contas.length} contas`;
      estado.lista = data.contas.map((c) => ({ ...c, marcada: !!porId[c.id]?.ativa, papel: porId[c.id]?.ativa ? porId[c.id].papel : null }));
      redesenha();
    };

    return {
      __estado: 'escala',
      conexoes: conexoes.map((x) => ({ id: x.id, nome: x.nome, status: x.status, usuario: x.meta_usuario, checado: dataBr(x.checado_em), erro: x.erro })),
      lista: estado.lista, listaDe: estado.listaDe,
      contas: contas.map((c) => ({ id: c.act_id, nome: c.nome, bm: c.bm, papel: c.papel, ativa: c.ativa, quem: `${nomeDe[c.marcada_por] || '—'} · ${dataBr(c.marcada_em)?.slice(0, 5) || ''}` })),
      msg: estado.msg,
      __extra: (v) => ({
        msg: estado.msg,
        lista: estado.lista.map((c) => ({
          ...c, sub: [c.bm, c.moeda, c.ativa_na_meta === false ? 'inativa na Meta' : null].filter(Boolean).join(' · '),
          selo: c.papel ? 'já no painel · ' + ({ operacao: 'operação', monju: 'Monju', benchmark: 'benchmark' }[c.papel]) : 'fora do painel',
          seloCls: c.papel ? '' : 'insuf',
        })),
        listaSub: estado.listaDe || 'escolha uma conexão', semLista: !estado.lista.length, temLista: estado.lista.length > 0,
        conexoes: v.conexoes.map((x) => ({
          ...x,
          listar: () => listar(x),
          remover: async () => {
            if (!confirm(`Remover a conexão "${x.nome}"? As contas que ela lê param de sincronizar até outra pessoa conectá-las.`)) return;
            const { error } = await ctx.sb.rpc('conexao_remover', { p_id: x.id });
            if (error) alert(error.message); else location.reload();
          },
        })),
        conectar: async () => {
          const nome = document.querySelector('[name="cx_nome"]')?.value || '';
          const campo = document.querySelector('[name="cx_token"]');
          const token = (campo?.value || '').trim();
          if (token.length < 20) { estado.msg = 'Cole o token completo.'; redesenha(); return; }
          const { data: id, error } = await ctx.sb.rpc('conexao_salvar', { p_nome: nome, p_token: token });
          if (campo) campo.value = '';
          if (error) { estado.msg = error.message; redesenha(); return; }
          await listar({ id, nome: nome || 'Minha conexão' });
          location.reload();
        },
        marcar: async () => {
          const ids = [...document.querySelectorAll('input[name="marcar"]:checked')].map((i) => i.value);
          const sel = estado.lista.filter((c) => ids.includes(c.id) && !(porId[c.id]?.ativa));
          if (!sel.length) { estado.msg = 'Marque ao menos uma conta que ainda não está no painel.'; redesenha(); return; }
          const papel = state.papel || 'monju';
          const { error } = await ctx.sb.rpc('contas_marcar', { p_conexao: estado.conexaoLista, p_contas: sel.map((c) => ({ id: c.id, nome: c.nome, moeda: c.moeda, fuso: c.fuso, bm: c.bm })), p_papel: papel });
          if (error) { estado.msg = error.message; redesenha(); return; }
          estado.lista = []; estado.msg = `${sel.length} conta(s) marcada(s). A primeira sincronização traz os últimos 90 dias.`;
          location.reload();
        },
        contas: v.contas.map((c) => ({
          ...c,
          podeDesmarcar: c.podeDesmarcar || (eh && c.papel === 'operação'),
          desmarcar: async () => {
            if (!confirm(`Tirar "${c.nome}" do painel? Os dados ficam guardados e a conta pode ser marcada de novo.`)) return;
            const { error } = await ctx.sb.rpc('conta_desmarcar', { p_act: c.id });
            if (error) alert(error.message); else location.reload();
          },
        })),
      }),
    };
  },
};
