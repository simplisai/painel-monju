# Briefing de UI/UX — Painel Estratégico Monju

Versão 1.0 · 26/11/2026
Para: especialista em web design e UI/UX
Entrega esperada: **HTML das telas** (seção 11)

---

## 1. O que você vai desenhar, em uma frase

Um **painel operacional de gestão estratégica** para uma operação de tráfego pago internacional de um app de assinatura. O painel mostra o que o Gerenciador de Anúncios da Meta **não mostra**: lucro real, comissão, folga de escala, se uma aposta deu certo e quanto um vídeo vale somando todos os lugares em que rodou.

**Não é um relatório de métricas.** É uma ferramenta de decisão. Cada tela existe para responder uma pergunta e levar a uma ação.

## 2. Nível esperado

Esperamos um trabalho de nível sênior, de produto de referência, não um template de admin.

- **Visual moderno e futurista, com precisão.** Pense em instrumento de cockpit, terminal de trading ou centro de controle. Densidade alta de informação com hierarquia muito clara. Nada de enfeite sem função.
- **Experiência inteligente.** A interface antecipa a próxima pergunta: cada número é clicável e leva ao contexto dele. Relações entre dados (país ↔ vídeo ↔ variação ↔ aposta) precisam ser **visíveis**, não escondidas em tabelas.
- **Visual antes de tabela.** O usuário pensa visualmente. Tabela só como detalhe sob demanda.
- **Sem informação irrelevante.** Se uma métrica não muda decisão, ela não entra.
- **Honestidade visual.** Incerteza, dado insuficiente e dado ainda "maturando" precisam aparecer no visual (seção 7). Um painel que parece mais certo do que é leva a decisões ruins.

**O que não queremos:**
- Grade de cards de KPI iguais com sparkline genérica.
- Gráfico de pizza, velocímetro decorativo, mapa-múndi só para enfeitar.
- Telas que repetem o Gerenciador da Meta (lista de campanhas com CTR, CPC, CPM).
- Cor usada sem significado.
- Dashboard "bonito" que não deixa claro o que fazer.

## 3. Quem usa

Antônio, gestor de tráfego e produtor de criativos. Ganha comissão sobre o lucro da operação. Toma decisões várias vezes por dia: escalar, pausar, testar país, produzir variação de vídeo. Enxerga estratégia visualmente. Usa principalmente em desktop de tela grande; consulta rápida no celular (só o Cockpit precisa funcionar bem no celular).

## 4. O negócio (o que você precisa entender para desenhar bem)

- **Produto:** app de assinatura. Plano anual de **US$ 24**. A Apple fica com **15%**. Sobra **US$ 20,40** por venda.
- **Tráfego:** só fora do Brasil (LatAm, Turquia etc.), pela Meta (Facebook/Instagram). Objetivo: instalação do app → assinatura.
- **Criativos:** vídeos. Um vídeo vencedor gera **variações**: dublagem com sotaque regional (espanhol do México, Colômbia, Rep. Dominicana…), troca do avatar/personagem, tradução para outro idioma, cortes.
- **Problema central de medição:** a Meta registra menos vendas do que acontecem. Regra da casa: o **CPA real é 20% menor** que o CPA mostrado pela Meta. **Os dois CPAs aparecem sempre juntos.**
- **Comissão** depende do CPA real da operação inteira:

| CPA real | Comissão sobre o lucro |
|---|---|
| abaixo de US$ 14,50 | 15% |
| US$ 14,50 a 18,50 | 10% |
| acima de US$ 18,50 | 0% |
| acima de US$ 20,40 | operação em prejuízo |

- **Meta:** US$ 200 mil/mês de faturamento em 30 dias, com CPA real entre US$ 8 e 9.

Essas quatro zonas de CPA (15%, 10%, 0%, prejuízo) são **o principal código visual do painel**: devem ser reconhecíveis em qualquer tela.

## 5. Ontologia (os tipos de coisa que existem)

```
Conta de anúncio
 └─ Campanha ─ (país, estágio: TESTE | ESCALA)
     └─ Conjunto ─ (público, idade, orçamento diário)
         └─ Anúncio (Veiculação) ─ uma instância de um vídeo rodando
              ├─ usa → Ativo (vídeo, código CR)
              └─ testa → Tese (aposta, código T)

Ativo (CR0011) ──origem──► Ativo (CR0001)     família de variações
Resultado diário: por anúncio × dia, com cortes por país, idade, posicionamento
```

| Entidade | O que é | Identificador | Cardinalidade hoje |
|---|---|---|---|
| **Conta** | Conta de anúncio da Meta. Operação (conta para lucro) ou benchmark (só estudo) | `act_…` | 1 operação, 2 benchmark (benchmark fica para depois) |
| **Campanha** | Agrupa estratégia, país e estágio | nome `CAM0011_MX_TESTE` | dezenas |
| **Conjunto** | Público e orçamento | nome `T014_25-54` | dezenas |
| **Veiculação (anúncio)** | Um vídeo rodando num conjunto | ID Meta; nome `CR0011_T014` | 70 nos últimos 30 dias |
| **Ativo** | O vídeo. A mesma mídia pode estar em vários anúncios e contas | `CR####` | 20 |
| **Família** | Original + todas as variações dele | nome (`NADIE`, `COLLAB-PRI`) | 6 |
| **Tipo de variação** | ORIGINAL, DUB (dublagem), AVATAR, TRADUCAO, CORTE, REEXPORT, TARJA | enum | — |
| **Tese** | Uma aposta com critério de sucesso definido antes | `T###` | novas |
| **Resultado diário** | Métricas de um anúncio num dia, opcionalmente cortado por país/idade/posicionamento | dia + anúncio + corte | milhares |

**A ideia mais importante para o design:** o usuário decide sobre **Ativos (vídeos), Famílias, Países e Teses**, não sobre IDs de anúncio. A interface deve agregar pelos conceitos de decisão.

## 6. Contrato de dados (types)

Use estes tipos para os dados de exemplo nas telas. Os nomes dos campos vêm do banco (Supabase/Postgres).

```ts
type Conta = "act_1797648228154865"; // Monju - Externo (operação)

type TipoVariacao = "ORIGINAL" | "DUB" | "AVATAR" | "TRADUCAO" | "CORTE" | "REEXPORT" | "TARJA";

interface Ativo {
  cr: string;              // "CR0011"
  familia: string;         // "NADIE"
  origem_cr: string | null;// "CR0001" — de qual vídeo deriva
  tipo: TipoVariacao;
  idioma: string;          // "ES-MX", "PT-BR", "ES"
  arquivo: string;         // caminho do MP4 (dá para mostrar thumbnail)
  status: "ativo" | "arquivado";
  nota: string | null;     // o que mudou na variação
}

type StatusTese = "rascunho" | "em_andamento" | "confirmada" | "refutada" | "inconclusiva";

interface Tese {
  t: string;               // "T014"
  titulo: string;          // "Sotaque regional reduz CPA em hispânicos"
  mecanismo: string;       // por que deveria funcionar
  controle: string;        // contra o que se compara
  metrica: string;         // "cpa_real"
  sucesso: string;         // "CPA real ≥15% menor que o controle"
  refutacao: string;       // "CPA igual ou pior com ≥300 conversões/braço"
  orcamento: number;       // US$
  prazo: string;           // ISO date
  status: StatusTese;
}

interface Veiculacao {
  meta_ad_id: string;
  conta: Conta;
  meta_campaign_id: string;
  meta_adset_id: string;
  meta_post_id: string | null; // mesmo vídeo com posts diferentes = alerta de duplicação
  meta_video_id: string | null;
  cr: string | null;       // null = anúncio fora do padrão de nome ("sem ativo")
  t: string | null;
  geo: string | null;      // "MX"
  estagio: string | null;  // "TESTE" | "ESCALA"
  nome: string;
  campanha_nome: string;
  conjunto_nome: string;
  status: string;          // "ACTIVE", "PAUSED"…
  primeira_entrega: string | null;
}

interface ResultadoDiario {
  dia: string;             // "2026-11-26"
  meta_ad_id: string;
  pais: string;            // "*" = total; "MX", "CO"…
  idade: string;           // "*" ou "25-34"
  posicionamento: string;  // "*" ou "instagram:reels"
  spend: number;           // US$
  impressoes: number;
  alcance: number | null;
  cliques_link_unicos: number | null;
  instalacoes: number | null;
  compras: number | null;  // conversões reportadas pela Meta (gerenciador)
  video_3s: number | null;
  video_p25: number | null;
  video_p50: number | null;
  video_p75: number | null;
  video_p95: number | null;
  thruplays: number | null;
}

interface SnapshotConjunto {
  dia: string;
  meta_adset_id: string;
  orcamento_diario: number | null; // US$
  status: string;
  lance: string | null;
  otimizacao: string | null;
}
```

Regra de corte: uma linha tem **no máximo um** corte preenchido (país, idade **ou** posicionamento); o resto é `"*"`. O total é a linha com os três `"*"`. Não somar cortes diferentes entre si.

## 7. Fórmulas e métricas derivadas

Todas calculáveis a partir dos tipos acima. Os nomes são os que devem aparecer na interface.

### Economia

```
conversões reais      = compras × 1,25
CPA gerenciador       = spend ÷ compras
CPA real              = CPA gerenciador × 0,80
receita bruta         = conversões reais × 24
taxa Apple            = receita bruta × 0,15
receita líquida       = conversões reais × 20,40
lucro                 = receita líquida − spend
lucro por venda       = 20,40 − CPA real
faixa de comissão     = CPA real (da operação inteira no período) → 15% | 10% | 0%
comissão              = lucro × faixa
```

### Funil e criativo

```
CTR único             = cliques_link_unicos ÷ impressoes
custo por clique único= spend ÷ cliques_link_unicos
CPI                   = spend ÷ instalacoes
taxa clique→instalação= instalacoes ÷ cliques_link_unicos
taxa instalação→compra= conversões reais ÷ instalacoes
hook rate             = video_3s ÷ impressoes
retenção 25/50/75/95  = video_pXX ÷ video_3s   (curva de retenção)
CPM                   = spend ÷ impressoes × 1000
frequência            = impressoes ÷ alcance
```

**Nunca** usar CTR "todos" ou CPC "todos": sempre únicos e de link.

### Decomposição do CPA (análise exclusiva do painel)

```
CPA = CPM ÷ (1000 × CTR único × taxa clique→instalação × taxa instalação→compra)
```
Comparando hoje contra 7 dias, o painel diz **quanto da mudança no CPA veio de cada fator**: leilão (CPM), criativo (CTR), loja (instalação) ou app/paywall (compra). Precisa de uma visualização que mostre contribuição (positiva e negativa) de cada fator.

### Tempo e tendência

- Janelas padrão em toda tela: **24h · 48h · 72h · 7 dias · geral**.
- **Tendência:** janelas curtas mais de 10% melhores que 7 dias = alta; mais de 10% piores = queda; senão estável. Só mostrar tendência quando a mudança for maior que o ruído.
- **Maturação:** os últimos 1 a 3 dias ainda recebem conversões atrasadas. Esses dias precisam ser visualmente diferentes (ex.: hachurado, opacidade) e mostrar o valor projetado ao lado do parcial.

### Incerteza (obrigatória no visual)

Com poucas conversões, o CPA é quase sorte. Exemplo real de escala:
- 30 conversões → só dá para afirmar diferenças de ~2x.
- ~300 conversões por braço → dá para separar CPA 8 de CPA 10.

Todo CPA deve ter um **intervalo plausível** (ex.: `9,10 · provável 7,40–11,60`). Abaixo de um volume mínimo (ex.: < 3 conversões ou < US$ 30 de spend), mostrar **"dado insuficiente"** e não pintar a faixa como se fosse certa.

### Escala (análise exclusiva)

- **CPA marginal:** custo da próxima venda ao aumentar orçamento, estimado pela curva gasto × conversões ao longo dos dias (snapshots de orçamento). Diferente do CPA médio.
- **Orçamento de CPA:** quanto ainda dá para gastar em testes caros mantendo o CPA real da operação abaixo de 14,50.
- **Meia-vida de um vídeo:** dias até o CPA dele piorar de forma consistente.
- **Taxa de acerto:** % de vídeos testados que viram vencedores, por tipo de variação.

## 8. Componentes de assinatura (reaparecem em todo o painel)

Desenhe estes como um sistema, antes das telas:

| Componente | O que precisa comunicar |
|---|---|
| **CPA duplo** | Real em destaque, gerenciador secundário, ambos sempre juntos; cor da faixa; intervalo de incerteza |
| **Régua de faixas** | As 4 zonas (15% · 10% · 0% · prejuízo) com marcador de posição atual e distância até a próxima zona |
| **Régua de janelas** | 24h/48h/72h/7d/geral lado a lado, mostrando a tendência de relance |
| **Indicador de tendência** | Alta / estável / queda / sem dado suficiente |
| **Selo de estado** | Maturando · dado insuficiente · sem ativo (anúncio fora do padrão) · benchmark |
| **Chip de foco** | O que estou analisando agora (ex.: `México + CR0011`); acompanha a navegação; dá para empilhar e remover |
| **Ficha de ativo (mini)** | Thumbnail do vídeo + CR + família + tipo de variação + idioma + CPA duplo |
| **Ficha de tese (mini)** | Código, título, status, progresso até conclusão (conversões que faltam) |

## 9. As telas

Para cada tela: a pergunta que ela responde, os dados que ela consome e o que ela precisa ser capaz de fazer. A forma visual é decisão sua; as sugestões são só ponto de partida.

### 9.1 Cockpit econômico (prioridade 1, precisa funcionar no celular)

**Pergunta:** quanto estou ganhando agora, em que faixa estou e quanta folga tenho?

| Bloco | Dados | Cálculo |
|---|---|---|
| Lucro e comissão | hoje, mês, projeção do mês | economia (seção 7) |
| Posição na régua de faixas | CPA real da operação no período, CPA gerenciador, CPA projetado maduro | — |
| Orçamento de CPA | "pode gastar mais US$ X em testes e continuar em 15%" | seção 7 |
| Decomposição do CPA | contribuição de CPM, CTR, instalação, compra | hoje × 7 dias |
| Degrau de comissão | quanto se perde por venda ao cruzar 14,50 | ex.: 14,49 → US$ 0,89; 14,51 → US$ 0,59 |
| Progresso da meta | faturamento acumulado × US$ 200 mil × ritmo necessário | — |
| Alertas que pedem ação | máximo 3, ordenados por impacto em US$ | seção 9.8 |

### 9.2 Fronteira de escala

**Pergunta:** até onde dá para escalar e a meta é possível?

- Curva gasto diário × conversões por país/conjunto, com **CPA marginal** além do médio.
- Ponto de gasto que maximiza a comissão.
- Viabilidade da meta: com os vídeos de hoje, que CPA a meta exige? Quantos vencedores novos faltam?
- Ranking "onde colocar o próximo dólar" (por CPA marginal).
- Precisa comunicar que é **estimativa** e fica mais confiável com o tempo.

### 9.3 Teses de escala

**Pergunta:** o que estou apostando e está se confirmando?

- Lista/quadro de teses por status (rascunho → em andamento → confirmada / refutada / inconclusiva).
- Ficha de tese: hipótese, mecanismo, controle, critérios, orçamento, prazo.
- Comparação tese × controle com intervalo de incerteza **sobreposto** (é aqui que a incerteza mais importa).
- Progresso: "faltam N conversões / US$ X para concluir".
- Indicadores antecipados (hook rate, CTR único, CPI) enquanto não há conversões suficientes.
- Aviso quando a comparação está "contaminada" (braços em conjuntos ou datas diferentes).
- Placar: taxa de acerto por tipo de tese.
- Criar tese a partir de qualquer visão (botão "virar tese").

### 9.4 Explorador de hipóteses (o coração do sistema)

**Pergunta:** "deixa eu ver isso cruzado".

- Escolho um ou mais pontos de partida (país, vídeo, família, idade, idioma, tese).
- O sistema monta **sozinho** os painéis relacionados. Ex.: foco `México` → campanhas no México, idades, posicionamentos, vídeos e famílias que rodaram lá. Foco `México + CR0011` → só o CR0011 no México, suas variações, idades etc.
- **Matriz de cruzamento** de duas dimensões (ex.: vídeo × país) colorida pela faixa de CPA, distinguindo **nunca testado** (oportunidade) de **testado sem volume** (inconclusivo) e de **ruim**.
- A sensação deve ser de explorar um grafo de relações, não de aplicar filtros numa tabela.

### 9.5 Ativos criativos

**Pergunta:** quanto um vídeo vale, somando tudo onde ele roda, e as variações escalam?

- Galeria por **vídeo** (não por anúncio), com thumbnail e indicadores-chave.
- **Árvore da família:** original → variações por tipo (dublagem por país, avatar, tradução), cada nó com a diferença contra o original. Esta é uma peça visual central.
- Curvas de retenção sobrepostas (original × variações).
- Prêmio de localização: quanto o sotaque regional rende contra o espanhol neutro, por país.
- Meia-vida do vídeo.
- Alerta de duplicação: mesmo vídeo em anúncios com posts diferentes (perde curtidas e comentários acumulados).

### 9.6 Pipeline criativo

**Pergunta:** quantos vídeos preciso produzir para bater a meta?

- Taxa de acerto por origem (dublado, avatar trocado, adaptado, novo).
- Meia-vida média dos vencedores.
- Vencedores vivos × necessários para a meta.
- "Testar N vídeos por semana, priorizando tipo X".
- Fila sugerida: vencedores ainda não adaptados para países parecidos.

### 9.7 Mercados

**Pergunta:** onde está o próximo país e por que um país é caro?

- Decomposição por país: caro por leilão (CPM) ou por conversão?
- Países-irmãos: grupos onde os mesmos vídeos performam parecido.
- Quadrante gasto × CPA: escalar / manter / otimizar / testar mais.
- Espaço em branco: países-irmãos de vencedores onde nunca testamos.

### 9.8 Alertas

Feed curto, ordenado por impacto em US$, cada um com "abrir no contexto":
- CPA da operação ameaçando mudar de faixa.
- CPA marginal de um conjunto acima de US$ 20,40.
- Tese atingiu critério de sucesso ou refutação.
- Vídeo vencedor passou da meia-vida.
- Vencedor duplicado com novo post.
- Vencedores vivos abaixo do necessário.

### 9.9 Navegação

```
Cockpit ──► Fronteira de escala
   ├─► Alertas ───────────┐
   ├─► Mercados ────► EXPLORADOR ◄── Ativos criativos ◄── Pipeline
   └─► Teses ◄────────────┘
```
Qualquer país, vídeo, família ou tese clicado em qualquer tela leva ao Explorador com aquilo no **foco**. Janela de tempo e foco ficam globais.

## 10. Dados reais de hoje (para calibrar o exemplo)

Use valores nessa ordem de grandeza nos mocks; não invente escala irreal. Mostre também como a tela fica com pouco dado.

| Indicador (últimos 30 dias, Monju - Externo) | Valor |
|---|---|
| Período com dados | 11/11 a 26/11/2026 |
| Anúncios internacionais com entrega | 14 (CAM0009) |
| Investimento internacional | ~US$ 137 (Brasil excluído do painel) |
| Cliques no link | ~1.050 |
| Instalações | 42 |
| Compras reportadas | 0 |
| Vídeos (ativos) cadastrados | 20 em 6 famílias |
| Países internacionais com gasto | Rep. Dominicana (~US$ 31), México (30), Equador (20), Costa Rica (17), Peru (16), Panamá (14), Uruguai (10) |

Isso significa que, hoje, **quase tudo está em "dado insuficiente"**. O design precisa ser útil nesse estado (destacar indicadores antecipados: hook rate, CTR único, CPI) e também escalar para o estado futuro (US$ 2.000+/dia, centenas de vendas por dia).

Exemplo de família para a árvore:

```
CR0001 NADIE · ES · ORIGINAL
 ├─ DUB    CR0008 ES-CL · CR0009 ES-CO · CR0010 ES-DO · CR0011 ES-MX · CR0012 ES-PE
 ├─ AVATAR CR0017 ES-DO · CR0018 ES-DO · CR0019 ES-CO · CR0020 ES-CR
 └─ TARJA  CR0016 ES
```

## 11. O que entregar

1. **Sistema visual:** tipografia, cores (incluindo as 4 zonas de faixa e os estados), componentes de assinatura da seção 8, em claro e escuro (escuro é o principal).
2. **HTML das telas**, na ordem de prioridade: Cockpit → Explorador → Teses → Ativos criativos → Fronteira de escala → Mercados → Pipeline → Alertas.
   - Um arquivo por tela, ou um único arquivo com navegação.
   - HTML/CSS/JS estático, sem backend. Dados de exemplo num objeto JS separado, seguindo os types da seção 6, para que eu possa trocar pelos dados reais.
   - Componentes com classes/nomes semânticos (vou reaproveitar o código).
   - Cockpit também em largura de celular.
3. Para cada tela, **dois estados**: com pouco dado (o de hoje) e com dado abundante.
4. Estados vazios, carregando, erro e "maturando".
5. Uma nota curta por tela explicando as escolhas visuais e como cada pergunta da tela é respondida.

## 12. Regras fixas (não negociáveis)

- CPA real e CPA gerenciador sempre juntos.
- As 4 zonas de faixa com cores consistentes em todo o painel.
- Incerteza e maturação visíveis.
- Dinheiro em dólar (US$), com opção de mostrar a meta também em reais.
- Benchmark (outras contas), quando entrar, nunca se mistura com lucro, meta ou comissão.
- **Brasil fica fora** de lucro, meta e comissão (a operação é só internacional). Pode aparecer apenas como dado excluído, se útil.
- Painel **somente leitura**: nenhum botão altera campanhas na Meta. As únicas ações de escrita são criar/editar teses e cadastrar ativos.
- Interface em português.

## 13. Dúvidas

Se algo neste briefing permitir mais de uma interpretação, escolha a que melhor ajuda a **decidir onde colocar a próxima aposta** e registre a escolha na nota da tela.
