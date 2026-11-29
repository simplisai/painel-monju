// Motor de alertas: só regras que exigem decisão e que o Gerenciador não dá.
// Cada alerta segue o formato do mock de Alertas.
import { soma, suficiente, cpaReal, desdeDaJanela, br } from './base.js';

export const REGRAS_NOMES = [
  'CPA da operação perto de mudar de faixa',
  'CPA marginal de conjunto acima de 20,40',
  'Tese atingiu sucesso ou refutação',
  'Vencedor passou da meia-vida',
  'Vencedor duplicado com post novo',
  'Vencedores vivos abaixo do necessário',
];
// Regras que dependem de histórico ainda inexistente
const PRECISA = { 1: 'aguarda 3 níveis de orçamento', 3: 'aguarda 1º vencedor', 5: 'aguarda 1º vencedor' };

export async function calcularAlertas(ctx) {
  const R = await ctx.regras();
  const desde = desdeDaJanela('geral', ctx.ref);
  const [tot, porCr, porAd, porT, teses] = await Promise.all([
    ctx.agg([], { desde }),
    ctx.agg(['cr'], { desde }),
    ctx.agg(['meta_ad_id', 'anuncio_nome', 'cr'], { desde }),
    ctx.agg(['t'], {}),
    ctx.tabela('teses', 't,titulo,status'),
  ]);
  const T = soma(tot);
  const ins = !suficiente(R, T.spend, T.compras);
  const dias = Math.max(1, Number(ctx.ref.slice(8, 10)));
  const alertas = [];
  const ativas = [0, 0, 0, 0, 0, 0];
  const estado = ['', '', '', '', '', ''];

  // 0. Faixa da operação
  const real = cpaReal(R, T.spend, T.compras);
  const naCarteira = (await ctx.escopo()) === 'carteira' && !!R.carteira;
  if (!naCarteira) estado[0] = 'só no escopo Minha carteira';
  if (!ins && naCarteira) {
    const folga = R.faixa15 - real;
    estado[0] = folga >= 0 ? `ok · folga ${folga.toFixed(2).replace('.', ',')}` : `acima de ${R.faixa15.toFixed(2).replace('.', ',')}`;
    if (folga < 1) {
      ativas[0] = 1;
      const lucroDia = ((T.compras / R.subatrib) * R.liquida - T.spend) / dias;
      alertas.push({ tipo: 'FAIXA', imp: lucroDia > 0 ? -lucroDia * Math.max(0, R.p1 - R.p2) : null, sub: lucroDia > 0 ? 'por dia · estimado' : 'sem lucro no período', quando: 'ciclo atual',
        t: folga >= 0 ? `CPA real ${real.toFixed(2).replace('.', ',')} a ${folga.toFixed(2).replace('.', ',')} da faixa de ${Math.round(R.p2 * 100)}%` : `CPA real ${real.toFixed(2).replace('.', ',')} já está fora da faixa de ${Math.round(R.p1 * 100)}%`,
        d: 'A comissão é calculada sobre o CPA misturado do período. Segurar testes caros até o CPA voltar para baixo de ' + R.faixa15.toFixed(2).replace('.', ',') + '.',
        ents: ['Monju - Externo'], href: 'Main.dc.html' });
    }
  }

  // 2. Teses que atingiram o volume por braço
  for (const tb of porT.filter((x) => x.t)) {
    if (+tb.compras >= R.alvo) {
      ativas[2] = 1;
      alertas.push({ tipo: 'TESE', imp: null, sub: `${tb.compras} compras`, quando: 'agora', t: `${tb.t} tem volume para concluir`,
        d: 'O braço da tese passou do alvo de compras. Registrar o veredito na ficha.', ents: [tb.t], href: `Teses.dc.html?t=${tb.t}` });
    }
  }

  // 4. Mesmo vídeo em posts diferentes (perde prova social)
  for (const c of porCr.filter((x) => x.cr && +x.posts > 1)) {
    ativas[4] = 1;
    alertas.push({ tipo: 'DUPLICAÇÃO', imp: null, sub: `${c.posts} posts · ${c.anuncios} anúncios`, quando: 'ciclo atual',
      t: `${c.cr} está em ${c.posts} posts diferentes`, d: 'Curtidas e comentários ficam divididos. Ao escalar, reutilizar o post que já acumula prova social.',
      ents: [c.cr], href: `Ativos.dc.html?cr=${c.cr}` });
  }

  // Prejuízo por vídeo com volume suficiente
  for (const c of porCr.filter((x) => x.cr && suficiente(R, +x.spend, +x.compras))) {
    const r = cpaReal(R, +c.spend, +c.compras);
    if (r > R.liquida) {
      const reais = +c.compras / R.subatrib;
      alertas.push({ tipo: 'PREJUÍZO', imp: (reais * R.liquida - +c.spend) / dias, sub: 'por dia', quando: 'ciclo atual',
        t: `${c.cr} com CPA real ${r.toFixed(2).replace('.', ',')} acima do equilíbrio`, d: 'Cada venda desse vídeo custa mais que a receita líquida de US$ 20,40.',
        ents: [c.cr], href: `Ativos.dc.html?cr=${c.cr}` });
    }
  }

  // Medição: anúncios sem CR no nome
  const semCr = porAd.filter((a) => !a.cr && +a.spend > 0);
  if (semCr.length) {
    alertas.push({ tipo: 'SEM ATIVO', imp: null, sub: `${semCr.length} de ${porAd.length} anúncios`, quando: 'ciclo atual',
      t: 'Anúncios fora do padrão de nome', d: `${semCr.map((a) => a.anuncio_nome).slice(0, 3).join(' · ')}${semCr.length > 3 ? '…' : ''}. Sem CR no nome eles não entram em nenhuma família.`,
      ents: ['CAM0009'], href: 'Ativos.dc.html' });
  }

  // Aprendizado: nenhum vídeo com CPA confiável
  const comCr = porCr.filter((c) => c.cr);
  if (comCr.length && !comCr.some((c) => suficiente(R, +c.spend, +c.compras))) {
    const top = comCr.slice().sort((a, b) => b.spend - a.spend);
    alertas.push({ tipo: 'APRENDIZADO', imp: null, sub: `US$ ${Math.round(T.spend)} em ${comCr.length} vídeos`, quando: `desde ${br(desde)}`,
      t: `Gasto pulverizado: nenhum vídeo tem ${R.minCompras} compras e US$ ${R.minSpend}`,
      d: `O maior é ${top[0].cr} com US$ ${Math.round(top[0].spend)} e ${top[0].compras} compra(s). Concentrar em 3–4 vídeos encurta o caminho até o primeiro CPA.`,
      ents: top.slice(0, 3).map((c) => c.cr), href: 'Explorador.dc.html' });
  }

  for (const i of Object.keys(PRECISA)) estado[i] = PRECISA[i];
  if (!estado[2]) estado[2] = ativas[2] ? 'disparou' : `${teses.filter((t) => t.status === 'em_andamento').length} em andamento`;
  if (!estado[4]) estado[4] = ativas[4] ? 'disparou' : 'ok';
  if (!estado[0]) estado[0] = ins ? 'aguarda compras' : estado[0];
  const regrasVals = REGRAS_NOMES.map((nome, i) => ({ nome, cls: ativas[i] ? 'selo' : 'selo insuf', txt: ativas[i] ? 'disparou' : estado[i] }));
  return { ins, alertas, ativas, regrasVals, T };
}

// Formato curto usado no Cockpit
export function paraCockpit(lista) {
  return lista.slice().sort((a, b) => Math.abs(b.imp || 0) - Math.abs(a.imp || 0)).slice(0, 3).map((a) => ({
    imp: a.imp == null ? a.sub.split(' · ')[0] : (a.imp < 0 ? '− US$ ' : '+ US$ ') + Math.round(Math.abs(a.imp)),
    impSub: a.imp == null ? (a.sub.split(' · ')[1] || '') : a.sub, t: a.t, d: a.d, href: a.href,
  }));
}
