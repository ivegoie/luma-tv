import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import QRCode from "npm:qrcode-svg@1.1.0";
import { subtitle } from "./subtitles.ts";
import { accountOf, deviceLabel, isSession, newSession, sessionHash } from "./account.ts";
import { createStream, torrentioSource } from "./torbox-stream.ts";

// LUMA viewer profiles. This function is the only way to the `profiles` table (row level security lets nobody else in).
// The account is the viewer's TorBox account: signing in proves it to TorBox, and its profiles follow it to every device.
// Older app versions still save a profile under its own secret and move it by a six-digit code. Both are limited per address.
const ORIGINS = ["https://ivegoie.github.io", "http://127.0.0.1:4173", "http://localhost:4173"];
const FIELDS = "id, code, avatar, data, updated_at";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const TYPE_PAGE = "https://ivegoie.github.io/luma-tv/type.html#"; // the phone page; the address is fixed here so this cannot draw codes for other sites
const REMOTE_PAGE = "https://ivegoie.github.io/luma-tv/remote.html#";
const QUIZ_PAGE = "https://ivegoie.github.io/luma-tv/quiz.html#";
const KEY_PAGE = "https://ivegoie.github.io/luma-tv/key.html#"; // where a viewer pastes their own TorBox key; it reaches this function only on its way to TorBox (torbox-login, torbox-stream), never kept
const TYPE_LIFE = 20 * 60_000;
const TORBOX = "https://api.torbox.app/v1/api";
const PER_ACCOUNT = 12; // profiles one TorBox account may keep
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

  // Signing in with TorBox: the TV shows TorBox's own code, the viewer approves it on tor.box/link, and the TV gets the
  // account's API key. The key passes through here once and is not kept: the account is a hash of TorBox's user number,
  // and each device gets its own session (only its hash is kept), so it can be signed out alone from Postavke.
  if (body.action === "torbox-start") {
    const ok = await allowed("tbstart:" + who, 20);
    if (!ok) return reply(ok === null ? 500 : 429, { error: ok === null ? "db" : "wait" });
    const res = await fetch(`${TORBOX}/user/auth/device/start?app=ChillDuck`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const d = res && res.ok ? (await res.json().catch(() => null))?.data : null;
    if (!d || typeof d.device_code !== "string") return reply(502, { error: "torbox" });
    const qr = new QRCode({ content: String(d.verification_url), padding: 2, width: 256, height: 256, ecl: "M", join: true, container: "svg-viewbox" }).svg();
    return reply(200, { device: d.device_code, code: d.code, url: d.friendly_verification_url, link: d.verification_url, interval: d.interval || 5, expires: d.expires_in || 600, qr });
  }
  if (body.action === "torbox-poll" || body.action === "torbox-login") {
    const ok = await allowed("tb:" + who, 300);
    if (!ok) return reply(ok === null ? 500 : 429, { error: ok === null ? "db" : "wait" });
    let key = typeof body.key === "string" && /^[A-Za-z0-9._~-]{16,120}$/.test(body.key) ? body.key : "";
    if (body.action === "torbox-poll") {
      if (typeof body.device !== "string" || body.device.length > 200) return reply(400, { error: "device" });
      const res = await fetch(`${TORBOX}/user/auth/device/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ device_code: body.device }), signal: AbortSignal.timeout(15_000) }).catch(() => null);
      const got = res ? await res.json().catch(() => null) : null;
      if (got && got.error === "DEVICE_CODE_NOT_USED") return reply(200, { status: "pending" });
      if (!got || !got.success || typeof got.data?.access_token !== "string") return reply(res && (res.status === 404 || got?.error === "DEVICE_CODE_USED") ? 410 : 502, { error: "torbox" });
      key = got.data.access_token;
    }
    if (!key) return reply(400, { error: "key" });
    const me = await fetch(`${TORBOX}/user/me`, { headers: { authorization: "Bearer " + key }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const user = me && me.ok ? (await me.json().catch(() => null))?.data : null;
    if (!user || user.id == null) return reply(me && (me.status === 401 || me.status === 403) ? 401 : 502, { error: "key" });
    const account = await accountOf(user.id);
    const { data: rows, error } = await db.from("profiles").select(FIELDS).eq("account", account).order("created_at");
    if (error) return reply(500, { error: "db" });
    if (body.proof === true) return reply(200, { status: "ready", account }); // only proving which account a key is (forgotten PIN): no session
    if (isSession(body.old)) await db.from("sessions").delete().eq("account", account).eq("token_hash", await sessionHash(body.old)); // this device's previous session
    const session = await startSession(account, body.label);
    if (!session) return reply(500, { error: "db" });
    return reply(200, { status: "ready", key, account, session, profiles: rows });
  }

  // A TorBox source played through TorBox Stream: the film arrives as HLS the device can play whatever its codecs (TorBox Pro).
  if (body.action === "torbox-stream") {
    const ok = await allowed("tbs:" + who, 120);
    if (!ok) return reply(ok === null ? 500 : 429, { error: ok === null ? "db" : "wait" });
    const key = typeof body.key === "string" && /^[A-Za-z0-9._~-]{16,120}$/.test(body.key) ? body.key : "";
    const source = typeof body.url === "string" && body.url.length < 3000 ? torrentioSource(body.url) : null;
    if (!key || !source) return reply(400, { error: "source" });
    const hint = typeof body.file === "string" && body.file.length < 400 ? body.file : source.name;
    const wants = Array.isArray(body.audio) ? body.audio.filter((x: unknown) => x === "hr" || x === "en").slice(0, 2) : [];
    const made = await createStream(key, source.hash, hint, wants, body.height);
    return reply(made.status, made.body);
  }

  // One device's session: made at sign-in, found again by its hash. Keeps the 20 most recently used per account.
  async function startSession(account: string, device: unknown): Promise<string | null> {
    const session = newSession();
    const { error } = await db.from("sessions").insert({ account, token_hash: await sessionHash(session), device: deviceLabel(device) });
    if (error) { console.error("session", error.message); return null; }
    const { data: old } = await db.from("sessions").select("id").eq("account", account).order("last_seen", { ascending: false }).range(20, 200);
    if (old && old.length) await db.from("sessions").delete().in("id", old.map((r) => r.id));
    return session;
  }
  // The session's id; null only when there is no such session (a signed-out device), "" when the database did not answer.
  async function sessionOf(account: string, session: string): Promise<string | null> {
    const { data, error } = await db.from("sessions").select("id, last_seen").eq("account", account).eq("token_hash", await sessionHash(session)).maybeSingle();
    if (error) { console.error("session", error.message); return ""; }
    if (!data) return null;
    if (Date.now() - Date.parse(data.last_seen) > 3600_000) await db.from("sessions").update({ last_seen: new Date().toISOString() }).eq("id", data.id); // at most one write an hour
    return data.id;
  }

  // The profiles of a signed-in TorBox account.
  const acct = typeof body.account === "string" && /^tb:[0-9a-f]{32}$/.test(body.account) ? body.account : "";
  if (acct) {
    const me = isSession(body.session) ? await sessionOf(acct, body.session) : null;
    if (me === "") return reply(500, { error: "db" }); // never a 401: the app signs a device out on 401
    if (!me) return reply(401, { error: "session" });
    if (body.action === "sessions") {
      const { data: all, error } = await db.from("sessions").select("id, device, created_at, last_seen").eq("account", acct).order("last_seen", { ascending: false });
      return error ? reply(500, { error: "db" }) : reply(200, { sessions: (all || []).map((r) => ({ ...r, current: r.id === me })) });
    }
    if (body.action === "signout") { // another device, or this one when no target is given
      const target = typeof body.target === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(body.target) ? body.target : me;
      const { error } = await db.from("sessions").delete().eq("id", target).eq("account", acct);
      return error ? reply(500, { error: "db" }) : reply(200, { ok: true });
    }
    const rows = () => db.from("profiles"); // a query builder keeps its filters, so each query starts its own
    const avatar = Number.isInteger(body.avatar) && body.avatar >= 0 && body.avatar <= 31 ? body.avatar : 0;
    const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : {};
    const id = typeof body.id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(body.id) ? body.id : "";
    if (body.action === "list") {
      const { data: all, error } = await rows().select(FIELDS).eq("account", acct).order("created_at");
      return error ? reply(500, { error: "db" }) : reply(200, { profiles: all });
    }
    if (body.action === "create") {
      const { count, error: countError } = await rows().select("id", { count: "exact", head: true }).eq("account", acct);
      if (countError) return reply(500, { error: "db" });
      // A create whose answer was lost comes again with the same client tag: it gets the row already made instead of a second one.
      const client = typeof data.client === "string" && /^[\w:-]{4,60}$/.test(data.client) ? data.client : "";
      if (client) {
        const { data: made, error: madeError } = await rows().select(FIELDS).eq("account", acct).eq("data->>client", client).limit(1).maybeSingle();
        if (madeError) return reply(500, { error: "db" });
        if (made) return reply(200, made);
      }
      if ((count || 0) >= PER_ACCOUNT) return reply(429, { error: "full" });
      for (let attempt = 0; attempt < 8; attempt++) { // the code is no longer shown, but the table keeps one per profile, unique within the account
        const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
        const { data: row, error } = await rows().insert({ account: acct, code, avatar, data }).select(FIELDS).single();
        if (row) return reply(200, row);
        if (!error || error.code !== "23505") return reply(500, { error: "db" });
      }
      return reply(500, { error: "db" });
    }
    if (body.action === "push" || body.action === "pull" || body.action === "delete") {
      if (!id) return reply(400, { error: "id" });
      // A push names the save it was built on: over a newer one (another device saved since) it is refused, and the app merges first.
      const at = body.action === "push" && typeof body.at === "string" && body.at.length < 40 && !isNaN(Date.parse(body.at)) ? body.at : "";
      const { data: row, error } = body.action === "push"
        ? await (at ? rows().update({ avatar, data, updated_at: new Date().toISOString() }).eq("id", id).eq("account", acct).eq("updated_at", at) : rows().update({ avatar, data, updated_at: new Date().toISOString() }).eq("id", id).eq("account", acct)).select(FIELDS).maybeSingle()
        : body.action === "pull"
        ? await rows().select(FIELDS).eq("id", id).eq("account", acct).maybeSingle()
        : await rows().delete().eq("id", id).eq("account", acct).select("id").maybeSingle();
      if (error) return reply(500, { error: "db" });
      if (!row && at) {
        const { data: still, error: stillError } = await rows().select("id").eq("id", id).eq("account", acct).maybeSingle();
        if (stillError) return reply(500, { error: "db" });
        if (still) return reply(409, { error: "stale" });
      }
      return row ? reply(200, row) : reply(404, { error: "gone" });
    }
    return reply(400, { error: "action" });
  }

  // Profiles of app versions from before the TorBox sign-in: each unlocked by its own secret, moved by its six-digit code.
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
