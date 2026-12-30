import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import QRCode from "npm:qrcode-svg@1.1.0";
import { subtitle } from "./subtitles.ts";

// LUMA viewer profiles. This function is the only way to the `profiles` table (row level security lets nobody else in).
// There are no accounts: a saved profile is changed or read with its own long secret, which the device that made it keeps and
// another device gets by entering the profile's six-digit code. Making profiles and guessing codes are limited per address.
const ORIGINS = ["https://ivegoie.github.io", "http://127.0.0.1:4173", "http://localhost:4173"];
const FIELDS = "id, code, avatar, data, updated_at";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const TYPE_PAGE = "https://ivegoie.github.io/luma-tv/type.html#"; // the phone page; the address is fixed here so this cannot draw codes for other sites
const REMOTE_PAGE = "https://ivegoie.github.io/luma-tv/remote.html#";
const QUIZ_PAGE = "https://ivegoie.github.io/luma-tv/quiz.html#";
const KEY_PAGE = "https://ivegoie.github.io/luma-tv/key.html#"; // where a viewer pastes their own TorBox key; the key itself never comes here
const TYPE_LIFE = 20 * 60_000;
const OWNER = "luma"; // the account column of every profile made since the Stremio sign-in was removed; codes are unique within it

function headers(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
}

// Who is asking, for limits only: a short hash of the caller's address (the address itself is not kept).
async function caller(req: Request): Promise<string> {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("luma:" + ip)));
  return Array.from(hash.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

// At most `limit` events per caller in 15 minutes; true when this one is still allowed (and counted when count is set).
async function allowed(key: string, limit: number, count = true): Promise<boolean | null> {
  const now = Date.now();
  const { data: seen, error } = await db.from("profile_code_attempts").select("fails, window_start").eq("account", key).maybeSingle();
  if (error) return null;
  const fresh = !seen || now - Date.parse(seen.window_start) > 15 * 60_000, used = fresh ? 0 : seen.fails;
  if (used >= limit) return false;
  if (count) await db.from("profile_code_attempts").upsert({ account: key, fails: used + 1, window_start: fresh ? new Date(now).toISOString() : seen.window_start });
  return true;
}

Deno.serve(async (req: Request) => {
  const h = headers(req);
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: h });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return reply(405, { error: "method" });

  // deno-lint-ignore no-explicit-any
  let body: any;
  try {
    const text = await req.text();
    if (text.length > 600_000) return reply(413, { error: "too-large" });
    body = JSON.parse(text);
  } catch { return reply(400, { error: "bad-json" }); }
  if (!body || typeof body !== "object") return reply(400, { error: "bad-json" });

  // Typing on a phone for the TV's search box. No sign-in: the TV asks for a session, shows its address as a QR code, and
  // the phone that scans it can only write a short text into that one session. Sessions expire after twenty minutes.
  if (body.action === "type-open") {
    await db.from("remote_input").delete().lt("created_at", new Date(Date.now() - TYPE_LIFE).toISOString());
    const { count, error: countError } = await db.from("remote_input").select("id", { count: "exact", head: true });
    if (countError) return reply(500, { error: "db" });
    if ((count || 0) >= 300) return reply(429, { error: "busy" });
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
    const { error } = await db.from("remote_input").insert({ id });
    if (error) return reply(500, { error: "db" });
    const qr = new QRCode({ content: TYPE_PAGE + id, padding: 2, width: 256, height: 256, ecl: "M", join: true, container: "svg-viewbox" }).svg();
    return reply(200, { id, qr });
  }
  // The phone remote, the quiz for several viewers and connecting a TorBox account: draws the code for the phone page of one TV.
  // Nothing is stored; what the phone sends travels over a Realtime channel named after the id, which the TV made up itself.
  if (body.action === "remote-qr" || body.action === "quiz-qr" || body.action === "key-qr") {
    if (typeof body.id !== "string" || !/^[0-9a-f]{24}$/.test(body.id)) return reply(400, { error: "id" });
    const page = body.action === "quiz-qr" ? QUIZ_PAGE : body.action === "key-qr" ? KEY_PAGE : REMOTE_PAGE;
    return reply(200, { qr: new QRCode({ content: page + body.id, padding: 2, width: 256, height: 256, ecl: "M", join: true, container: "svg-viewbox" }).svg() });
  }
  if (body.action === "type-send" || body.action === "type-read") {
    if (typeof body.id !== "string" || !/^[0-9a-f]{24}$/.test(body.id)) return reply(400, { error: "id" });
    const live = new Date(Date.now() - TYPE_LIFE).toISOString();
    const rows = db.from("remote_input");
    const { data: row, error } = body.action === "type-send"
      ? await rows.update({ text: String(body.text ?? "").slice(0, 80), go: body.go === true, sent_at: new Date().toISOString() }).eq("id", body.id).gt("created_at", live).select("sent_at").maybeSingle()
      : await rows.select("text, go, sent_at").eq("id", body.id).gt("created_at", live).maybeSingle();
    if (error) return reply(500, { error: "db" });
    return row ? reply(200, row) : reply(404, { error: "gone" });
  }

  const who = await caller(req);

  if (body.action === "subtitle") {
    try { const [status, out] = await subtitle(db, who, body); return reply(status, out); }
    catch (error) { console.error("subtitle", String(error)); return reply(500, { error: "subtitle" }); }
  }

  const avatar = Number.isInteger(body.avatar) && body.avatar >= 0 && body.avatar <= 31 ? body.avatar : 0; // which drawn face; the app decides how many exist
  const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : {};
  const hasId = typeof body.id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(body.id);
  const secret = typeof body.secret === "string" && /^[0-9a-f]{64}$/.test(body.secret) ? body.secret : "";

  if (body.action === "create") {
    const ok = await allowed("create:" + who, 20);
    if (ok === null) return reply(500, { error: "db" });
    if (!ok) return reply(429, { error: "wait" });
    const made = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
      const { data: row, error } = await db.from("profiles").insert({ account: OWNER, code, avatar, data, secret: made }).select(FIELDS).single();
      if (row) return reply(200, { ...row, secret: made });
      if (!error || error.code !== "23505") return reply(500, { error: "db" }); // 23505: that code is taken, draw another
    }
    return reply(500, { error: "db" });
  }

  if (body.action === "push" || body.action === "pull" || body.action === "delete") {
    if (!hasId) return reply(400, { error: "id" });
    if (!secret) return reply(404, { error: "gone" }); // a profile saved before secrets existed is saved again
    const mine = db.from("profiles");
    const { data: row, error } = body.action === "push"
      ? await mine.update({ avatar, data, updated_at: new Date().toISOString() }).eq("id", body.id).eq("secret", secret).select(FIELDS).maybeSingle()
      : body.action === "pull"
      ? await mine.select(FIELDS).eq("id", body.id).eq("secret", secret).maybeSingle()
      : await mine.delete().eq("id", body.id).eq("secret", secret).select("id").maybeSingle();
    if (error) return reply(500, { error: "db" });
    return row ? reply(200, row) : reply(404, { error: "gone" });
  }

  if (body.action === "import") {
    const code = typeof body.code === "string" ? body.code : "";
    if (!/^[0-9]{6}$/.test(code)) return reply(400, { error: "code" });
    const ok = await allowed("import:" + who, 10, false); // only wrong codes are counted
    if (ok === null) return reply(500, { error: "db" });
    if (!ok) return reply(429, { error: "wait" });
    const { data: row, error } = await db.from("profiles").select(FIELDS + ", secret").eq("account", OWNER).eq("code", code).maybeSingle();
    if (error) return reply(500, { error: "db" });
    if (row) return reply(200, row);
    await allowed("import:" + who, 10);
    return reply(404, { error: "code" });
  }

  return reply(400, { error: "action" });
});
