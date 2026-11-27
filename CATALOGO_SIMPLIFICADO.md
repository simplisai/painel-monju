# Catálogo simplificado — proposta

Versão 0.1 · 26/11/2026 · Substitui, para a operação internacional, o [catalog_guide.md](../catalog_guide.md) (v2.0, 828 linhas).

## O problema do guia atual

| Hoje | Por que pesa |
|---|---|
| 15 tipos de entidade (CAM, ADSET, AD, DEP, HK, DV, CTA, PRO, FMT, CL, OB, SUBOB, ST, GEO, P) | Cada anúncio exige cadastrar e manter códigos de componentes antes de subir |
| Nome do anúncio com 7 tokens (`AD0001_CLSTART_HK0001_DV0001_CTA0001_INF0001_FMTSELFIE`) | Feito para a produção modular do quiz BR (hook, desenvolvimento e CTA gravados separados). A operação externa trabalha com vídeo inteiro + variação |
| Deployment cadastrado à mão | A Meta já informa isso; cadastrar de novo duplica trabalho |
| Linhagem de campanha (V, PARENT, ROOT), OB/SUBOB, CONFIG_HISTORY manual | Pouco uso real, muita manutenção |
| Dois códigos para o mesmo vídeo: `AD` (central) e `CR` (local) | Ambiguidade |
| Tudo em `catalog_entries` com JSON livre | Difícil de consultar e de validar |

## O que o dashboard precisa do catálogo

Só três respostas: **qual vídeo é este anúncio**, **de qual vídeo ele deriva e como**, e **qual tese ele testa**. Todo o resto a Meta já entrega.

## Modelo novo: 4 coisas

```
TESE (T###) ─────┐
                 ▼
ATIVO (CR####) ──► VEICULAÇÃO (automática, 1 por anúncio Meta) ──► RESULTADO DIÁRIO
   │  origem
   └─► ATIVO de origem
```

### 1. Ativo — o vídeo (cadastro manual, curto)

| Campo | Exemplo |
|---|---|
| `cr` | CR0011 |
| `familia` | NADIE |
| `origem_cr` | CR0001 |
| `tipo` | ORIGINAL · DUB · AVATAR · TRADUCAO · CORTE · REEXPORT |
| `idioma` | ES-MX |
| `meta_video_ids` | IDs de vídeo da Meta ligados a esse arquivo |
| `arquivo` | caminho do MP4 |
| `status` | ativo · arquivado |
| `nota` | texto livre (o que mudou na variação) |

É o que o [catálogo local](../CATALOGO_CRIATIVOS/README.md) já tem. O CR vira o único código de vídeo; os `AD####` antigos viram apelidos.

### 2. Tese — a aposta (cadastro manual)

`t`, título, mecanismo, controle, métrica, critério de sucesso, critério de refutação, orçamento, prazo, status. Detalhe em [ESTRUTURA_TELAS.md](ESTRUTURA_TELAS.md#3-teses-de-escala--o-que-estou-apostando-e-se-está-se-confirmando).

### 3. Veiculação — automática

O sincronizador lê os anúncios das contas permitidas e extrai do **nome** o CR e a tese. País, conta, campanha, conjunto, orçamento, status e IDs vêm da própria Meta. Ninguém cadastra deployment.

Se o nome não tiver CR válido, a veiculação entra como **"sem ativo"** numa fila de correção, em vez de bloquear.

### 4. Resultado diário — automático

Um registro por anúncio por dia (com breakdowns de país, idade e posicionamento), mais um **snapshot diário de orçamento e status por conjunto**, que a API não guarda e o CPA marginal exige.

## Padrão de nomes (só chaves, nada mais)

| Objeto | Padrão | Exemplo |
|---|---|---|
| Campanha | `CAM####_GEO_ESTAGIO` | `CAM0011_MX_TESTE` |
| Conjunto | `T###_livre` | `T014_25-54_ADV` |
| Anúncio | `CR####_T###` | `CR0011_T014` |

Regras:
- O parser só exige `CR####` no anúncio. `T###` é opcional (sem tese = rotina).
- Texto livre permitido depois das chaves, separado por `_`.
- Reutilizar o vídeo em outra campanha = **mesmo CR**. Novo corte, dublagem, avatar ou tradução = **novo CR** com `origem_cr`.
- Escalar o mesmo anúncio: preferir reutilizar o post existente. O sistema alerta quando o mesmo CR aparece com IDs de post diferentes.

## O que reaproveitar do Supabase (`monju.app`)

Estado verificado em 26/11/2026:

| Tabela | Linhas | Conteúdo | Decisão |
|---|---|---|---|
| `catalog_entries` | 239 | 73 AD, 50 DEP, componentes (HK, DV, CTA, PRO…), 6 CAM, 19 ADSET — tudo do quiz BR em PT-BR, JSON livre | **Arquivar** como legado. Aproveitar só o padrão do campo `ORIGIN_AD`/checksum. Os 73 AD não entram no catálogo novo, salvo se algum vídeo for reaproveitado (aí ganha CR e apelido) |
| `catalog_inventory` | 50 | Snapshot de objetos Meta (conta, campanha, conjunto, anúncio, creative_id, status) | **Reaproveitar a ideia** como tabela de veiculações, tipada |
| `catalog_results` | 24 | Insights diários por anúncio em JSON (muitos campos nulos) | **Reaproveitar a ideia** como resultados diários, tipada e com as métricas certas (cliques únicos no link, vídeo, breakdowns) |
| `catalog_audit` | 306 | Histórico de mudanças (antes/depois) | **Manter o padrão** de auditoria |
| `catalog_coverage`, `catalog_meta_parents`, `catalog_revision` | 7 / 25 / 1 | Controle interno do sincronizador antigo | Dispensável |
| `tracking_sessions`, `tracking_events`, `tracking_payments` | 1.348 / 8.028 / 4 | Rastreamento do funil web do quiz/VSL | **Não serve** para o app (a venda acontece na App Store). Arquivar |
| `funnel_sessions`, `vturb_webhook_events` | 0 / 0 | Vazias, funil VSL | Remover quando arquivar |
| `meta_apps` | 1 | Configuração do app Meta | Verificar se o token/app pode ser reaproveitado pelo sincronizador (não li o conteúdo) |

Legado não foi alterado.

## Esquema proposto (tipado, no lugar do JSON livre)

```
ativos(cr pk, familia, origem_cr fk, tipo, idioma, arquivo, status, nota, criado_em)
ativo_videos(meta_video_id pk, cr fk)
teses(t pk, titulo, mecanismo, controle, metrica, sucesso, refutacao, orcamento, prazo, status)
veiculacoes(meta_ad_id pk, conta, meta_campaign_id, meta_adset_id, meta_post_id, meta_video_id,
            cr fk null, t fk null, geo, estagio, nome, status, primeira_entrega, visto_em)
resultados_diarios(dia, meta_ad_id, pais, idade, posicionamento,
                   spend, impressoes, alcance, cliques_link_unicos, instalacoes, compras,
                   video_3s, video_p25, video_p50, video_p75, video_p95, thruplays)
snapshots_conjunto(dia, meta_adset_id, orcamento_diario, status, lance, otimizacao)
auditoria(id, em, autor, objeto, antes, depois, motivo)
```

De 13 tabelas e 15 tipos de entidade para **7 tabelas, 2 cadastros manuais** (ativos e teses).

## Estado (26/11/2026)

As 7 tabelas foram criadas no projeto `monju.app` (schema `public`, RLS ligado, acesso só pelo service role) pela [migration](supabase/migrations/20261126_catalogo_simplificado.sql). `ativos` foi populada com CR0001–CR0020 do catálogo local ([seed](supabase/seed_ativos.sql)). As demais tabelas estão vazias, à espera do sincronizador.

## Pendências

1. ~~Padrão de nomes~~ ✅ aprovado.
2. ~~Onde criar~~ ✅ mesmo projeto `monju.app`.
3. Arquivar as tabelas do quiz/VSL (renomear para um schema `legado`) ou deixar como estão?
4. Algum dos 73 vídeos do quiz BR será reaproveitado na operação externa?
