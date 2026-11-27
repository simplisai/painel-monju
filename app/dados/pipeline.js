// Pipeline criativo: taxa de acerto por origem, vencedores vivos e fila de adaptações.
// Vencedor = vídeo com ≥ 100 compras e CPA real abaixo da faixa de 15%.
import { cpaReal } from './base.js';
import { nomePais } from './explorador.js';

const SOTAQUE_PAIS = { 'ES-MX': 'MX', 'ES-CO': 'CO', 'ES-DO': 'DO', 'ES-PE': 'PE', 'ES-CL': 'CL', 'ES-EC': 'EC', 'ES-CR': 'CR', 'ES-GT': 'GT' };
const MIN_VENC = 100;

export default {
  patches: [
    ['8 dos 20 vídeos já rodaram fora do Brasil. Os 12 restantes estão prontos para teste, sem custo de produção.', '{{x_enquanto}}'],
    ['<a class="ent" href="Ativos.dc.html">{{q.cr}}</a>', '<a class="ent" href="Ativos.dc.html?cr={{q.cr}}">{{q.cr}}</a>'],
    ['<a class="btn min" href="Teses.dc.html">virar tese</a>', '<a class="btn min" href="Teses.dc.html?nova={{q.cr}}">virar tese</a>'],
  ],
  extrasMock: { x_enquanto: '8 dos 20 vídeos já rodaram fora do Brasil. Os 12 restantes estão prontos para teste, sem custo de produção.' },

  async dados(ctx) {
    const R = await ctx.regras();
    const [ativos, porCr, porCrPais, porCrDia] = await Promise.all([
      ctx.tabela('ativos', 'cr,familia,origem_cr,tipo,idioma,status'),
      ctx.agg(['cr'], {}),
      ctx.agg(['cr', 'pais'], { nivel: 'pais' }),
      ctx.agg(['cr', 'dia'], {}),
    ]);
    const A = Object.fromEntries(ativos.map((a) => [a.cr, a]));
    const rodou = porCr.filter((r) => r.cr && +r.spend > 0);
    const venc = rodou.filter((r) => +r.compras >= MIN_VENC && cpaReal(R, +r.spend, +r.compras) < R.faixa15).map((r) => r.cr);
    const origem = (a) => {
      if (!a) return null;
      if (a.tipo === 'DUB' && A[a.origem_cr]?.idioma === 'PT-BR') return 'DUB de PT-BR';
      return a.tipo === 'DUB' ? 'DUB' : a.tipo === 'AVATAR' ? 'AVATAR' : a.tipo === 'ORIGINAL' && a.idioma.startsWith('ES') ? 'ORIGINAL' : 'OUTROS';
    };
    const GR = [['Dublagem regional', 'DUB'], ['Avatar trocado', 'AVATAR'], ['Original em espanhol', 'ORIGINAL'], ['Adaptado do Brasil', 'DUB de PT-BR'], ['Corte, tarja e outros', 'OUTROS']];
    const acerto = GR.map(([nome, k]) => {
      const t = rodou.filter((r) => origem(A[r.cr]) === k);
      return [nome, k, t.filter((r) => venc.includes(r.cr)).length, t.length, null];
    }).filter((g) => g[3] > 0);

    // Capacidade: maior gasto diário que cada vencedor já sustentou
    let necessarios = null;
    if (venc.length) {
      const cap = venc.map((c) => Math.max(...porCrDia.filter((d) => d.cr === c).map((d) => +d.spend)));
      const spendMeta = (R.meta / R.preco / R.diasMes) * R.cpaMeta; // vendas reais/dia × CPA médio esperado
      necessarios = Math.ceil(spendMeta / (cap.reduce((a, b) => a + b, 0) / cap.length));
    }
    // Fila: vídeos prontos que ainda não rodaram no país do próprio sotaque
    const fila = [];
    for (const a of ativos.filter((x) => x.status !== 'arquivado')) {
      const pais = SOTAQUE_PAIS[a.idioma];
      if (!pais) continue;
      const noPais = porCrPais.find((q) => q.cr === a.cr && q.pais === pais);
      if (noPais && +noPais.spend >= R.minSpend) continue;
      const algum = rodou.find((r) => r.cr === a.cr);
      fila.push([a.cr, a.tipo, `rodar em ${nomePais(pais)}`, noPais ? `Só US$ ${Math.round(noPais.spend)} no país do sotaque até agora.` : algum ? `Já rodou fora do país do sotaque (US$ ${Math.round(algum.spend)}), nunca no próprio.` : `Pronto e nunca veiculado.`, venc.includes(a.origem_cr) ? 0 : 1]);
    }
    fila.sort((p, q) => p[4] - q[4]);
    const prontos = ativos.filter((a) => !rodou.some((r) => r.cr === a.cr) && a.idioma !== 'PT-BR').length;
    const ins = !venc.length;
    return {
      __estado: ins ? 'hoje' : 'escala',
      vivos: venc.length, velhos: 0, necessarios, meiaVida: null, acerto, fila: fila.slice(0, 6).map((q) => q.slice(0, 4)),
      __extra: (v) => ({
        x_enquanto: `${rodou.length} dos ${ativos.length} vídeos já rodaram fora do Brasil. ${prontos} estão prontos para teste, sem custo de produção.`,
        ...(ins ? {} : {
          d: { ...v.d, semana: '—', meiaVida: '—' },
          v: { ...v.v, txt: `${venc.length} vencedor(es) com ≥ ${MIN_VENC} compras e CPA real abaixo de ${String(R.faixa15).replace('.', ',')}. A meia-vida ainda não tem histórico para estimar a reposição semanal.` },
        }),
      }),
    };
  },
};
