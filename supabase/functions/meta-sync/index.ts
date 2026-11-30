// meta-sync: lê (somente GET) UMA conta e UMA passada por chamada e grava veiculacoes,
// resultados_diarios, snapshots_conjunto, midias e ativo_videos.
// Quem chama: meta_sync_tick() (pg_cron, a cada 5 min), com o header x-sync-key.
// A conta precisa estar ativa em `contas`; o token vem da conexão que a marcou.
// Cada chamada coleta os últimos 3 dias e, enquanto houver histórico pendente, mais um bloco
// de 14 dias para trás, até `contas.sync_desde`.

const VERSION = Deno.env.get("META_API_VERSION") ?? "v26.0";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SYNC_KEY = Deno.env.get("META_SYNC_KEY");
const RECENTE = 3;       // dias sempre recoletados (conversões ainda chegando)
const BLOCO = 14;        // dias de histórico por chamada
const INTERVALO = { base: 15, hora: 15, pais: 60, idade: 60, posicionamento: 60 } as Record<string, number>;
// passada `hora`: só contas fora do fuso de Brasília; histórico por hora a partir desta data, em blocos de 7 dias
const HORA_DESDE = "2026-10-01";
const BLOCO_HORA = 7;

type Row = Record<string, unknown>;
class LimiteMeta extends Error {}

async function sb(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (!r.ok) throw new Error(`supabase ${path}: ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

async function upsert(table: string, rows: Row[], conflict: string, ignore = false) {
  for (let i = 0; i < rows.length; i += 500) {
    await sb(`${table}?on_conflict=${conflict}`, {
      method: "POST",
      headers: { Prefer: `resolution=${ignore ? "ignore" : "merge"}-duplicates,return=minimal` },
      body: JSON.stringify(rows.slice(i, i + 500)),
    });
  }
}

function erroMeta(path: string, e: Row) {
  const code = Number(e.code);
  const msg = `meta ${path}: ${e.message}`;
  // limites de chamada da Meta: espera e tenta mais tarde
  if ([4, 17, 32, 613, 80000, 80003, 80004, 80014].includes(code) || /request limit|too many calls/i.test(String(e.message))) return new LimiteMeta(msg);
  return new Error(msg);
}

async function graphPages(token: string, path: string, params: Record<string, string>, onPage: (rows: Row[]) => Promise<void> | void, limit = 500) {
  const u = new URL(`https://graph.facebook.com/${VERSION}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set("limit", String(limit));
  let next: string | null = u.toString();
  while (next) {
    const j = await (await fetch(next, { headers: { Authorization: `Bearer ${token}` } })).json();
    if (j.error) throw erroMeta(path, j.error);
    await onPage(j.data ?? []);
    next = j.paging?.next ?? null;
  }
}
async function graphAll(token: string, path: string, params: Record<string, string>, limit = 500) {
  const out: Row[] = [];
  await graphPages(token, path, params, (rows) => { out.push(...rows); }, limit);
  return out;
}
async function adsByIds(token: string, account: string, ids: string[], fields: string) {
  const out: Row[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    out.push(...await graphAll(token, `${account}/ads`, {
      fields, filtering: JSON.stringify([{ field: "id", operator: "IN", value: ids.slice(i, i + 50) }]),
    }, 50));
  }
  return out;
}

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
const act = (list: unknown, types: string[]) => {
  if (!Array.isArray(list)) return null;
  for (const t of types) { const a = list.find((x: Row) => x.action_type === t); if (a) return Math.round(Number(a.value)); }
  return null;
};
const val = (list: unknown, types: string[]) => {
  if (!Array.isArray(list)) return null;
  for (const t of types) { const a = list.find((x: Row) => x.action_type === t); if (a) return Number(a.value); }
  return null;
};
const vid = (list: unknown) => act(list, ["video_view"]);

const INSTALLS = ["omni_app_install", "mobile_app_install", "app_install"];
// Venda = assinatura do app (subscribe), no campo `conversions`. Compra do pixel do site (`purchase`) NÃO é venda:
// em 12 e 13/11/2026 ela entrou como venda por engano (2 vendas a mais na Externo).
const SUBSCRIBES = ["subscribe_mobile_app", "subscribe_total"];
const INSIGHT_FIELDS = [
  "ad_id", "spend", "impressions", "reach", "unique_inline_link_clicks", "actions",
  "video_p25_watched_actions", "video_p50_watched_actions", "video_p75_watched_actions",
  "video_p95_watched_actions", "video_thruplay_watched_actions", "conversions", "conversion_values",
].join(",");
const PASSES: Record<string, { breakdowns?: string; key: (r: Row) => Partial<Row> }> = {
  base: { key: () => ({}) },
  pais: { breakdowns: "country", key: (r) => ({ pais: r.country }) },
  idade: { breakdowns: "age", key: (r) => ({ idade: r.age }) },
  posicionamento: { breakdowns: "publisher_platform,platform_position", key: (r) => ({ posicionamento: `${r.publisher_platform}:${r.platform_position}` }) },
  // gasto e vendas por hora do fuso da conta → resultados_hora (o painel remonta o dia de Brasília)
  hora: { breakdowns: "hourly_stats_aggregated_by_advertiser_time_zone", key: () => ({}) },
};

const dayIn = (tz: string, d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
const somaDias = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// Insights de um período; se a Meta pedir menos dados, divide o período ao meio até chegar a 1 dia.
async function insights(token: string, account: string, since: string, until: string, breakdowns: string | undefined, onRows: (rows: Row[]) => Promise<void>) {
  const params: Record<string, string> = {
    level: "ad", fields: INSIGHT_FIELDS, time_increment: "1",
    time_range: JSON.stringify({ since, until }), action_report_time: "conversion",
  };
  if (breakdowns) params.breakdowns = breakdowns;
  try {
    await graphPages(token, `${account}/insights`, params, onRows);
  } catch (e) {
    if (e instanceof LimiteMeta) throw e;
    const grande = /reduce the amount of data|please reduce|unknown error|timeout|An unexpected error/i.test(String((e as Error).message));
    if (!grande || since === until) throw e;
    const meio = somaDias(since, Math.floor(diasEntre(since, until) / 2));
    await insights(token, account, since, meio, breakdowns, onRows);
    await insights(token, account, somaDias(meio, 1), until, breakdowns, onRows);
  }
}

// Miniaturas: a URL da Meta expira em dias. Copia para o bucket público `miniaturas` e grava a URL
// permanente em midias.miniatura_arquivo. Até 60 por chamada, das mais recentes para as mais antigas.
async function guardarMiniaturas(token: string, account: string, frescas: Map<string, string>) {
  const semana = new Date(Date.now() - 7 * 86400000).toISOString();
  const pend: Row[] = await sb(`midias?conta=eq.${account}&miniatura_arquivo=is.null&ignorada=not.is.true&or=(miniatura_tentada_em.is.null,miniatura_tentada_em.lt.${semana})&select=meta_video_id&order=miniatura_tentada_em.asc.nullsfirst,ultima_vez.desc.nullslast&limit=60`);
  if (!pend.length) return { ok: 0, tentadas: 0 };
  const ids = pend.map((r) => String(r.meta_video_id));
  // marca a tentativa já: vídeo sem imagem não volta para o começo da fila
  await sb(`midias?meta_video_id=in.(${ids.join(",")})`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ miniatura_tentada_em: new Date().toISOString() }) });
  const urls = new Map<string, string>();
  const erros: string[] = [];
  // a v26 não aceita mais ?ids=: uma chamada por objeto, 8 em paralelo
  const get = async (path: string) => {
    const j = await (await fetch(`https://graph.facebook.com/${VERSION}/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json();
    if (j.error) { const e = erroMeta(path.split("?")[0], j.error); if (e instanceof LimiteMeta) throw e; erros.push(String(j.error.message).slice(0, 90)); return null; }
    return j as Row;
  };
  const emParalelo = async <T>(lista: T[], fn: (x: T) => Promise<void>) => {
    for (let i = 0; i < lista.length; i += 8) await Promise.all(lista.slice(i, i + 8).map(fn));
  };
  await emParalelo(ids, async (id) => {
    const v = await get(`${id}?fields=picture,thumbnails{uri,is_preferred,width}`);
    if (!v) return;
    const th = ((v.thumbnails as Row)?.data as Row[]) ?? [];
    const boa = th.find((t) => t.is_preferred) ?? th.sort((a, b) => Number(b.width ?? 0) - Number(a.width ?? 0))[0];
    const u = (boa?.uri ?? v.picture) as string | undefined;
    if (u) urls.set(id, u);
  });
  // Plano B: a imagem do criativo de um anúncio que usa o vídeo (360×640)
  const faltam = ids.filter((id) => !urls.has(id) && !frescas.has(id));
  if (faltam.length) {
    const ads: Row[] = await sb(`veiculacoes?conta=eq.${account}&meta_video_id=in.(${faltam.join(",")})&select=meta_ad_id,meta_video_id`);
    const adPorVideo = new Map<string, string>();
    for (const a of ads) if (!adPorVideo.has(String(a.meta_video_id))) adPorVideo.set(String(a.meta_video_id), String(a.meta_ad_id));
    await emParalelo([...adPorVideo.entries()], async ([video, ad]) => {
      const a = await get(`${ad}?fields=creative{id}`);
      const c = (a?.creative as Row)?.id;
      if (!c) return;
      const t = await get(`${c}?fields=thumbnail_url&thumbnail_width=360&thumbnail_height=640`);
      if (t?.thumbnail_url) urls.set(video, String(t.thumbnail_url));
    });
  }
  let ok = 0;
  const diag = { tentadas: ids.length, comUrl: 0, baixadas: 0, erro: "", meta: [...new Set(erros)].slice(0, 3), planoB: faltam.length };
  for (const id of ids) {
    const u = urls.get(id) ?? frescas.get(id);
    if (!u) continue;
    diag.comUrl++;
    try {
      const img = await fetch(u);
      const tipo = img.headers.get("content-type") ?? "";
      if (!img.ok || !tipo.startsWith("image/")) { diag.erro ||= `download ${img.status} ${tipo}`; continue; }
      diag.baixadas++;
      const bytes = new Uint8Array(await img.arrayBuffer());
      const ext = tipo.includes("png") ? "png" : tipo.includes("webp") ? "webp" : "jpg";
      const caminho = `${id}.${ext}`;
      const up = await fetch(`${SB_URL}/storage/v1/object/miniaturas/${caminho}`, {
        method: "POST", body: bytes,
        headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": tipo, "x-upsert": "true", "cache-control": "max-age=31536000" },
      });
      if (!up.ok) { diag.erro ||= `upload ${up.status} ${(await up.text()).slice(0, 120)}`; continue; }
      await sb(`midias?meta_video_id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ miniatura_arquivo: `${SB_URL}/storage/v1/object/public/miniaturas/${caminho}` }) });
      ok++;
    } catch (e) { diag.erro ||= String(e).slice(0, 120); }
  }
  return { ok, ...diag };
}

async function syncParte(token: string, account: string, part: string, janelas: [string, string][], crs: Set<string>, ts: Set<string>, tz: string, vinculos: Map<string, string>) {
  const p = PASSES[part];
  const CONFLICT = "dia,meta_ad_id,pais,idade,posicionamento";
  const toRow = (r: Row, key: Partial<Row>) => ({
    dia: r.date_start, meta_ad_id: r.ad_id, pais: "*", idade: "*", posicionamento: "*", ...key,
    spend: num(r.spend) ?? 0, impressoes: num(r.impressions) ?? 0, alcance: num(r.reach),
    cliques_link_unicos: num(r.unique_inline_link_clicks), instalacoes: act(r.actions, INSTALLS),
    compras: act(r.conversions, SUBSCRIBES) ?? 0,
    valor_meta: val(r.conversion_values, SUBSCRIBES),
    video_3s: vid(r.actions), video_p25: vid(r.video_p25_watched_actions), video_p50: vid(r.video_p50_watched_actions),
    video_p75: vid(r.video_p75_watched_actions), video_p95: vid(r.video_p95_watched_actions),
    thruplays: vid(r.video_thruplay_watched_actions), acoes: r.actions ?? null, conversoes: r.conversions ?? null,
    atualizado_em: new Date().toISOString(),
  });

  if (part === "hora") {
    const known = new Set<string>((await sb(`veiculacoes?select=meta_ad_id&conta=eq.${account}`)).map((r: Row) => String(r.meta_ad_id)));
    let resultados = 0;
    for (const [since, until] of janelas) {
      await insights(token, account, since, until, p.breakdowns, async (rows) => {
        const out = rows.filter((r) => known.has(String(r.ad_id))).map((r) => ({
          meta_ad_id: r.ad_id, dia: r.date_start, hora: parseInt(String(r.hourly_stats_aggregated_by_advertiser_time_zone).slice(0, 2), 10),
          spend: num(r.spend) ?? 0, compras: act(r.conversions, SUBSCRIBES) ?? 0,
          instalacoes: act(r.actions, INSTALLS), impressoes: num(r.impressions) ?? 0, atualizado_em: new Date().toISOString(),
        }));
        await upsert("resultados_hora", out, "meta_ad_id,dia,hora");
        resultados += out.length;
      });
    }
    return { resultados };
  }

  if (part !== "base") {
    const known = new Set<string>((await sb(`veiculacoes?select=meta_ad_id&conta=eq.${account}`)).map((r: Row) => String(r.meta_ad_id)));
    let resultados = 0;
    for (const [since, until] of janelas) {
      await insights(token, account, since, until, p.breakdowns, async (rows) => {
        const out = rows.filter((r) => known.has(String(r.ad_id))).map((r) => toRow(r, p.key(r)));
        await upsert("resultados_diarios", out, CONFLICT);
        resultados += out.length;
      });
    }
    return { resultados };
  }

  // base: totais diários → anúncios com entrega → detalhes, mídias e snapshot de conjuntos
  const totals: Row[] = [];
  for (const [since, until] of janelas) await insights(token, account, since, until, undefined, async (rows) => { totals.push(...rows); });
  const adIds = [...new Set(totals.map((r) => String(r.ad_id)))];
  const AD_FIELDS = "id,name,effective_status,campaign_id,adset_id,campaign{name},adset{name}," +
    "creative{video_id,thumbnail_url,title,body,effective_object_story_id,object_story_spec{video_data{video_id,title,message,image_url}},asset_feed_spec{videos,bodies,titles}}";
  const ads = await adsByIds(token, account, adIds, AD_FIELDS);
  // Anúncios ativos que ainda não entregaram (lote novo com lance baixo) também entram:
  // sem eles, o Método não enxerga o criativo que está no lance e não gasta.
  const vistos = new Set(ads.map((a) => String(a.id)));
  ads.push(...(await graphAll(token, `${account}/ads`, { fields: AD_FIELDS, effective_status: JSON.stringify(["ACTIVE"]) }, 100))
    .filter((a) => !vistos.has(String(a.id))));
  const diasPorAd = new Map<string, string[]>();
  for (const r of totals) { const k = String(r.ad_id); diasPorAd.set(k, [...(diasPorAd.get(k) ?? []), String(r.date_start)]); }
  const veic: Row[] = [], videos: Row[] = [], midias = new Map<string, Row>();
  for (const a of ads) {
    const name = String(a.name ?? ""), camp = String((a.campaign as Row)?.name ?? ""), set = String((a.adset as Row)?.name ?? "");
    const cr = name.match(/CR\d{4,}/)?.[0] ?? null;
    const tRaw = (name.match(/(?:^|[\s_·])T(\d{1,4})(?=$|[\s_·])/) ?? set.match(/^T(\d{1,4})(?=$|[\s_·])/))?.[1] ?? null;
    const t = tRaw ? `T${String(Number(tRaw)).padStart(3, "0")}` : null;
    const cm = camp.match(/^CAM\d+_([A-Z]{2})_([A-Z]+)/);
    const c = (a.creative ?? {}) as Row, oss = (c.object_story_spec ?? {}) as Row, vd = (oss.video_data ?? {}) as Row, afs = (c.asset_feed_spec ?? {}) as Row;
    const videoId = (c.video_id ?? vd.video_id ?? ((afs.videos as Row[]) ?? [])[0]?.video_id ?? null) as string | null;
    // Quem identifica a mídia é o vídeo, não o nome: vale o vínculo do vídeo (ativo_videos); o CR do nome só
    // entra quando o vídeo ainda não tem vínculo. Nome e vídeo divergentes aparecem em mapa_pendencias.
    const crOk = (videoId ? vinculos.get(videoId) : null) ?? (cr && crs.has(cr) ? cr : null);
    veic.push({
      meta_ad_id: a.id, conta: account, meta_campaign_id: a.campaign_id, meta_adset_id: a.adset_id,
      meta_post_id: c.effective_object_story_id ?? null, meta_video_id: videoId, cr: crOk, t: t && ts.has(t) ? t : null,
      geo: cm?.[1] ?? null, estagio: cm?.[2] ?? null, nome: name, campanha_nome: camp, conjunto_nome: set,
      status: a.effective_status, visto_em: new Date().toISOString(),
    });
    if (cr && crs.has(cr) && videoId) videos.push({ meta_video_id: videoId, cr });
    if (videoId) {
      const dias = (diasPorAd.get(String(a.id)) ?? []).sort();
      const prev = midias.get(videoId);
      midias.set(videoId, {
        meta_video_id: videoId, conta: account,
        miniatura: c.thumbnail_url ?? vd.image_url ?? prev?.miniatura ?? null,
        titulo: c.title ?? vd.title ?? ((afs.titles as Row[]) ?? [])[0]?.text ?? prev?.titulo ?? null,
        texto: c.body ?? vd.message ?? ((afs.bodies as Row[]) ?? [])[0]?.text ?? prev?.texto ?? null,
        primeira_vez: [prev?.primeira_vez, dias[0]].filter(Boolean).sort()[0] ?? null,
        ultima_vez: [prev?.ultima_vez, dias[dias.length - 1]].filter(Boolean).sort().pop() ?? null,
        atualizado_em: new Date().toISOString(),
      });
    }
  }
  await upsert("veiculacoes", veic, "meta_ad_id");
  if (videos.length) await upsert("ativo_videos", videos, "meta_video_id", true);
  // Biblioteca de vídeos da conta: nome do arquivo enviado e duração exata. É por eles que midias_vincular_auto
  // liga o vídeo à mídia (CR no nome do arquivo) e reconhece o mesmo arquivo reenviado ou recortado pela Meta.
  let biblioteca = 0;
  try {
    const bib = (await graphAll(token, `${account}/advideos`, { fields: "id,title,length" }, 200))
      .map((v) => ({ meta_video_id: String(v.id), conta: account, arquivo_nome: v.title ?? null, duracao: num(v.length) }));
    if (bib.length) await upsert("midias", bib, "meta_video_id");
    biblioteca = bib.length;
  } catch (e) {
    if (e instanceof LimiteMeta) throw e; // limite de chamadas: tenta de novo no próximo ciclo
    console.error(`biblioteca ${account}: ${e}`);
  }
  if (midias.size) await upsert("midias", [...midias.values()], "meta_video_id");
  let miniaturas: unknown = 0;
  try {
    miniaturas = await guardarMiniaturas(token, account, new Map([...midias.values()].filter((m) => m.miniatura).map((m) => [String(m.meta_video_id), String(m.miniatura)])));
  } catch (e) {
    if (e instanceof LimiteMeta) throw e;
    console.error(`miniaturas ${account}: ${e}`);
  }
  const known = new Set(veic.map((v) => String(v.meta_ad_id)));
  await upsert("resultados_diarios", totals.filter((r) => known.has(String(r.ad_id))).map((r) => toRow(r, {})), CONFLICT);

  // snapshot de orçamento só na coleta recente (o histórico de orçamento a API não guarda)
  const setIds = [...new Set(veic.map((v) => String(v.meta_adset_id)))];
  const sets: Row[] = [];
  for (let i = 0; i < setIds.length; i += 50) {
    sets.push(...await graphAll(token, `${account}/adsets`, {
      fields: "id,daily_budget,lifetime_budget,effective_status,bid_strategy,bid_amount,end_time,optimization_goal," +
        "campaign{bid_strategy,daily_budget,lifetime_budget,stop_time}",
      filtering: JSON.stringify([{ field: "id", operator: "IN", value: setIds.slice(i, i + 50) }]),
    }, 50));
  }
  // valores monetários da Meta vêm em centavos da moeda da conta; 0 = não definido
  const cents = (v: unknown) => (Number(v) > 0 ? Number(v) / 100 : null);
  await upsert("snapshots_conjunto", sets.map((s) => {
    const c = (s.campaign ?? {}) as Row;
    return {
      dia: dayIn(tz), meta_adset_id: s.id, conta: account,
      orcamento_diario: cents(s.daily_budget), orcamento_vitalicio: cents(s.lifetime_budget), fim: s.end_time ?? null,
      status: s.effective_status, lance: s.bid_strategy ?? null, lance_valor: cents(s.bid_amount), otimizacao: s.optimization_goal ?? null,
      campanha_lance: c.bid_strategy ?? null, campanha_orc_diario: cents(c.daily_budget),
      campanha_orc_vitalicio: cents(c.lifetime_budget), campanha_fim: c.stop_time ?? null,
      capturado_em: new Date().toISOString(),
    };
  }), "dia,meta_adset_id");
  return { anuncios: veic.length, sem_cr: veic.filter((v) => !v.cr).length, resultados: totals.length, midias: midias.size, biblioteca, conjuntos: sets.length, miniaturas };
}

Deno.serve(async (req) => {
  if (!SYNC_KEY || req.headers.get("x-sync-key") !== SYNC_KEY) return new Response("unauthorized", { status: 401 });
  const url = new URL(req.url);
  const account = url.searchParams.get("account") ?? "";
  const part = url.searchParams.get("part") ?? "base";
  if (!PASSES[part]) return new Response("parte inválida", { status: 400 });
  const [conta] = await sb(`contas?act_id=eq.${encodeURIComponent(account)}&ativa=is.true&select=act_id,conexao_id,sync_desde,fuso`);
  if (!conta?.conexao_id) return new Response("conta não marcada ou sem conexão", { status: 400 });
  const [estado] = await sb(`sync_estado?conta=eq.${account}&parte=eq.${part}&select=backfill_ate,erros_seguidos`);
  const fim = async (patch: Row) => {
    await sb(`sync_estado?conta=eq.${account}&parte=eq.${part}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ rodando_desde: null, ...patch }) });
  };
  let report: Row = { account, part };
  try {
    const token = await sb("rpc/conexao_token", { method: "POST", body: JSON.stringify({ p_id: conta.conexao_id }) });
    if (!token) throw new Error("token da conexão ausente");
    const info = await (await fetch(`https://graph.facebook.com/${VERSION}/${account}?fields=timezone_name,currency`, { headers: { Authorization: `Bearer ${token}` } })).json();
    if (info.error) throw erroMeta(account, info.error);
    const tz = info.timezone_name ?? conta.fuso ?? "UTC";
    // o dia de cada conta segue o fuso dela na Meta; o painel mostra e usa esse fuso
    if (info.timezone_name && info.timezone_name !== conta.fuso) {
      await sb(`contas?act_id=eq.${account}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ fuso: info.timezone_name, moeda: info.currency ?? null }) });
    }
    if (part === "hora" && tz === "America/Sao_Paulo") throw new Error("conta já está no fuso de Brasília: passada hora desnecessária");
    const hoje = dayIn(tz);
    const janelas: [string, string][] = [[somaDias(hoje, -(RECENTE - 1)), hoje]];
    // histórico pendente: um bloco por chamada, voltando no tempo até sync_desde
    let novoBackfill: string | null = estado?.backfill_ate ?? hoje;
    const recenteIni = somaDias(hoje, -(RECENTE - 1));
    const limite = part === "hora" ? [conta.sync_desde ?? HORA_DESDE, HORA_DESDE].sort().pop()! : conta.sync_desde as string | null;
    const bloco = part === "hora" ? BLOCO_HORA : BLOCO;
    const topo = [novoBackfill, recenteIni].sort()[0];
    if (limite && topo > limite) {
      const ate = somaDias(topo, -1), de = [somaDias(ate, -(bloco - 1)), limite].sort().pop()!;
      if (de <= ate) { janelas.push([de, ate]); novoBackfill = de; }
    }
    const crs = new Set<string>((await sb("ativos?select=cr")).map((r: Row) => r.cr));
    const ts = new Set<string>((await sb("teses?select=t")).map((r: Row) => r.t));
    const vinculos = new Map<string, string>((await sb("ativo_videos?select=meta_video_id,cr")).map((r: Row) => [String(r.meta_video_id), String(r.cr)]));
    report = { ...report, janelas, ...(await syncParte(token, account, part, janelas, crs, ts, tz, vinculos)) };
    if (part === "base") await sb("rpc/sync_primeira_entrega", { method: "POST", body: "{}" });
    if (part === "base") await sb("rpc/midias_vincular_auto", { method: "POST", body: "{}" });
    await fim({ ultimo_ok_em: new Date().toISOString(), ultimo_erro: null, erros_seguidos: 0, backfill_ate: novoBackfill,
      proximo_em: new Date(Date.now() + INTERVALO[part] * 60000).toISOString() });
  } catch (e) {
    const limiteMeta = e instanceof LimiteMeta;
    const n = (estado?.erros_seguidos ?? 0) + 1;
    // espera crescente: limite da Meta 30 min; outros erros 10, 20, 40… até 6 h
    const espera = limiteMeta ? 30 : Math.min(360, 10 * 2 ** (n - 1));
    report = { ...report, erro: String((e as Error).message), espera_min: espera };
    await fim({ ultimo_erro: String((e as Error).message).slice(0, 500), erros_seguidos: n, proximo_em: new Date(Date.now() + espera * 60000).toISOString() });
  }
  await sb("auditoria", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ autor: "meta-sync", objeto: "sync", depois: { report: [report] } }) });
  return Response.json({ ok: !report.erro, report });
});
