// Tela de Alertas: feed real + estado da sincronização (carregando/erro de verdade).
import { REGRAS_NOMES, calcularAlertas } from './alertas.js';

export default {
  patches: [
    // o card mostra o estado real da leitura da Meta; o exemplo de "carregando" do design sai
    ['<div class="card-h"><h2>Estados do sistema</h2><p>como o painel fala quando não tem resposta</p></div>\n<div class="col" style="gap: 8px"><span class="lbl">carregando</span><div class="skel" style="height: 14px; width: 70%"></div><div class="skel" style="height: 14px; width: 45%"></div></div>',
     '<div class="card-h"><h2>Sincronização com a Meta</h2><p>estado da última leitura das contas</p></div>'],
    // as regras olham o ciclo da Apple inteiro: o seletor de janela do canvas não mudava nada
    ["<span class=\"lbl\">Janela</span>\n<div class=\"seg\" role=\"group\" aria-label=\"Janela de tempo\">\n<sc-for list=\"{{janBtns}}\" as=\"b\" hint-placeholder-count=\"5\">\n<button type=\"button\" class=\"{{b.cls}}\" onClick=\"{{b.pick}}\">{{b.k}}</button>\n</sc-for>\n</div>", '<span class="lbl">Janela</span><span class="chip"><i>fixa</i>ciclo Apple</span>'],

    ['<a class="ent" href="Explorador.dc.html">{{e}}</a>', '<a class="ent" href="Explorador.dc.html?foco={{e}}">{{e}}</a>'],
    ['<div class="erro"><b>Sincronização com a Meta falhou às 13:20</b><span class="dim">Os números são das 12:50. Nada foi alterado na conta.</span><button type="button" class="btn min">tentar de novo</button></div>',
     '<sc-if value="{{x_syncErro}}"><div class="erro"><b>{{x_syncErroT}}</b><span class="dim">{{x_syncErroD}}</span><button type="button" class="btn min" onClick="{{x_retry}}">tentar de novo</button></div></sc-if><sc-if value="{{x_syncOk}}"><div class="aviso">{{x_syncOkT}}</div></sc-if>'],
  ],
  extrasMock: { x_syncErro: true, x_syncErroT: 'Sincronização com a Meta falhou às 13:20', x_syncErroD: 'Os números são das 12:50. Nada foi alterado na conta.', x_retry: () => {} },
  async dados(ctx) {
    const [al, sync] = await Promise.all([calcularAlertas(ctx), ctx.sync()]);
    const alertas = al.alertas.slice();
    if (sync.erro) {
      alertas.unshift({ tipo: 'SINCRONIZAÇÃO', imp: null, sub: `falhou às ${sync.hhmm}`, quando: sync.txt, t: 'A última leitura da Meta falhou',
        d: `Os números são da sincronização anterior. Erro: ${sync.erro.slice(0, 160)}`, ents: ['Monju - Externo'], href: 'Alertas.dc.html' });
    }
    return {
      __estado: al.ins ? 'hoje' : 'escala',
      regras: REGRAS_NOMES, ativas: al.ativas, alertas,
      __extra: () => ({
        regras: al.regrasVals,
        x_syncErro: !!sync.erro, x_syncErroT: `Sincronização com a Meta falhou às ${sync.hhmm}`,
        x_syncErroD: 'Os números são da leitura anterior. Nada foi alterado na conta.', x_retry: () => location.reload(),
        x_syncOk: !sync.erro, x_syncOkT: `Meta: ${sync.txt} · leitura a cada 30 min, somente GET`,
      }),
    };
  },
};
