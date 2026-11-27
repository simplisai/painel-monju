// meta-contas: valida a conexão (token Meta) do usuário logado e lista as contas de anúncio
// que esse token enxerga, para ele marcar quais são Monju. Somente GET na Meta.
// Exige o JWT do usuário (verify_jwt); o token é lido no servidor e nunca devolvido.

const VERSION = Deno.env.get("META_API_VERSION") ?? "v26.0";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
type Row = Record<string, unknown>;

async function rpc(fn: string, body: Row) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

async function graph(token: string, path: string, params: Record<string, string> = {}) {
  const u = new URL(`https://graph.facebook.com/${VERSION}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const out: Row[] = [];
  let next: string | null = u.toString();
  let unico: Row | null = null;
  while (next) {
    const j = await (await fetch(next, { headers: { Authorization: `Bearer ${token}` } })).json();
    if (j.error) throw new Error(j.error.message);
    if (!Array.isArray(j.data)) { unico = j; break; }
    out.push(...j.data);
    next = j.paging?.next ?? null;
  }
  return unico ?? out;
}

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    // quem está pedindo
    const auth = req.headers.get("Authorization") ?? "";
    const u = await (await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: auth } })).json();
    if (!u?.id) return json({ ok: false, erro: "sem login" }, 401);
    const { conexao_id } = await req.json();
    // a conexão precisa ser da própria pessoa
    const r = await fetch(`${SB_URL}/rest/v1/conexoes_meta?id=eq.${encodeURIComponent(conexao_id)}&select=id,dono`, {
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
    });
    const [c] = await r.json();
    if (!c || c.dono !== u.id) return json({ ok: false, erro: "conexão não encontrada" }, 404);

    const token = await rpc("conexao_token", { p_id: conexao_id });
    if (!token) return json({ ok: false, erro: "token ausente" }, 400);
    try {
      const me = await graph(token, "me", { fields: "id,name" }) as Row;
      const perms = await graph(token, "me/permissions") as Row[];
      const escopos = perms.filter((p) => p.status === "granted").map((p) => p.permission);
      if (!escopos.includes("ads_read") && !escopos.includes("ads_management")) {
        await rpc("conexao_status", { p_id: conexao_id, p_status: "erro", p_erro: "o token não tem a permissão ads_read", p_usuario: me.name, p_escopos: escopos, p_expira: null });
        return json({ ok: false, erro: "O token não tem a permissão ads_read." });
      }
      const contas = await graph(token, "me/adaccounts", {
        fields: "id,name,currency,timezone_name,account_status,business{name}", limit: "200",
      }) as Row[];
      await rpc("conexao_status", { p_id: conexao_id, p_status: "ativa", p_erro: null, p_usuario: me.name, p_escopos: escopos, p_expira: null });
      return json({
        ok: true, usuario: me.name,
        contas: contas.map((a) => ({
          id: a.id, nome: a.name, moeda: a.currency, fuso: a.timezone_name,
          bm: (a.business as Row | undefined)?.name ?? null, ativa_na_meta: a.account_status === 1,
        })),
      });
    } catch (e) {
      const msg = String((e as Error).message);
      const exp = /expired|session has expired/i.test(msg);
      await rpc("conexao_status", { p_id: conexao_id, p_status: exp ? "expirada" : "erro", p_erro: msg.slice(0, 300), p_usuario: null, p_escopos: null, p_expira: null });
      return json({ ok: false, erro: exp ? "O token expirou. Gere um novo e conecte de novo." : `A Meta recusou o token: ${msg.slice(0, 200)}` });
    }
  } catch (e) {
    return json({ ok: false, erro: String((e as Error).message) }, 500);
  }
});
