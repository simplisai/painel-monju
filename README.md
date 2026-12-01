# Painel estratégico Monju

Telas do [ui_canvas](ui_canvas/) ligadas ao Supabase `monju.app` (ssgsjswcjakqcdxfqpui). Requisitos em [REQUISITOS.md](REQUISITOS.md); estrutura das telas em [ESTRUTURA_TELAS.md](ESTRUTURA_TELAS.md).

## Rodar no Mac

```bash
cd DASHBOARD_LUCRATIVIDADE && python3 app/servidor.py
```

Abrir `http://127.0.0.1:5179/app/` e entrar com o usuário Monju do Supabase. `#/Main?fonte=mock&estado=escala|hoje` mostra os dados de exemplo do canvas, para comparar o desenho.

## Publicar online

O repositório contém só esta pasta (`DASHBOARD_LUCRATIVIDADE`). O Netlify lê direto do GitHub, roda `scripts/gerar-config.sh` (shell, sem Node) e publica a pasta inteira, porque o app carrega `../ui_canvas/*.dc.html`. A configuração está em [netlify.toml](netlify.toml): redirect de `/` para `/app/`, CSP e cabeçalhos de segurança, `no-cache` em `.js`, `.css` e `.html` e 404 forçado para `supabase/`, `agente/`, `scripts/` e os `.md`.

A chave publicável não vai para o repositório: `app/config.js` e `app/config.local.js` estão no [.gitignore](.gitignore). O `index.html` carrega `config.js` e, se ele não existir, cai para `config.local.js` (Mac).

### 1. GitHub

Dentro desta pasta, sem incluir o workspace pai:

```bash
git init -b main
git add .
git status   # conferir: sem config.js, config.local.js, .env nem supabase/.temp
git commit -m "Painel Monju: primeira versão publicável"
gh repo create painel-monju --private --source=. --remote=origin --push
```

### 2. Netlify

1. **Add new site → Import an existing project → GitHub** e escolher o repositório. Build command e publish directory vêm do `netlify.toml`; deixar os campos como estão.
2. Em **Site configuration → Environment variables**, criar:
   - `SUPABASE_URL` = `https://ssgsjswcjakqcdxfqpui.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY` = a chave publicável (`sb_publishable_...`), em Supabase → Project Settings → API Keys. Nunca a secreta: o script recusa `sb_secret_`.
3. **Deploy**. Anotar o domínio que o Netlify atribuir (`https://<site>.netlify.app`) ou o domínio próprio configurado.

Para testar o build no Mac: `SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... sh scripts/gerar-config.sh`. Apague o `app/config.js` depois, se quiser voltar a usar o `config.local.js`.

### 3. Supabase Auth

Em Authentication, com o domínio real do passo anterior no lugar de `<site>`:

| Onde | O que fazer |
|---|---|
| URL Configuration → Site URL | `https://<site>.netlify.app/app/` |
| URL Configuration → Redirect URLs | `https://<site>.netlify.app/**` (mais o domínio próprio, se houver) |
| Sign In / Providers → User Signups | Desligar **Allow new users to sign up**. Só entra quem for convidado. |
| Users → Invite user | Convidar cada pessoa por e-mail. |
| Attack Protection (ou Providers → Email → Password) | Ligar **Prevent use of leaked passwords**. Recurso do plano Pro. |

Atenção ao convite: o painel hoje só tem login com e-mail e senha, sem tela para definir a senha. Quem chega pelo link do convite fica sem senha. Até essa tela existir, crie o usuário em **Users → Add user → Create new user** com senha e **Auto Confirm User**, ou convide e defina a senha pelo painel do Supabase.

### Script inline e CSP

Com a CSP ativa, o console mostra avisos "Executing inline event handler violates..." a cada tela. Vêm do `DOMParser` em `app/runtime.js`, que lê os `onClick="{{…}}"` do canvas. O runtime liga esses cliques por `addEventListener`, então os botões funcionam e o bloqueio é o comportamento desejado.

A CSP libera o script inline de `app/index.html` pelo hash. Se ele mudar, recalcule e troque o `sha256-...` no `netlify.toml`:

```bash
python3 -c "import re,hashlib,base64;s=open('app/index.html').read();[print(base64.b64encode(hashlib.sha256(m.encode()).digest()).decode()) for m in re.findall(r'<script>(.*?)</script>',s,re.S)]"
```

## Como funciona

| Peça | Onde | O que faz |
|---|---|---|
| Telas | `ui_canvas/*.dc.html` | Fonte única do design. O app lê esses arquivos sem copiar nem alterar. |
| Runtime | `app/runtime.js` | Substitui o `support.js` da ferramenta de design: `{{}}`, `<sc-for>`, `<sc-if>`, `onClick`, `setState`. |
| Casca | `app/main.js` | Login, rotas `#/Tela?param=`, carregando, erro, tema salvo. |
| Adaptadores | `app/dados/<tela>.js` | Trocam o `dados()` do mock pelo mesmo formato montado com dados reais. Também trocam, em memória, os textos fixos do mock (`patches`). Se o design mudar um desses textos, o console avisa. |
| Responsividade | `app/responsivo.css` e `app/ajuste.js` | Faixa intermediária (821–1180px) com pares meio a meio, componentes que quebram linha em vez de cortar, rótulos posicionados mantidos dentro do cartão e bolhas de Mercados sem sobreposição. O canvas fica intacto. |
| Dados | `painel_base` (view) e `painel_agg` (RPC) | Só a conta da operação, sem Brasil. Benchmark fica no banco, fora do painel. |
| Regras | tabela `regras` | Preço, taxa da loja, subatribuição, faixas, meta, câmbio, mínimos. |

O estado "pouco dado" deixou de ser um botão: cada tela decide sozinha pela regra de suficiência (≥ 3 compras e ≥ US$ 30).

## Multi-conta, carteiras e vínculos (27/11/2026)

| Tela | O que faz |
|---|---|
| **Conexões** | Cada pessoa conecta o próprio token da Meta (Vault; nunca volta ao navegador), lista as contas que ele enxerga e marca quais são Monju (ou benchmark). Todo mundo vê todas as contas marcadas; qualquer um desmarca. |
| **Minha carteira** | Contas que geram receita para você (com exclusão de países, ex.: BR), faixas de comissão, meta mensal com rampa e CPA máximo. Só você e o admin veem. |
| **Vínculos** | Fila dos vídeos sem CR, do maior gasto para o menor. Decide se é o mesmo ativo, uma variação (cria CR derivado), um ativo novo ou se ignora. **sugerir com IA** usa a função `vinculo-ia` (Claude), que só sugere: uma pessoa confirma. |
| **Seletor de escopo** (barra de todas as telas de dados) | Minha carteira · Operação externa · Monju geral · Benchmark · uma conta. Comissão e meta só aparecem em "Minha carteira". |

**Receita:** média dos planos Anual 99 e 149 do país (`precos_pais`, 170 países) × câmbio do dia (`cambio`, função `cambio-diario` às 06:10 UTC) × 0,85. O equilíbrio da régua passa a ser a receita líquida média da carteira.

**Sync:** fila `sync_estado` (cron a cada 5 min, até 4 passadas por vez). Conta nova traz 90 dias em blocos de 14. Pedido grande demais é dividido até 1 dia; limite da Meta espera 30 min; outros erros esperam 10, 20, 40… até 360 min.

**Para a IA funcionar:** cadastre a chave da API Anthropic (você mesmo, fora do chat):

```bash
supabase secrets set ANTHROPIC_API_KEY=... --remote=ssgsjswcjakqcdxfqpui
```

**Novos membros:** convidar pelo Supabase Auth (Authentication → Users → Invite). O perfil é criado como `membro` no primeiro acesso; o admin é o Antônio (`perfis.papel`).

## App no celular (PWA)

- **Instalar:**
  - iPhone: abra o site no Safari → Compartilhar → "Adicionar à Tela de Início".
  - Android: menu do Chrome → "Instalar app".
  O app abre sempre na Caixa, no escopo Minha carteira (`start_url` do manifesto).
- **Atualizar:** o botão **atualizar** na barra limpa os dados em memória e os caches do service worker, busca a versão nova e recarrega na mesma tela.
- **Service worker** (`/sw.js`, na raiz, escopo `/`):
  - código e telas: rede primeiro (cada deploy aparece na hora); sem rede, a última cópia;
  - miniaturas e bibliotecas de CDN: cache primeiro;
  - dados e login do Supabase: nunca passam pelo cache.
- **Arquivos:** `app/manifest.webmanifest`, `app/icones/` (192, 512, maskable e Apple), metatags de iPhone e área segura em `app/index.html`. O `netlify.toml` serve o `sw.js` sem cache (`Service-Worker-Allowed: /`), o manifesto como `application/manifest+json` e libera `worker-src` e `manifest-src` na CSP.
- **Paginação:**
  - fila de Vínculos: 30 por vez, buscando no Supabase;
  - galeria de Ativos: 24 por vez;
  - criativos de um lote no Método: 12 e "mostrar todos";
  - o aviso de Ativos pede só a contagem.

## Navegação e miniaturas (29/11/2026)

**Menu principal (6):** Caixa · Método · Explorador · Mercados · Teses · Ativos criativos. **Minha conta** (na barra): Minha carteira e Conexões e sync.

| Antes | Agora | Por quê |
|---|---|---|
| Cockpit | Seções da Caixa: "Pedem ação agora" no topo e "Faixa, CPA e meta" (régua, orçamento de CPA, degrau, decomposição, meta do ciclo). O card "Lucro e comissão" saiu, porque o placar da Caixa já mostra | Duas telas mostravam lucro, comissão e meta |
| Fronteira de escala | Seção "Escala: onde pôr o próximo dólar" do Método | A meta e a escala eram calculadas em três lugares |
| Alertas | O resumo vai para a Caixa ("todos →" abre a lista); o estado do sync vai para Conexões e sync | Alerta que não está na tela inicial não é visto |
| Vínculos | Fora do menu; Ativos mostra no topo quantos vídeos com anúncio ativo estão sem mídia e abre a fila | É fila de manutenção do catálogo |
| Minha carteira, Conexões | "Minha conta" na barra, em abas | Ajustes feitos uma vez não disputam o menu |

As seções reaproveitam os cards e os cálculos das telas de origem (`app/secoes.js`): a página que recebe declara `secoes` no adaptador, e a tela de origem é desenhada com o próprio estado (a régua continua com seu seletor de janela). Os links antigos `#/Main` e `#/Fronteira` abrem a Caixa e o Método; `#/Alertas`, `#/Vinculos`, `#/Carteira` e `#/Conexoes` continuam abrindo.

**Miniaturas:** a URL de miniatura da Meta expira em poucos dias (403). O `meta-sync` copia cada miniatura (até 60 por conta a cada passada, uma chamada por vídeo, porque a API v26 não aceita mais `?ids=`) para o bucket público `miniaturas` e grava a URL permanente em `midias.miniatura_arquivo`. Se o vídeo não devolve imagem, usa a do criativo do anúncio (360×640). Cada tentativa fica em `midias.miniatura_tentada_em`, e o vídeo sem imagem só é tentado de novo depois de 7 dias, para não travar a fila. O relatório de cada passada (tabela `auditoria`) traz `miniaturas` com o que foi achado, baixado e salvo. Criativo que nunca rodou na Meta recebe um quadro do arquivo no TG Drive (`ativos.miniatura`, bucket `miniaturas/cr/`). A view `ativo_miniatura` dá uma miniatura por CR. Aparecem na galeria e na ficha de Ativos, na lista por conta da Caixa, nos lotes e no funil do Método e no catálogo de Vínculos. O canal do Telegram é privado: o painel não embute o vídeo, só oferece o link "abrir no Telegram".

## Acervo completo (01/12/2026)

Aba **Acervo completo** dentro de Ativos criativos (`#/Acervo`, ao lado de **Desempenho**). Mostra o inventário inteiro, sem seletor de escopo e só lendo dados: `ui_canvas/Acervo.dc.html` + `app/dados/acervo.js`.

| Bloco | Fonte |
|---|---|
| Placar: anúncios por papel de conta (operação, outras Monju, benchmark, nunca somados), mídias CR no ar e paradas, peças aprovadas e já usadas, conceitos e teses | `veiculacoes` × `contas`, `ativos`, `mapa_midias`, `componentes`, `ativo_componentes`, `conceitos`, `teses` |
| Peças por tipo × estado (clique filtra o explorador) | `componentes` |
| Pendências | `mapa_pendencias` |
| Cobertura por conceito (clique filtra o explorador) | `mapa_cobertura` |
| Mídias completas (CR): conceito, família, origem, peças, anúncios ativos, gasto e compras de 7 dias, link do Telegram | `ativos` + `mapa_midias` somado por CR |
| Explorador de peças: miniatura, filtros por mídia, tipo, estado, conceito, uso (usada em CR ou livre) e busca; peças com arquivo primeiro; 60 por vez | `componentes` + `ativo_componentes` |

**Ver, ouvir e miniaturas (só no Mac).** Clicar numa peça ou num CR abre o **visualizador**, com player de vídeo, player de áudio, imagem em tamanho real e botão para baixar. O arquivo vem do TG Drive pela sessão do `td` do Mac: o `app/servidor.py` baixa com `td get` quando alguém abre (cerca de 3 s para um vídeo de peça e 5 a 10 s para um CR ou um PNG de 6 MB) e serve com Range, para avançar no vídeo. **Só a miniatura fica guardada** (`~/Library/Caches/monju-painel/mini`, uns 25 KB cada). O arquivo completo é temporário: o que foi baixado só para gerar a miniatura sai na hora, o que foi aberto no player é apagado 10 min depois do último acesso, e tudo é apagado quando o servidor reinicia. Nada vai para o Supabase, e o canal continua privado.

| Endereço local | O que faz |
|---|---|
| `/midia/status` | O painel só mostra os players quando responde `ok` (no Netlify não existe, e o visualizador avisa que a prévia é só no Mac) |
| `/midia?a=td:/projetos/monju/...` | Arquivo original, do cache. Pedido de player passa na frente das miniaturas |
| `/midia/mini?a=...` | Miniatura JPG de 320 px gerada com ffmpeg em segundo plano. Enquanto não existe, devolve um marcador cinza e a página tenta de novo a cada 4 s, para a lista não ocupar as 6 conexões do navegador |

**Em outro Mac:** a prévia funciona em qualquer Mac que rode o painel pelo servidor local (`python3 app/servidor.py` e `http://127.0.0.1:5179/app/`), e não pelo endereço do Netlify. O Mac precisa de:
1. `td` instalado e logado numa conta que seja membro do canal `Monju Midias [TD]`, com `td init --bind-channel` feito (ver `CATALOGO_CRIATIVOS/TG_DRIVE.md`). Confira com `td doctor`.
2. `ffmpeg` no PATH (`brew install ffmpeg`), só para as miniaturas; sem ele, o player funciona e a lista fica sem miniatura.
3. `app/config.local.js` com a URL e a chave publicável do Supabase (não vai para o GitHub).

Só caminhos dentro de `/projetos/monju/` são aceitos. Na lista de CRs aparecem só as miniaturas já guardadas (gerar uma exigiria baixar o vídeo inteiro). O webdav do `td` foi testado e descartado: levou 19 s por vídeo, contra 3 s do `td get`. Para ver as mídias fora do Mac (celular, painel online, outra pessoa), o caminho previsto é um bot no canal + uma função do Supabase que repassa o arquivo.

As tabelas grandes são lidas em blocos de 1000 linhas (limite do Supabase). As linhas das tabelas são grades de `div`, porque o parser de HTML tira `<sc-for>` de dentro de `<table>`.

## Caixa, Método e ciclo da Apple (29/11/2026)

**Dia de Brasília (30/11/2026):** a Meta entrega o dia no fuso de cada conta, e a Monju 6 e a Lucas - Pessoal estão em Los Angeles (4 a 5 h atrás). Para essas contas, o `meta-sync` roda a passada `hora` (a cada 15 min, histórico desde 01/10/2026) e grava gasto e vendas por hora em `resultados_hora`. A view `resultados_brt` remonta o dia de Brasília em todas as contas, e a função `financeiro` lê dela. Base e hora sincronizam a cada 15 min. As telas que usam `carteira_agg` (régua, orçamento de CPA, Explorador) continuam no dia da conta.

**Vendas inteiras:** venda real = compras na Meta ÷ 0,80, arredondada em cada dia de cada conta; os períodos somam esses inteiros. A receita continua pela estimativa sem arredondar.

| Tela | O que faz |
|---|---|
| **Caixa** (abre primeiro) | Formato de DRE, no dia de Brasília. Resumo (sua comissão do ciclo, lucro de hoje, previsto de hoje, lucro do ciclo, pagamento da Apple); demonstrativo com as colunas hoje, previsto do dia, ontem, semana, ciclo atual e ciclo anterior, e as linhas vendas na Meta, vendas reais, receita bruta, taxa Apple, receita líquida, mídia, lucro operacional, margem, ROAS, CPA real · ger., lucro por venda, comissão da carteira e lucro da operação total; resultado por conta → campanha → conjunto → anúncio; fechamento diário (um dia por linha, por conta ou todas, com comissão e lucro acumulado). Vendas sempre inteiras. |
| **Método** (era Pipeline) | Gasto por estrutura (limite de lance, sem teto, vitalício) contra a divisão 50/20/30 do método; funil de criativos; lotes de limite de lance com o veredito de cada criativo, uso do orçamento ("o orçamento limita" ou "o lance limita") e se o CPA ficou abaixo do lance; vencedores vivos × necessários; acerto por origem; fila de vídeos prontos. |

**Ciclo da Apple:** a Apple fecha por mês fiscal de 4 ou 5 semanas, de domingo a sábado, e paga cerca de 33 dias depois, numa quinta-feira; a página oficial diz "até 45 dias". Comissão, faixa e meta passam a ser apuradas no ciclo (tabela `ciclos_apple`, ano fiscal 2027; `pagamento_estimado` é estimativa e pode ser corrigido). O alvo diário da meta é `meta mensal × 12 ÷ 364 × rampa`.

**Previsão de hoje:** gasto do conjunto = média dos últimos 3 dias completos com gasto, limitada ao orçamento (do conjunto ou da campanha). Conjunto sem histórico fica fora, sem número inventado. Vendas previstas = gasto previsto ÷ CPA real da conta de D-3 a D-9 (os 2 últimos dias ainda recebem vendas). O orçamento aparece ao lado só como teto: com limite de lance, o gasto real fica muito abaixo dele.

**Lucro:** vendas reais (compras ÷ 0,80, estimativa) × receita líquida do país, pelo mix de países de cada anúncio em cada dia, menos o gasto. Quando o recorte por país de hoje ainda não chegou (ele atualiza a cada 60 min), usa a receita média da conta nos últimos 30 dias e avisa.

| Objeto | Conteúdo |
|---|---|
| `financeiro(p_de, p_ate, p_nivel, p_escopo, p_carteira)` | Gasto, compras, vendas reais, receita e lucro. `p_nivel`: `anuncio`, `dia_conta` ou `anuncio_dia`. Na carteira, bate com `carteira_agg`. |
| `conjuntos_hoje` (view) | Último snapshot de cada conjunto: estrutura (`limite`, `sem_teto`, `vitalicio`), lance atual e desde quando, orçamento, gasto médio de 3 dias, gasto previsto e uso do orçamento. |
| `lote_criativos` (view) | Veredito de cada criativo nas campanhas de limite de lance (regras da `estrategista-monju`): `cortar` (gasto acima de (compras + 1) × lance, regra de 30/11/2026, avaliado antes dos outros), `sinal_vencedor`, `validado`, `acima_teto`, `fraco` (no lance teto sem gastar em 2 dias), `sem_veredito`, mais `em_escala`, `cansado` e `limite_corte` (o gasto em que o criativo sai). O lote vem de `LOTE01` ou `L01` no nome da campanha. |
| `ciclos_apple` | Ciclos fiscais da Apple com a data estimada de pagamento. |
| `regras.teto_cpa` / `teto_cpa_br` | Teto de CPA real do gestor: 16 dentro e fora do Brasil (desde 29/11/2026; antes 14,50 fora do Brasil). |

O sync passou a gravar o valor do lance, o orçamento vitalício, a data final, o lance e o orçamento da campanha (`snapshots_conjunto`), o fuso de cada conta (`contas.fuso`) e os anúncios ativos que ainda não entregaram. O histórico de lance começa em 29/11/2026: a Meta não guarda o anterior.

**Preview dos criativos:** miniatura da Meta e o link "abrir no Telegram" (`ativos.arquivo_link`), que abre o vídeo para quem é membro do canal. O canal é privado; o vídeo não é embutido na página.

## Metas

Gravadas na tabela `regras` em 26/11/2026:

| Meta | Valor |
|---|---|
| Faturamento mensal (ritmo cheio) | US$ 200.000 |
| Ticket médio | US$ 24 |
| CPA real máximo | US$ 16 |
| Vendas/dia no ritmo cheio | 6.666,67 ÷ 24 ≈ 278 |
| Tráfego/dia no ritmo cheio | 278 × 16 ≈ US$ 4.448 |

Crescimento progressivo: o faturamento diário sobe em linha reta de 26/11/2026 até o ritmo cheio em 60 dias (24/01/2027). A partir daí, cada mês fecha US$ 200 mil. Pela rampa, novembro pede ~US$ 1,7 mil, dezembro ~US$ 70 mil e janeiro ~US$ 170 mil. O Cockpit mostra a meta do mês e a de hoje (vendas e tráfego). Para mudar a rampa, altere `meta_inicio`, `rampa_dias`, `meta_mes` ou `cpa_meta` em `regras`.

Faixas de comissão desde 29/11/2026, pelo CPA real misturado do ciclo: **abaixo de 16 → 15%**, **16 a 18,50 → 10%**, **acima de 18,50 → 0%** (antes: 14,50 / 18,50). O CPA real máximo da meta é o limite da faixa de 15%: 16. Exatamente em 16 a faixa já é 10%. As faixas ficam em `carteiras` (tela Minha carteira) e em `regras`; as telas leem de lá e redesenham réguas, cores e o gráfico do degrau.

## Mapa de eventos da Meta

| Métrica | Origem na Meta |
|---|---|
| Compras (venda nova) | `conversions` → `subscribe_mobile_app`. Não aparece em `actions`. Os conjuntos otimizam `SUBSCRIBE` (app 1557572223045830). |
| Valor reportado | `conversion_values` → `subscribe_mobile_app` (coluna `valor_meta`; US$ 19,99 por assinatura em 25/11, contra US$ 24 da regra). |
| Instalações | `actions` → `omni_app_install` |
| Hook | `actions` → `video_view` ÷ impressões |

## Escrita

O painel só grava em `teses`, `ativos` e `regras`, com usuário logado. Cada gravação vai para `auditoria`. Na Meta, o sync faz só GET.

## Pendências

- Valor por assinatura: a Meta reporta US$ 19,99; a regra usa US$ 24. Confirmar o preço real por país.
- CPA maduro projetado (curva de atraso das conversões): por enquanto só o selo "maturando" em 24h e 48h.
- Meia-vida dos vencedores e reposição semanal: dependem de vencedores (≥ 100 compras).
- Fronteira: vira curva com 14 dias, 3 níveis de orçamento e 30 compras por conjunto.
- Os limites 14,50 / 18,50 / 20,40 escritos nos mocks das telas são trocados em memória pelas faixas da carteira (`app/runtime.js`, `faixasDinamicas`). As outras constantes dos mocks (0,80 / 24) seguem fixas.
- Contas de benchmark e radar multi-conta: fora desta versão. O banco tem dados antigos de Monju 4 e Lucas - Pessoal, que o painel ignora.
- Forma da rampa: hoje linear. Ajustar quando o plano de crescimento estiver definido.
- Publicação fora do Mac: arquivos prontos (ver Publicar online); faltam o repositório, o site no Netlify e a tela de definir senha para convites.
