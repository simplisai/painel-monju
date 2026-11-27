// meta-sync: lê (somente GET) as 3 contas permitidas na Meta e grava
// veiculacoes, resultados_diarios, snapshots_conjunto e ativo_videos.
// Chamado pelo pg_cron com o header x-sync-key.

// Por enquanto só a operação. Benchmark (act_5771998239692036, act_1453023023520818) fica para depois.
const ACCOUNTS = ["act_1797648228154865"]; // Monju - Externo
// Campanhas do Brasil ficam fora (quiz/VSL BR encerrado).
const IS_BR = /(^|_)BR$/;
const VERSION = Deno.env.get("META_API_VERSION") ?? "v26.0";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SYNC_KEY = Deno.env.get("META_SYNC_KEY");

type Row = Record<string, unknown>;

async function sb(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!r.ok) throw new Error(`supabase ${path}: ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

async function upsert(table: string, rows: Row[], conflict: string, ignore = false) {
  for (let i = 0; i < rows.length; i += 500) {
    await sb(`${table}?on_conflict=${conflict}`, {
      method: "POST",
      headers: {
        Prefer: `resolution=${ignore ? "ignore" : "merge"}-duplicates,return=minimal`,
      },
      body: JSON.stringify(rows.slice(i, i + 500)),
    });
  }
}

async function graphPages(
  token: string, path: string, params: Record<string, string>,
  onPage: (rows: Row[]) => Promise<void> | void, limit = 500,
) {
  const u = new URL(`https://graph.facebook.com/${VERSION}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set("limit", String(limit));
  let next: string | null = u.toString();
  while (next) {
    const r = await fetch(next, { headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json();
    if (j.error) throw new Error(`meta ${path}: ${j.error.message}`);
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
      fields,
      filtering: JSON.stringify([{ field: "id", operator: "IN", value: ids.slice(i, i + 50) }]),
    }, 50));
  }
  return out;
}

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
const act = (list: unknown, types: string[]) => {
  if (!Array.isArray(list)) return null;
  for (const t of types) {
    const a = list.find((x: Row) => x.action_type === t);
    if (a) return Math.round(Number(a.value));
  }
  return null;
};
const vid = (list: unknown) => act(list, ["video_view"]);
const val = (list: unknown, types: string[]) => {
  if (!Array.isArray(list)) return null;
  for (const t of types) {
    const a = list.find((x: Row) => x.action_type === t);
    if (a) return Number(a.value);
  }
  return null;
};

const INSTALLS = ["omni_app_install", "mobile_app_install", "app_install"];
// Venda = assinatura do app (otimização SUBSCRIBE). A Meta entrega no campo
// `conversions`, não em `actions`. Mapeado em 26/11/2026.
const SUBSCRIBES = ["subscribe_mobile_app", "subscribe_total"];
const PURCHASES = [
  "omni_purchase",
  "app_custom_event.fb_mobile_purchase",
  "purchase",
  "offsite_conversion.fb_pixel_purchase",
];

const INSIGHT_FIELDS = [
  "ad_id", "spend", "impressions", "reach", "unique_inline_link_clicks", "actions",
  "video_p25_watched_actions", "video_p50_watched_actions", "video_p75_watched_actions",
  "video_p95_watched_actions", "video_thruplay_watched_actions",
  "conversions", "conversion_values",
].join(",");

const PASSES: { name?: string; breakdowns?: string; key: (r: Row) => Partial<Row> }[] = [
  { key: () => ({}) },
  { name: "pais", breakdowns: "country", key: (r) => ({ pais: r.country }) },
  { name: "idade", breakdowns: "age", key: (r) => ({ idade: r.age }) },
  {
    name: "posicionamento",
    breakdowns: "publisher_platform,platform_position",
    key: (r) => ({ posicionamento: `${r.publisher_platform}:${r.platform_position}` }),
  },
];

function dayIn(tz: string, d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
}

async function syncAccount(token: string, account: string, days: number, crs: Set<string>, ts: Set<string>, part: string) {
  const info = await (await fetch(
    `https://graph.facebook.com/${VERSION}/${account}?fields=timezone_name`,
    { headers: { Authorization: `Bearer ${token}` } },
  )).json();
  if (info.error) throw new Error(`meta ${account}: ${info.error.message}`);
  const tz = info.timezone_name ?? "UTC";
  const today = dayIn(tz);

  const since = dayIn(tz, new Date(Date.now() - (days - 1) * 86400000));
  const insightParams = (breakdowns?: string) => {
    const p: Record<string, string> = {
      level: "ad",
      fields: INSIGHT_FIELDS,
      time_increment: "1",
      time_range: JSON.stringify({ since, until: today }),
      action_report_time: "conversion",
    };
    if (breakdowns) p.breakdowns = breakdowns;
    return p;
  };
  const toRow = (r: Row, key: Partial<Row>) => ({
    dia: r.date_start,
    meta_ad_id: r.ad_id,
    pais: "*", idade: "*", posicionamento: "*",
    ...key,
    spend: num(r.spend) ?? 0,
    impressoes: num(r.impressions) ?? 0,
    alcance: num(r.reach),
    cliques_link_unicos: num(r.unique_inline_link_clicks),
    instalacoes: act(r.actions, INSTALLS),
    compras: act(r.conversions, SUBSCRIBES) ?? act(r.actions, PURCHASES) ?? 0,
    valor_meta: val(r.conversion_values, SUBSCRIBES),
    video_3s: vid(r.actions),
    video_p25: vid(r.video_p25_watched_actions),
    video_p50: vid(r.video_p50_watched_actions),
    video_p75: vid(r.video_p75_watched_actions),
    video_p95: vid(r.video_p95_watched_actions),
    thruplays: vid(r.video_thruplay_watched_actions),
    acoes: r.actions ?? null,
    conversoes: r.conversions ?? null,
    atualizado_em: new Date().toISOString(),
  });

  const CONFLICT = "dia,meta_ad_id,pais,idade,posicionamento";
  if (part !== "base") {
    const p = PASSES.find((x) => x.breakdowns && x.name === part);
    if (!p) throw new Error(`parte inválida: ${part}`);
    const known = new Set<string>(
      (await sb(`veiculacoes?select=meta_ad_id&conta=eq.${account}`)).map((r: Row) => String(r.meta_ad_id)),
    );
    let resultados = 0;
    await graphPages(token, `${account}/insights`, insightParams(p.breakdowns), async (rows) => {
      const out = rows.filter((r) => known.has(String(r.ad_id)) && r.country !== "BR").map((r) => toRow(r, p.key(r)));
      await upsert("resultados_diarios", out, CONFLICT);
      resultados += out.length;
    });
    return { account, part, resultados };
  }

  // 1. Total diário: define quais anúncios tiveram entrega no período
  const totals = await graphAll(token, `${account}/insights`, insightParams());
  const adIds = [...new Set(totals.map((r) => String(r.ad_id)))];

  // 2. Detalhes só desses anúncios → veiculacoes
  const ads = await adsByIds(token, account, adIds,
    "id,name,effective_status,campaign_id,adset_id,campaign{name},adset{name}," +
      "creative{video_id,effective_object_story_id,object_story_spec{video_data{video_id}},asset_feed_spec{videos}}");
  const veic: Row[] = [];
  const videos: Row[] = [];
  for (const a of ads) {
    const name = String(a.name ?? "");
    const camp = String((a.campaign as Row)?.name ?? "");
    if (IS_BR.test(camp)) continue; // operação é só internacional
    const set = String((a.adset as Row)?.name ?? "");
    const cr = name.match(/CR\d{4,}/)?.[0] ?? null;
    // Tese: aceita T1, T01, T001, T0001 e normaliza para T + 3 dígitos.
    const tRaw = (name.match(/(?:^|[\s_·])T(\d{1,4})(?=$|[\s_·])/) ?? set.match(/^T(\d{1,4})(?=$|[\s_·])/))?.[1] ?? null;
    const t = tRaw ? `T${String(Number(tRaw)).padStart(3, "0")}` : null;
    const cm = camp.match(/^CAM\d+_([A-Z]{2})_([A-Z]+)/);
    const c = (a.creative ?? {}) as Row;
    const oss = (c.object_story_spec ?? {}) as Row;
    const afs = (c.asset_feed_spec ?? {}) as Row;
    const videoId = (c.video_id ?? (oss.video_data as Row)?.video_id ??
      ((afs.videos as Row[]) ?? [])[0]?.video_id ?? null) as string | null;
    const crOk = cr && crs.has(cr) ? cr : null;
    veic.push({
      meta_ad_id: a.id,
      conta: account,
      meta_campaign_id: a.campaign_id,
      meta_adset_id: a.adset_id,
      meta_post_id: c.effective_object_story_id ?? null,
      meta_video_id: videoId,
      cr: crOk,
      t: t && ts.has(t) ? t : null,
      geo: cm?.[1] ?? null,
      estagio: cm?.[2] ?? null,
      nome: name,
      campanha_nome: camp,
      conjunto_nome: set,
      status: a.effective_status,
      visto_em: new Date().toISOString(),
    });
    if (crOk && videoId) videos.push({ meta_video_id: videoId, cr: crOk });
  }
  await upsert("veiculacoes", veic, "meta_ad_id");
  if (videos.length) await upsert("ativo_videos", videos, "meta_video_id", true);
  const known = new Set(veic.map((v) => String(v.meta_ad_id)));

  // 3. Grava o total (breakdowns vão em chamadas separadas: part=pais|idade|posicionamento)
  await upsert("resultados_diarios", totals.filter((r) => known.has(String(r.ad_id))).map((r) => toRow(r, {})), CONFLICT);
  const resultados = totals.length;

  // 4. Snapshot diário só dos conjuntos com entrega
  const setIds = [...new Set(veic.map((v) => String(v.meta_adset_id)))];
  const sets: Row[] = [];
  for (let i = 0; i < setIds.length; i += 50) {
    sets.push(...await graphAll(token, `${account}/adsets`, {
      fields: "id,daily_budget,lifetime_budget,effective_status,bid_strategy,optimization_goal",
      filtering: JSON.stringify([{ field: "id", operator: "IN", value: setIds.slice(i, i + 50) }]),
    }, 50));
  }
  await upsert("snapshots_conjunto", sets.map((s) => ({
    dia: today,
    meta_adset_id: s.id,
    conta: account,
    orcamento_diario: s.daily_budget != null ? Number(s.daily_budget) / 100 : null,
    status: s.effective_status,
    lance: s.bid_strategy ?? null,
    otimizacao: s.optimization_goal ?? null,
    capturado_em: new Date().toISOString(),
  })), "dia,meta_adset_id");

  return { account, anuncios: veic.length, sem_cr: veic.filter((v) => !v.cr).length, resultados, conjuntos: sets.length };
}

Deno.serve(async (req) => {
  if (!SYNC_KEY || req.headers.get("x-sync-key") !== SYNC_KEY) {
    return new Response("unauthorized", { status: 401 });
  }
  const url = new URL(req.url);
  const days = Math.min(Math.max(Number(url.searchParams.get("days") ?? 7), 1), 90);
  const only = url.searchParams.get("account");
  if (only && !ACCOUNTS.includes(only)) return new Response("conta não permitida", { status: 400 });
  const targets = only ? [only] : ACCOUNTS;
  const part = url.searchParams.get("part") ?? "base";
  try {
    const cred = await sb("rpc/meta_app_credentials", { method: "POST", body: "{}" });
    if (!cred?.token) throw new Error("token Meta ausente");
    const crs = new Set<string>((await sb("ativos?select=cr")).map((r: Row) => r.cr));
    const ts = new Set<string>((await sb("teses?select=t")).map((r: Row) => r.t));
    const report = [];
    for (const acc of targets) {
      try {
        report.push(await syncAccount(cred.token, acc, days, crs, ts, part));
      } catch (e) {
        report.push({ account: acc, erro: String((e as Error).message) });
      }
    }
    await sb("rpc/sync_primeira_entrega", { method: "POST", body: "{}" });
    await sb("auditoria", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ autor: "meta-sync", objeto: "sync", depois: { days, report } }),
    });
    return Response.json({ ok: true, days, report });
  } catch (e) {
    return Response.json({ ok: false, erro: String((e as Error).message) }, { status: 500 });
  }
});
