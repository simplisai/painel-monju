// cambio-diario: grava a cotação do dia (dólares por unidade) das moedas da tabela precos_pais.
// Fonte pública sem chave; a requisição só pede as taxas em relação ao dólar.
// Chamado pelo pg_cron com o header x-sync-key (mesma chave do meta-sync).

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SYNC_KEY = Deno.env.get("META_SYNC_KEY");
const FONTE = "https://open.er-api.com/v6/latest/USD";

async function sb(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (!r.ok) throw new Error(`supabase ${path}: ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

Deno.serve(async (req) => {
  if (!SYNC_KEY || req.headers.get("x-sync-key") !== SYNC_KEY) return new Response("unauthorized", { status: 401 });
  try {
    const moedas = [...new Set((await sb("precos_pais?select=moeda")).map((r: { moeda: string }) => r.moeda))];
    const j = await (await fetch(FONTE)).json();
    if (j.result !== "success") throw new Error(`fonte de câmbio: ${j["error-type"] ?? "falhou"}`);
    const dia = new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10);
    const linhas = [];
    const faltam = [];
    for (const m of moedas) {
      const taxa = Number(j.rates?.[m]);
      if (!taxa) { faltam.push(m); continue; }
      linhas.push({ moeda: m, dia, usd_por_unidade: 1 / taxa, fonte: "open.er-api.com" });
    }
    await sb("cambio?on_conflict=moeda,dia", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(linhas),
    });
    await sb("auditoria", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ autor: "cambio-diario", objeto: "cambio", depois: { dia, moedas: linhas.length, faltam } }),
    });
    return Response.json({ ok: true, dia, moedas: linhas.length, faltam });
  } catch (e) {
    return Response.json({ ok: false, erro: String((e as Error).message) }, { status: 500 });
  }
});
