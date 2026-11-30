# Estrutura de telas — v0.2 (revisão estratégica)

Versão 0.2 · 26/11/2026 · Base: [REQUISITOS.md](REQUISITOS.md)

**Critério desta versão:** cada tela só existe se mostrar algo que o Gerenciador de Anúncios **não consegue** mostrar. Ranking de anúncio, árvore de campanha, CTR por país e frequência ficam no Gerenciador.

---

## Resumo: as cinco ideias que mudam a decisão

1. **A comissão depende do CPA misturado (blended), não do CPA de cada campanha.** Isso cria um "orçamento de CPA": dá para gastar em testes caros desde que o total continue abaixo de US$ 14,50. O Gerenciador não mostra essa folga.
2. **Escalar depende do CPA marginal, não do médio.** O CPA médio de US$ 9 pode esconder que os últimos US$ 500/dia estão custando US$ 22 por venda (prejuízo). A pergunta "dá para chegar a US$ 200 mil com CPA de 8–9?" só se responde com a curva de saturação.
3. **Teste de CPA com pouco volume é quase sempre ruído.** Com 30 conversões por anúncio, só dá para afirmar diferenças de ~2x no CPA. Para separar CPA 8 de CPA 10 (25%) são necessárias ~300 conversões por braço. O sistema deve dizer quando um "vencedor" ainda é sorte.
4. **A unidade de decisão é o ativo (mídia e família), não o ID do anúncio.** O Gerenciador fragmenta o mesmo vídeo em dezenas de IDs, contas e campanhas. Juntar tudo pelo ativo responde se a variação, o sotaque ou o país fizeram diferença.
5. **A meta é um problema de pipeline criativo.** Vencedores decaem. Com a taxa de acerto e a meia-vida dos vencedores, dá para calcular quantos criativos novos testar por semana para sustentar US$ 200 mil/mês.

---

## O que saiu da v0.1 e por quê

| Removido | Motivo |
|---|---|
| Tela **Campanhas** (árvore, treemap) | O Gerenciador já faz. A hierarquia vira só contexto de navegação. |
| **Mapa** de países com bolhas | Decorativo; não muda decisão. Substituído por decomposição de CPA e países-irmãos. |
| Rankings de anúncio por CTR/CPC/CPA | Breakdown do Gerenciador resolve. |
| Top 5 lucro/prejuízo | Lucro por venda = 20,40 − CPA real; é só o CPA reescrito. Substituído pelo CPA marginal. |
| Galeria com scorecard por anúncio | Existe no Gerenciador. Mantido só no nível de **mídia agregada entre anúncios e contas**. |
| Fadiga por frequência + CTR | Visível no Gerenciador por anúncio. Substituída por **meia-vida da mídia** (todos os anúncios somados). |
| Simulador linear de meta | Enganoso: supõe CPA constante ao escalar. Substituído pela fronteira de escala. |
| Alertas genéricos | Só ficam alertas derivados das análises novas. |

---

## Lógica comum

```
conversões reais   = conversões gerenciador × 1,25
CPA real           = CPA gerenciador × 0,80
receita líquida    = conversões reais × US$ 20,40   (US$ 24 − 15% Apple)
lucro              = receita líquida − spend
faixa              = CPA real blended < 16 → 15% | 16–18,50 → 10% | > 18,50 → 0%   (desde 29/11/2026)
comissão           = lucro × faixa
```

- **CPA duplo** (real | gerenciador) sempre, com a cor da faixa.
- **Janelas** 24h · 48h · 72h · 7d · geral, com seta de tendência.
- **Intervalo de confiança** no lugar do selo "dado insuficiente": todo CPA vem com a faixa plausível (ex.: `CPA real 9,10 · provável 7,40–11,60`). A seta de tendência só aparece se a mudança for maior que o ruído.
- **CPA maduro projetado:** os dias recentes recebem conversões atrasadas. O sistema aprende a curva de atraso por país e mostra o CPA que o dia deve fechar, não só o parcial.
- **Foco** persistente entre telas (ex.: `México + CR012`).
- **Escopo:** operação (Monju - Externo) ou radar multi-conta. Só a operação entra em lucro e comissão.

---

## 1. Cockpit econômico — "quanto estou ganhando e quanta folga tenho"

| Bloco | O que mostra | Por que o Gerenciador não mostra |
|---|---|---|
| Lucro e comissão | Hoje, mês, projeção de fechamento | Não conhece taxa, preço, subatribuição nem comissão |
| **Termômetro blended** | CPA real blended do período de apuração com as zonas 15% / 10% / 0% / prejuízo (> 20,40) e o CPA maduro projetado | Não calcula blended com correção nem maturação |
| **Orçamento de CPA** | "Você pode gastar até US$ X em testes com CPA ruim e continuar na faixa 15%" | Conceito inexistente no Gerenciador |
| **Decomposição do CPA** | Por que o CPA de hoje mudou contra 7d: quanto veio do **CPM** (leilão), do **CTR único** (criativo), de **clique → instalação** (loja) e de **instalação → assinatura** (paywall/onboarding) | O Gerenciador mostra as métricas soltas, não a contribuição de cada uma |
| Degrau de comissão | Quanto a comissão cai se o blended passar de 16 (ex.: em 15,99 você ganha ~US$ 0,66 por venda; em 16,01, ~US$ 0,44) | — |

**Lógica da decomposição:** CPA = CPM ÷ (1000 × CTR único × taxa clique→instalação × taxa instalação→assinatura). Compara o log de cada termo contra 7d e atribui a variação do CPA a cada um.

---

## 2. Fronteira de escala — "até onde dá para escalar e se a meta é possível"

| Bloco | O que mostra |
|---|---|
| **Curva de saturação** | Por país e por conjunto: spend diário × conversões, com a curva ajustada. Mostra o **CPA marginal** (custo da próxima venda) além do médio |
| **Ponto ótimo de comissão** | Spend diário que maximiza a comissão: acima dele, o lucro extra não compensa a queda de faixa |
| **Viabilidade da meta** | Com as curvas atuais somadas, quanto spend é necessário para US$ 200 mil e qual CPA blended resulta. Ex.: "com os ativos de hoje, a meta exige CPA real ~13; para CPA 8–9 faltam ~N vencedores novos" |
| **Onde investir o próximo dólar** | Ranking de países/conjuntos pelo CPA marginal (não pelo médio) |
| Ritmo da meta | Realizado × necessário × projeção (pela curva, não linear) |

**Lógica:** guardar um snapshot diário de orçamento e resultado por conjunto (a API não dá histórico de orçamento). Ajustar curva de retorno decrescente (conversões = a × spend^b) com os dias de spend diferentes. Com poucos níveis de orçamento, a curva sai com intervalo largo e o sistema sinaliza "escalar em degraus para aprender a curva".

**Rótulo:** estimativa. A curva fica mais confiável à medida que o orçamento varia.

---

## 3. Teses de escala — "o que estou apostando e se está se confirmando"

O Gerenciador registra campanhas; não registra **apostas**. Esta tela transforma hipótese em experimento com resultado objetivo.

### Ficha da tese

| Campo | Exemplo |
|---|---|
| Tese | "Dublagem com sotaque regional reduz o CPA em países hispânicos" |
| Mecanismo | Identificação local aumenta retenção nos 3 primeiros segundos |
| Entidades | Anúncios/conjuntos com o código da tese no nome (ex.: `T014`) |
| Controle | Versão em espanhol neutro no mesmo conjunto e período |
| Métrica principal e proteção | CPA real; proteção: hook rate não pode cair |
| **Critério de sucesso registrado antes** | CPA real ≥ 15% menor que o controle |
| **Critério de refutação** | CPA igual ou pior com ≥ N conversões por braço |
| Orçamento e prazo | US$ 1.500, 10 dias |

### O que o sistema calcula sozinho

- **Status:** em andamento, confirmada, refutada ou inconclusiva.
- **Faltam N conversões / US$ X** para concluir com segurança.
- **Indicadores antecipados:** antes de haver conversões suficientes, mostra hook rate, CTR único e custo por instalação (mais volume, sinal mais rápido) e diz se apontam na mesma direção.
- **Comparação justa:** só compara braços que rodaram no mesmo conjunto e período. Quando não, avisa "comparação contaminada por público/tempo".
- **Placar de teses:** taxa de acerto por tipo de tese (localização, avatar, país novo, público), mostrando que tipos de aposta costumam dar certo.

---

## 4. Explorador de hipóteses — "deixa eu ver isso cruzado"

Mantido, mas apoiado no **grafo de ativos**, não em IDs de anúncio.

- Ponto de partida (país, mídia, família, idade, idioma/sotaque, tese) → painéis relacionados montados automaticamente, agregando **todas as contas e todos os anúncios** do mesmo ativo.
- **Matriz de cruzamento** (ex.: mídia × país) colorida pela faixa de CPA real, com intervalo de confiança. Células vazias = **nunca testado**; células claras = **testado sem volume** (diferente de "ruim").
- Botão **"virar tese"**: a visão vira uma ficha na tela 3.

Removidos os rankings simples por anúncio.

---

## 5. Ativos criativos — "o que um vídeo vale, onde quer que ele rode"

| Bloco | O que mostra | Lógica |
|---|---|---|
| **Ficha do ativo** | Tudo que uma mídia fez em todas as contas, campanhas e anúncios: spend total, CPA real, hook, retenção, em quantos IDs está | Ligação por ID do vídeo na Meta + código CR do catálogo |
| **Árvore da família com efeito justo** | Original → variações (avatar, sotaque, idioma). Cada ramo mostra o Δ contra o original **só em pares comparáveis** (mesmo conjunto e período) | Evita creditar à variação o que foi do público ou da data |
| **Prêmio de localização** | Por país: quanto o sotaque regional rende contra o espanhol neutro | Decide se vale produzir sotaque por país (custo de produção × ganho) |
| **Meia-vida** | Quantos dias a mídia mantém o CPA antes de decair, somando todos os anúncios | Curva de CPA por idade da mídia |
| **Duplicação** | Mesma mídia com IDs de post diferentes: qual acumula prova social e qual deveria ser reutilizado | Mesmo vídeo, post IDs diferentes |

---

## 6. Pipeline criativo — "quantos criativos preciso produzir para bater a meta"

| Bloco | O que mostra |
|---|---|
| **Taxa de acerto** | % de mídias testadas que viram vencedoras, por origem: adaptada do Brasil, dublada, avatar trocado, nova |
| **Meia-vida média dos vencedores** | Por origem e por país |
| **Vencedores vivos × necessários** | Quantos vencedores ativos existem e quantos a meta exige (pela fronteira de escala) |
| **Demanda de produção** | "Para sustentar US$ 200 mil, testar ~N criativos/semana, priorizando a origem com maior acerto" |
| Fila sugerida | Vencedores ainda não localizados para países-irmãos (ver tela 7) |

**Lógica:** vencedores necessários = spend da meta ÷ spend que um vencedor aguenta antes de saturar. Testes por semana = reposição (vencedores ÷ meia-vida) ÷ taxa de acerto.

---

## 7. Mercados — "onde o próximo país está e por que um país é caro"

| Bloco | O que mostra |
|---|---|
| **Decomposição por país** | O país é caro por leilão (CPM) ou por conversão (CTR, instalação, assinatura)? Leilão caro pede outro país; conversão ruim pede outro criativo ou idioma |
| **Países-irmãos** | Grupos de países em que as mesmas mídias performam parecido. Vencedor no México → prever Colômbia, Peru… |
| **Matriz de transferência** | Para cada mídia que rodou em vários países: o desempenho no país A prevê o desempenho no B? |
| **Quadrante por CPA marginal** | Escalar / manter / otimizar / testar, usando o CPA marginal da tela 2 |
| **Espaço em branco** | Países-irmãos de vencedores onde nunca testamos |
| Fator de subatribuição por país | Fase 2: comparar vendas da App Store por território com conversões da Meta por país, para trocar os 20% fixos por um fator real de cada país |

---

## 8. Radar multi-conta — "a visão holística de todas as contas"

Desenhado para 3 contas hoje e 10+ amanhã.

| Bloco | O que mostra |
|---|---|
| **Portfólio** | Todas as contas lado a lado com spend, CPA real e tendência, separando operação e estudo |
| **Velocidade** | Mídias cujo spend está **subindo rápido** em outras contas: sinal de vencedor antes de testarmos |
| **Ativos compartilhados** | O mesmo vídeo rodando em várias contas: comparação direta de desempenho |
| **Sobreposição de leilão** | Contas próprias anunciando no mesmo país com o mesmo público ao mesmo tempo, e o CPM nesses dias (**hipótese**: podem estar disputando o mesmo leilão) |
| **Importar como tese** | Um vencedor de outra conta vira ficha de tese de adaptação (idioma, sotaque, país) |

---

## 9. Alertas (enxutos)

Só alertas que exigem decisão e que o Gerenciador não dá:

- Blended ameaçando mudar de faixa no período de apuração.
- CPA marginal de um conjunto passou de US$ 20,40 (o último dólar dá prejuízo).
- Tese atingiu critério de sucesso ou refutação.
- Mídia vencedora passou da meia-vida esperada.
- Vencedor duplicado com novo ID de post.
- Vencedores vivos abaixo do necessário para a meta.
- Mídia acelerando em outra conta.

---

## Pré-requisitos de dados (sem eles as telas novas não funcionam)

| Pré-requisito | Para quê | Tipo |
|---|---|---|
| **Padrão de nomes** em campanhas, conjuntos e anúncios com código CR, tese (`T###`), país e tipo de variação | Grafo de ativos, teses, comparação justa | Medição — fazer antes de tudo |
| **Snapshot diário** de orçamento, status e resultado por conjunto | Curva de saturação e CPA marginal | Medição |
| Log de atividade da conta (edições, mudanças de orçamento) | Saber quando uma mudança reiniciou o aprendizado | Medição |
| Mapa ID do vídeo Meta → CR do catálogo | Ficha do ativo e família | Medição |
| Eventos do funil na Meta (instalação, assinatura) | Decomposição do CPA | Confirmar o que está configurado |
| App Store Connect (vendas por território) | Fator de subatribuição por país | Fase 2 |

---

## Contradições e limites

- **Os 20% fixos podem distorcer a comparação entre países.** A subatribuição costuma variar por país e sistema. Até a fase 2, comparações finas de CPA entre países carregam esse erro.
- **Comissão e meta podem puxar para lados opostos.** A comissão máxima pode estar num spend menor que o necessário para os US$ 200 mil. A tela 2 deixa esse conflito explícito em vez de escondê-lo.
- **CPA marginal com dado diário é ruidoso.** Fica útil depois de algumas semanas com orçamento variando.

---

## Ordem sugerida de construção

1. Padrão de nomes + snapshot diário (sem isso, nada novo funciona)
2. Cockpit econômico (blended, orçamento de CPA, decomposição)
3. Teses de escala
4. Ativos criativos + Explorador
5. Fronteira de escala (depois de ~2–3 semanas de snapshots)
6. Mercados, Pipeline, Radar multi-conta

## Para validar

1. As 8 telas novas fazem sentido? Alguma é prioridade maior?
2. Aceita adotar o padrão de nomes com CR e código de tese (muda como as campanhas são montadas)?
3. Qual é o período de apuração da faixa de comissão (define o termômetro e o orçamento de CPA)?
4. Quais eventos estão configurados na Meta (instalação, início de trial, assinatura)?
