// vinculo-ia: sugere a qual ativo do catálogo (CR) um vídeo de outra conta corresponde.
// Compara a miniatura, o título e o texto do anúncio com os ativos do catálogo
// (miniaturas de vídeos já vinculados + família, idioma, tipo e nota).
// Só grava SUGESTÃO; uma pessoa confirma na tela de Vínculos.
// Exige o JWT do usuário (verify_jwt) e a chave ANTHROPIC_API_KEY nos secrets do projeto.
import Anthropic from "npm:@anthropic-ai/sdk";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MODEL = "claude-opus-5-5";
const MAX_IMAGENS = 6;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
type Row = Record<string, any>;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function sb(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (!r.ok) throw new Error(`supabase ${path}: ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["cr", "relacao", "tipo", "confianca", "motivo"],
  properties: {
    cr: { type: "string", description: "CR do ativo mais próximo, ou vazio se nenhum" },
    relacao: { type: "string", enum: ["mesmo", "variacao", "nenhum"] },
    tipo: { type: "string", enum: ["", "DUB", "AVATAR", "TRADUCAO", "CORTE", "REEXPORT", "TARJA"] },
    confianca: { type: "number", description: "0 a 1" },
    motivo: { type: "string", description: "uma ou duas frases em português" },
  },
};

const SYSTEM = `Você ajuda a catalogar criativos de vídeo do app Monju (anúncios na Meta).
Recebe um VÍDEO EXTERNO (miniatura, título, texto do anúncio, conta) e a lista de ATIVOS do catálogo.
Decida a qual ativo o vídeo corresponde:
- "mesmo": é o mesmo vídeo (mesma pessoa, mesmas cenas, mesmo roteiro), talvez reenviado em outra conta.
- "variacao": deriva de um ativo, com uma mudança: DUB (mesmas imagens, outra voz ou sotaque), AVATAR (outra pessoa, mesmo roteiro), TRADUCAO (outro idioma), CORTE (outra edição ou duração), TARJA (texto sobreposto novo), REEXPORT (mesma peça reexportada).
- "nenhum": não corresponde a nenhum ativo listado.
Baseie-se só no que as imagens e os textos mostram. Na dúvida entre "mesmo" e "variacao", escolha "variacao".
Use confiança baixa (abaixo de 0,5) quando a semelhança for só de tema ou de texto genérico.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const u = await (await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: req.headers.get("Authorization") ?? "" } })).json();
    if (!u?.id) return json({ ok: false, erro: "sem login" }, 401);
    if (!Deno.env.get("ANTHROPIC_API_KEY")) {
      return json({ ok: false, erro: "Falta cadastrar a chave ANTHROPIC_API_KEY nos secrets do Supabase para usar a sugestão por IA." });
    }
    const { meta_video_id } = await req.json();
    const [m] = await sb(`midias?meta_video_id=eq.${encodeURIComponent(meta_video_id)}&select=meta_video_id,conta,miniatura,titulo,texto,duracao`);
    if (!m) return json({ ok: false, erro: "vídeo não encontrado" }, 404);
    const [conta] = await sb(`contas?act_id=eq.${m.conta}&select=nome,bm`);

    // catálogo + uma miniatura por CR (de um vídeo já vinculado a ele)
    const ativos: Row[] = await sb("ativos?select=cr,familia,origem_cr,tipo,idioma,nota&status=eq.ativo&order=cr");
    const vinc: Row[] = await sb("ativo_videos?select=cr,meta_video_id");
    const mids: Row[] = vinc.length
      ? await sb(`midias?select=meta_video_id,miniatura,titulo&meta_video_id=in.(${vinc.map((v) => v.meta_video_id).join(",")})`)
      : [];
    const thumbPorCr: Record<string, string> = {};
    for (const v of vinc) {
      const mm = mids.find((x) => x.meta_video_id === v.meta_video_id);
      if (mm?.miniatura && !thumbPorCr[v.cr]) thumbPorCr[v.cr] = mm.miniatura;
    }

    const content: any[] = [];
    content.push({ type: "text", text: `VÍDEO EXTERNO (conta ${conta?.nome ?? m.conta}${conta?.bm ? `, BM ${conta.bm}` : ""})\nTítulo: ${m.titulo ?? "—"}\nTexto do anúncio: ${(m.texto ?? "—").slice(0, 1200)}\nDuração: ${m.duracao ?? "desconhecida"} s\nMiniatura do vídeo externo:` });
    if (m.miniatura) content.push({ type: "image", source: { type: "url", url: m.miniatura } });
    else content.push({ type: "text", text: "(sem miniatura)" });

    content.push({ type: "text", text: "\nATIVOS DO CATÁLOGO:\n" + ativos.map((a) =>
      `- ${a.cr} · família ${a.familia} · ${a.tipo} · ${a.idioma}${a.origem_cr ? ` · deriva de ${a.origem_cr}` : ""}${a.nota ? ` · ${a.nota}` : ""}${thumbPorCr[a.cr] ? " · [miniatura abaixo]" : ""}`).join("\n") });
    // miniaturas dos originais primeiro (as famílias), até o limite
    const comThumb = ativos.filter((a) => thumbPorCr[a.cr]).sort((a, b) => (a.tipo === "ORIGINAL" ? -1 : 0) - (b.tipo === "ORIGINAL" ? -1 : 0)).slice(0, MAX_IMAGENS);
    for (const a of comThumb) {
      content.push({ type: "text", text: `Miniatura de ${a.cr} (${a.familia} · ${a.tipo} · ${a.idioma}):` });
      content.push({ type: "image", source: { type: "url", url: thumbPorCr[a.cr] } });
    }
    content.push({ type: "text", text: "Responda no formato pedido." });

    const client = new Anthropic();
    const resp: any = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      system: SYSTEM,
      // se o modelo principal recusar, a API tenta automaticamente outro modelo
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content }],
    } as any);
    if (resp.stop_reason === "refusal") return json({ ok: false, erro: "A IA não analisou este vídeo." });
    const texto = (resp.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    let r: Row;
    try { r = JSON.parse(texto); } catch { return json({ ok: false, erro: "Resposta da IA fora do formato." }); }
    const cr = ativos.some((a) => a.cr === r.cr) ? r.cr : "";
    const relacao = cr ? r.relacao : "nenhum";
    const confianca = Math.max(0, Math.min(1, Number(r.confianca) || 0));
    await sb("rpc/vinculo_sugerir", { method: "POST", body: JSON.stringify({
      p_video: m.meta_video_id, p_cr: cr, p_relacao: relacao, p_tipo: relacao === "variacao" ? (r.tipo || null) : null,
      p_confianca: confianca, p_motivo: String(r.motivo ?? "").slice(0, 500),
    }) });
    return json({ ok: true, cr, relacao, tipo: r.tipo || null, confianca, motivo: r.motivo });
  } catch (e) {
    const msg = String((e as Error).message);
    return json({ ok: false, erro: /authentication|api[_ ]key/i.test(msg) ? "A chave da API Anthropic foi recusada." : msg.slice(0, 300) }, 500);
  }
});
