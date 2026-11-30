# Dashboard de Lucratividade e Estratégia — Documento de Requisitos

Versão 0.3 · 26/11/2026 · Fonte: briefing gravado do Antônio sobre a parceria Monju.

Este documento registra o que foi entendido antes de desenhar qualquer tela. Tudo marcado com **⚠ CONFIRMAR** é uma dúvida ou contradição do briefing que precisa de resposta antes da implementação.

---

## 1. Contexto do negócio

| Item | Entendimento |
|---|---|
| Produto | App Monju (assinatura). Objetivo do tráfego: **instalação do app + assinatura**. |
| Papel do Antônio | Gestão de tráfego e produção de criativos para **fora do Brasil**. Não roda tráfego para o Brasil. |
| Liberdade operacional | Qualquer país, qualquer criativo, qualquer estratégia de campanha. |
| Produção de criativos | Criar novos, adaptar vencedores do Brasil ou de outros países (tradução, dublagem com sotaque regional, troca de avatar). Ligado ao [Catálogo de criativos](../CATALOGO_CRIATIVOS/README.md). |
| Remuneração | Percentual sobre o lucro das vendas atribuídas às campanhas dele (ver seção 2). |

### Contas de anúncio

| Conta | ID | Papel no dashboard |
|---|---|---|
| Monju - Externo | act_1797648228154865 | **Conta da operação.** Tudo que roda nela conta para o resultado e a comissão. |
| Monju 4 | act_5771998239692036 | Benchmark (somente leitura): ver o que funciona no Brasil e em outros países. |
| Lucas - Pessoal | act_1453023023520818 | Benchmark (somente leitura). |

⚠ CONFIRMAR: no briefing a conta da operação foi chamada de "Monju 4 Externo". Pelo AGENTS.md, a conta com escrita é a **Monju - Externo** (act_1797648228154865) e a Monju 4 é benchmark. Assumi a Monju - Externo como conta da operação.

---

## 2. Regras financeiras

### 2.1 Base de cálculo (lucro líquido da operação)

```
Receita bruta (vendas atribuídas às campanhas da Monju - Externo)
− Taxa da loja: 15% Apple sobre o valor bruto
= Receita líquida
− Investimento em tráfego (spend Meta)
= LUCRO LÍQUIDO  → base da comissão
```

**Economia por venda (confirmado):**

| Item | Valor |
|---|---|
| Produto | Plano anual, US$ 24,00 (recorrência anual) |
| Taxa Apple (15% do bruto) | − US$ 3,60 |
| Receita líquida por venda | **US$ 20,40** |
| CPA real de equilíbrio (lucro zero) | **US$ 20,40** |

Lucro por venda = 20,40 − CPA real.

**Renovações ficam fora** do faturamento, da meta e da comissão. O foco é a venda nova (primeira cobrança do plano anual). A renovação pode virar métrica futura, separada.

### 2.2 Faixas de comissão (atualizado em 29/11/2026; antes o limite da primeira faixa era 14,50)

As faixas são medidas pelo **CPA real** (já descontados os 20% de subatribuição).

| CPA real | CPA gerenciador equivalente | Comissão sobre o lucro líquido | Lucro por venda |
|---|---|---|---|
| abaixo de US$ 16 | abaixo de US$ 20 | **15%** | acima de US$ 4,40 |
| US$ 16 a 18,50 | US$ 20 a 23,13 | **10%** | US$ 1,90 a 4,40 |
| acima de US$ 18,50 | acima de US$ 23,13 | **0%** | abaixo de US$ 1,90 |

Comissão por venda: com CPA real de US$ 8,50 → 15% × 11,90 = US$ 1,79; com US$ 16 → 10% × 4,40 = US$ 0,44.

Observação: entre CPA real de US$ 18,50 e 20,40 a operação ainda dá lucro, mas a comissão é zero.

⚠ CONFIRMAR: período em que o CPA é apurado para definir a faixa (dia, semana, mês fechado) e o que acontece com prejuízo.

### 2.3 Subatribuição: CPA gerenciador × CPA real (regra obrigatória)

- **CPA real = CPA gerenciador × 0,80** (o real é 20% menor).
- Implicação: conversões reais ≈ conversões do gerenciador × 1,25.
- **Toda vez que o CPA aparecer, mostrar os dois lado a lado. Nunca só um.**
- Metas e faixas de comissão são sempre em **CPA real**.
- O fator 20% deve ser **configurável** (para recalibrar quando houver dado melhor).
- Receita estimada = conversões reais × US$ 24 (consequência direta da regra).

### 2.4 Metas

| Meta | Valor |
|---|---|
| Faturamento mensal (bruto) | R$ 1 milhão ≈ **US$ 200 mil/mês** (câmbio implícito ~5,0) |
| Prazo | Atingir essa escala em **30 dias** |
| CPA alvo (real) | **US$ 8 a 9** (gerenciador US$ 10,00 a 11,25) |

**Números da meta (30 dias, CPA real de US$ 8,50):**

| Indicador | Por dia | Por mês |
|---|---|---|
| Faturamento bruto | US$ 6.667 | US$ 200.000 |
| Vendas reais necessárias | ~278 | ~8.333 |
| Vendas no gerenciador (÷ 1,25) | ~222 | ~6.667 |
| Investimento em tráfego | ~US$ 2.361 | ~US$ 70.833 |
| Taxa Apple | US$ 1.000 | US$ 30.000 |
| Lucro líquido | ~US$ 3.306 | ~US$ 99.167 |
| Comissão (15%) | ~US$ 496 | ~US$ 14.875 |

O dashboard deve recalcular isso em tempo real: feito no mês × falta × ritmo atual × projeção de fechamento, além de lucro e comissão projetados.

## 3. Fontes de dados

| Fonte | Status | Uso |
|---|---|---|
| Meta Marketing API (token do app Meta já existente) | Fase 1 | Spend, alcance, frequência, cliques, CTR, vídeo, conversões, breakdowns. Somente leitura. |
| Contas de benchmark | Fase 1 | Mesmos dados, em área separada, nunca somados ao resultado. |
| Catálogo de criativos (CR, ID Meta de origem, variações) | Fase 1 | Ligar anúncios → mídia → família de variações. |
| Receita real (App Store Connect / Google Play / RevenueCat ou similar) | ⚠ Fase 2 | Lucro de verdade. |

**Ponto crítico:** o briefing diz "por enquanto só consome do gerenciador", mas lucratividade depende de **receita líquida**, que a Meta não entrega com precisão (só o valor de compra reportado pelo pixel/SDK, já subatribuído). Proposta:
- Fase 1: receita estimada = conversões reais (gerenciador × 1,25) × US$ 24, com selo "estimado".
- Fase 2: integrar a fonte real de receita.

⚠ CONFIRMAR: qual ferramenta registra as assinaturas hoje (RevenueCat, Adapty, App Store direto…)?

**Tempo real:** a API de Insights da Meta atualiza com atraso (minutos a horas, e conversões continuam chegando por dias). "Real time" na prática = atualização a cada 15–30 min, com aviso de quais dias ainda estão "em maturação".

⚠ CONFIRMAR: fuso horário e moeda da conta Monju - Externo (para fechar o "dia").

---

## 4. Modelo de entidades (o "nosso mundo")

```
Conta
 └─ Campanha (estratégia)
     └─ Conjunto (país/região, público, idade, posicionamento, orçamento)
         └─ Anúncio (ID do anúncio, ID do post)
             └─ Criativo (a "obra pronta": mídia + texto + CTA)
                 └─ Mídia (o vídeo/imagem; pode estar em vários criativos)
                      └─ Família de variações (original → variantes)
```

Regras importantes:
- **Criativo ≠ Mídia.** A mesma mídia pode estar em vários criativos/anúncios. Análises precisam existir nos dois níveis.
- **Família de variações:** cada original tem variantes rastreáveis, com o tipo de variação:
  - troca de avatar/personagem (ex.: 3 versões da mulher do início do vídeo Hulk);
  - dublagem regional (espanhol DO, MX, CO, EC, PE, CL…);
  - tradução para outro idioma (ex.: espanhol → turco).
  A ligação vem do código CR e do ID Meta de origem no catálogo.
- **Alerta de duplicação:** detectar quando um anúncio vencedor foi duplicado criando um **novo ID de anúncio/post** em vez de reutilizar o post existente (perde prova social). Mostrar "mesma mídia, anúncios diferentes" e qual ID está escalando.

---

## 5. Métricas (somente as relevantes)

| Grupo | Métricas | Observação |
|---|---|---|
| Financeiro | Spend, receita bruta, taxas, receita líquida, lucro, margem, comissão (faixa atual), ROAS | Real e estimado identificados |
| Aquisição | **CPA gerenciador + CPA real**, CPI (custo por instalação), conversão instalação → assinatura | Sempre os dois CPAs |
| Alcance | Alcance, frequência, impressões | |
| Clique | **CTR de link único**, **custo por clique único no link** | Não usar CTR/CPC "todos" |
| Vídeo | Hook rate (3s ÷ impressões), retenção 25/50/75/95%, ThruPlay, tempo médio | Saber se o vídeo segura ou não |

### Janelas de tempo padrão (em toda análise)

**24h · 48h · 72h · 7 dias · média geral (vida toda da entidade)**

A comparação entre janelas gera a **tendência** (alta / estável / queda), exibida como seta/cor em toda entidade: campanha, conjunto, anúncio, mídia, país, região.

### Dimensões de corte (cruzáveis entre si)

País · região/estado · idade · gênero · posicionamento · público · campanha/estratégia · criativo · mídia · família de variação · tipo de variação · idioma/sotaque.

---

## 6. Perguntas que o dashboard precisa responder

Estratégicas (financeiras):
1. Quanto lucramos hoje, no mês e contra a meta?
2. Estamos no ritmo para US$ 200 mil/mês? Quanto falta por dia?
3. Qual CPA real e qual investimento diário precisamos para bater a meta?
4. Em que faixa de comissão estou agora e quão perto estou de mudar de faixa?
5. O que está dando lucro e o que está dando prejuízo agora?
6. Onde estão as oportunidades de escala e o que está nos afastando da meta?

Validação de hipóteses:
7. Esse país é bom? Como ele foi em cada campanha, grupo de criativos, idade, público, região?
8. Qual o melhor anúncio nesse país (CTR único, custo por clique único, CPA)?
9. Essa mídia: onde performou melhor (países, campanhas, idades, posicionamentos)?
10. As variações desse vencedor (avatar, sotaque, idioma) escalam ou pioram o original?
11. Essa campanha/país/anúncio está em tendência de alta ou de queda?
12. O que funciona nas contas de benchmark que ainda não testamos?

---

## 7. Princípios de UX (perfil do Antônio)

- **Visual antes de tabela.** Ele enxerga estratégia visualmente; tabela só como detalhe sob demanda.
- **Nada irrelevante na tela.** Só as métricas da seção 5.
- **Não é um dashboard estático.** É um **construtor de visualização / explorador de hipóteses**: escolho um ponto de partida (país, mídia, criativo, campanha) e o sistema já mostra tudo que se relaciona com ele no nosso modelo.
- **Navegação por hierarquia** (conta → campanha → conjunto → anúncio → criativo → mídia → variação), com drill-down e drill-up.
- **Inteligente para o nosso negócio:** sabe o que é família de variação, sotaque regional, CPA real, faixa de comissão.
- **CPA sempre duplo** (gerenciador | real).
- **Tendência sempre visível** (janelas 24/48/72/7d/geral).

---

## 8. Telas

A estrutura vigente (v0.2, revisada com foco no que o Gerenciador não mostra) está em [ESTRUTURA_TELAS.md](ESTRUTURA_TELAS.md).

---

## 9. Restrições técnicas e de segurança

- Dashboard **somente leitura** na Meta (nenhuma escrita, mesmo na Monju - Externo).
- Consultas restritas aos três IDs de conta acima; ignorar todas as demais contas e BMs.
- Token da Meta em armazenamento local de credenciais, nunca em código, documento ou histórico.
- Contas de benchmark nunca entram no cálculo de lucro, meta ou comissão.
- Parâmetros configuráveis: fator de subatribuição (20%), faixas de comissão, meta mensal, câmbio, ticket médio por país/plano, taxas por loja.

---

## 10. Pendências para fechar antes de construir

1. ~~Tabela de comissão~~ ✅ confirmada (CPA real).
2. Período de apuração da faixa de comissão e tratamento de prejuízo.
3. ~~Preço~~ ✅ Plano anual US$ 24, recorrente anual. Falta: existe trial antes da cobrança?
4. ~~Taxas~~ ✅ Apple 15% sobre o bruto. Falta: vende também na Google Play ou web? Impostos entram?
5. ~~Renovações~~ ✅ não entram por enquanto; só venda nova.
6. Ferramenta de receita/assinatura para integrar na fase 2.
7. ~~Correção de 20%~~ ✅ aplicada ao CPA; receita deriva das conversões reais.
8. Fuso e moeda da conta Monju - Externo; câmbio fixo ou do dia para a meta em reais.
9. Confirmar que "Monju 4 Externo" = Monju - Externo (act_1797648228154865).
10. Evento de conversão usado na Meta (instalação, início de trial, assinatura?).
