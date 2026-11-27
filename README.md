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

## Metas

Gravadas na tabela `regras` em 26/11/2026:

| Meta | Valor |
|---|---|
| Faturamento mensal (ritmo cheio) | US$ 200.000 |
| Ticket médio | US$ 24 |
| CPA real máximo | US$ 14,50 |
| Vendas/dia no ritmo cheio | 6.666,67 ÷ 24 ≈ 278 |
| Tráfego/dia no ritmo cheio | 278 × 14,50 ≈ US$ 4.028 |

Crescimento progressivo: o faturamento diário sobe em linha reta de 26/11/2026 até o ritmo cheio em 60 dias (24/01/2027). A partir daí, cada mês fecha US$ 200 mil. Pela rampa, novembro pede ~US$ 1,7 mil, dezembro ~US$ 70 mil e janeiro ~US$ 170 mil. O Cockpit mostra a meta do mês e a de hoje (vendas e tráfego). Para mudar a rampa, altere `meta_inicio`, `rampa_dias`, `meta_mes` ou `cpa_meta` em `regras`.

CPA real máximo de US$ 14,50, definido pelo gestor em 26/11/2026 (antes era US$ 15). É o limite da faixa de 15%: a regra paga 15% só **abaixo** de 14,50; exatamente em 14,50 a faixa é 10%.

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
- As constantes dentro dos mocks (14,50 / 18,50 / 0,80 / 24) seguem fixas no código das telas. Mudar `regras` afeta os adaptadores, não esses números.
- Contas de benchmark e radar multi-conta: fora desta versão. O banco tem dados antigos de Monju 4 e Lucas - Pessoal, que o painel ignora.
- Forma da rampa: hoje linear. Ajustar quando o plano de crescimento estiver definido.
- Publicação fora do Mac: arquivos prontos (ver Publicar online); faltam o repositório, o site no Netlify e a tela de definir senha para convites.
