import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { unzipSync } from "npm:fflate@0.8.2";
import { appleTrailer } from "./apple.ts";
import { fullMeta, type Kind, listItem, listQuery, manifest, route, tmdbType } from "./tmdb.ts";
import { API, download, fileRoute, isSubtitle, items, pick, SEARCH_LANGS, utf8, video } from "./titlovi.ts";

// LUMA's own catalogue: rows, search and title details from TMDB, in the shape the app reads. Public data only, so no sign-in.
// TMDB_TOKEN is a Supabase secret (TMDB "API Read Access Token"). TMDB ids are mapped to IMDb ids once and kept in tmdb_ids.
// Subtitles come from titlovi.com with the owner's account (TITLOVI_USERNAME, TITLOVI_PASSWORD); files are kept in the subtitles bucket.
const TOKEN = Deno.env.get("TMDB_TOKEN") || "", USER = Deno.env.get("TITLOVI_USERNAME") || "", PASS = Deno.env.get("TITLOVI_PASSWORD") || "";
const FILES = Deno.env.get("SUPABASE_URL") + "/functions/v1/catalog/file";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const HEADERS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Max-Age": "86400", "Content-Type": "application/json" };
const LANGS = ["en-US", "hr-HR"];

// Two caches: TMDB answers in this instance's memory, and finished catalogue answers in the catalog_cache table, which every
// instance and device shares, so a row or title one viewer opened comes to the next from the database instead of from TMDB.
const memory = new Map<string, { at: number; value: unknown }>();
async function tmdb(path: string, params: Record<string, string> = {}, life = 6 * 3600_000): Promise<any> {
  const url = "https://api.themoviedb.org/3" + path + "?" + new URLSearchParams(params);
  const hit = memory.get(url);
  if (hit && Date.now() - hit.at < life) return hit.value;
  const res = await fetch(url, { headers: { Authorization: "Bearer " + TOKEN, accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("tmdb " + res.status);
  const value = await res.json();
  if (memory.size > 3000) memory.clear();
  memory.set(url, { at: Date.now(), value });
  return value;
}

// IMDb ids for TMDB ids of one kind: memory, then the tmdb_ids table, then TMDB (8 at a time). Titles without one get "".
const known = new Map<string, string>();
async function imdbIds(kind: Kind, ids: number[]): Promise<Map<number, string>> {
  const t = tmdbType(kind), key = (id: number) => t + ":" + id, out = new Map<number, string>();
  let missing = ids.filter((id) => { const v = known.get(key(id)); if (v !== undefined) out.set(id, v); return v === undefined; });
  if (missing.length) {
    const { data } = await db.from("tmdb_ids").select("key, imdb").in("key", missing.map(key));
    for (const row of data || []) known.set(row.key, row.imdb);
    missing = missing.filter((id) => { const v = known.get(key(id)); if (v !== undefined) out.set(id, v); return v === undefined; });
  }
  const found: { key: string; imdb: string }[] = [];
  for (let i = 0; i < missing.length; i += 8) {
    await Promise.all(missing.slice(i, i + 8).map(async (id) => {
      const ext = await tmdb(`/${t}/${id}/external_ids`, {}, 30 * 86400_000).catch(() => undefined);
      if (ext === undefined) { (out as any).partial = true; return; } // TMDB did not answer: asked again next time
      const imdb = ext && typeof ext.imdb_id === "string" && /^tt\d+$/.test(ext.imdb_id) ? ext.imdb_id : "";
      out.set(id, imdb);
      if (imdb) { known.set(key(id), imdb); found.push({ key: key(id), imdb }); } // a title without one yet may get one later
    }));
  }
  if (found.length) await db.from("tmdb_ids").upsert(found);
  if (known.size > 20000) known.clear();
  return out;
}

async function catalog(kind: Kind, id: string, extra: Record<string, string>, lang: string) {
  const query = listQuery(kind, id, extra);
  if (!query) return [];
  const skip = Math.max(0, Math.min(10_000, Number(extra.skip) || 0)), first = Math.floor(skip / 20) + 1, pages = extra.search ? [1] : [first, first + 1];
  const results = (await Promise.all(pages.map((page) => tmdb(query.path, { ...query.params, language: lang, page: String(page) }, extra.search ? 3600_000 : 6 * 3600_000))))
    .flatMap((r) => r && Array.isArray(r.results) ? r.results : []).filter((x) => x && Number.isInteger(x.id) && x.poster_path && !x.adult);
  const ids = await imdbIds(kind, results.map((x) => x.id)), seen = new Set<string>();
  const metas = results.map((x) => listItem(kind, x, ids.get(x.id) || "")).filter((m) => m.id && !seen.has(m.id) && seen.add(m.id));
  if ((ids as any).partial) Object.defineProperty(metas, "partial", { value: true }); // not sent; only shortens how long the row is kept
  return metas;
}

async function meta(kind: Kind, id: string, lang: string) {
  const t = tmdbType(kind);
  let tmdbId: number | null = null, imdb = "";
  if (/^tt\d+$/.test(id)) {
    const found = await tmdb(`/find/${id}`, { external_source: "imdb_id" }, 30 * 86400_000);
    const hit = found && found[kind === "movie" ? "movie_results" : "tv_results"];
    if (Array.isArray(hit) && hit[0] && Number.isInteger(hit[0].id)) { tmdbId = hit[0].id; imdb = id; }
  } else if (/^tmdb:\d+$/.test(id)) tmdbId = Number(id.slice(5));
  if (tmdbId == null) return null;
  if (lang !== "en-US") { // the app asks other languages only for the description
    const d = await tmdb(`/${t}/${tmdbId}`, { language: lang });
    return d && { id: imdb || id, type: kind, name: String((kind === "movie" ? d.title : d.name) || ""), description: String(d.overview || "") };
  }
  const d = await tmdb(`/${t}/${tmdbId}`, { language: lang, append_to_response: "credits,videos,images,external_ids,recommendations", include_image_language: "en,null", include_video_language: "en,null" });
  if (!d) return null;
  imdb = imdb || (d.external_ids && /^tt\d+$/.test(d.external_ids.imdb_id || "") ? d.external_ids.imdb_id : "");
  if (!imdb) return null; // sources and saved progress are keyed by IMDb ids
  // Looked up alongside the rest, so it costs the film no extra wait; series have none at Apple.
  const apple = kind === "movie" ? appleTrailer(String(d.title || ""), Number(String(d.release_date || "").slice(0, 4))) : Promise.resolve(null);
  let episodes: any[] = [], parts: any[] = [];
  if (kind === "series") {
    const numbers = (Array.isArray(d.seasons) ? d.seasons : []).map((s: any) => s.season_number).filter(Number.isInteger).slice(0, 60);
    for (let i = 0; i < numbers.length; i += 20) { // TMDB answers at most 20 seasons in one request
      const chunk = numbers.slice(i, i + 20), r = await tmdb(`/tv/${tmdbId}`, { language: lang, append_to_response: chunk.map((n: number) => "season/" + n).join(",") });
      if (r) episodes = episodes.concat(chunk.map((n: number) => r["season/" + n]).filter(Boolean));
    }
  } else if (d.belongs_to_collection && Number.isInteger(d.belongs_to_collection.id)) {
    const c = await tmdb(`/collection/${d.belongs_to_collection.id}`, { language: lang }).catch(() => null);
    parts = c && Array.isArray(c.parts) ? c.parts.slice(0, 15) : [];
  }
  // TMDB's own "if you liked this", for Slično ovome and the picks after a film. IMDb ids come from tmdb_ids, so only new titles cost a lookup.
  const recs = (d.recommendations && Array.isArray(d.recommendations.results) ? d.recommendations.results : []).filter((x: any) => x && Number.isInteger(x.id) && x.poster_path && !x.adult).slice(0, 20);
  const recIds = recs.length ? await imdbIds(kind, recs.map((x: any) => x.id)).catch(() => new Map<number, string>()) : new Map<number, string>();
  const picks = recs.map((x: any) => listItem(kind, x, recIds.get(x.id) || "")).filter((m: any) => m.id && m.id !== imdb).slice(0, 12);
  return fullMeta(kind, d, imdb, episodes, parts, picks, await apple);
}

// Finished answers shared by every instance: a hit skips TMDB entirely. A failed read or write only means TMDB is asked.
async function cached<T>(key: string, life: number, make: () => Promise<T>): Promise<T> {
  const { data } = await db.from("catalog_cache").select("body").eq("key", key).gt("until", new Date().toISOString()).maybeSingle();
  if (data) return data.body as T;
  const body = await make();
  if (body != null && !(Array.isArray(body) && !body.length)) { // an empty row or a missing title is asked again next time
    if ((body as any).partial) life = Math.min(life, 600); // some titles missing only because TMDB did not answer: kept 10 minutes
    const write = db.from("catalog_cache").upsert({ key, body, until: new Date(Date.now() + life * 1000).toISOString() }).then(async () => {
      if (Math.random() < 0.02) await db.from("catalog_cache").delete().lt("until", new Date().toISOString()); // now and then, drop what expired
    });
    // deno-lint-ignore no-explicit-any
    const runtime = (globalThis as any).EdgeRuntime;
    if (runtime) runtime.waitUntil(write); else await write; // the answer goes out first; the write finishes after it
  }
  return body;
}

let login: { token: string; user: string; until: number } | null = null;
async function titloviLogin(fresh: boolean) {
  if (!fresh && login && login.until > Date.now() + 60_000) return login;
  const res = await fetch(API + "/gettoken?" + new URLSearchParams({ username: USER, password: PASS, json: "true" }), { method: "POST", signal: AbortSignal.timeout(10_000) });
  const j = res.ok ? await res.json() : null;
  if (!j || typeof j.Token !== "string") throw new Error("titlovi login " + res.status);
  return login = { token: j.Token, user: String(j.UserId), until: Date.parse(j.ExpirationDate) || Date.now() + 3600_000 };
}
async function titloviPage(params: Record<string, string>): Promise<any> {
  for (let attempt = 0; attempt < 2; attempt++) { // a refused token is renewed once
    const l = await titloviLogin(attempt > 0);
    const res = await fetch(API + "/search?" + new URLSearchParams({ ...params, token: l.token, userid: l.user, json: "true" }), { signal: AbortSignal.timeout(10_000) });
    if (res.status === 401 && !attempt) continue;
    if (!res.ok) throw new Error("titlovi search " + res.status);
    return res.json();
  }
}

const found = new Map<string, { at: number; value: unknown[] }>();
async function subtitles(kind: Kind, id: string) {
  const v = video(id);
  if (!v || !USER || !PASS) return [];
  const hit = found.get(id);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.value;
  const ref = await tmdb(`/find/${v.imdb}`, { external_source: "imdb_id" }, 30 * 86400_000);
  const title = ref && (ref[kind === "movie" ? "movie_results" : "tv_results"] || [])[0];
  const query = title && String(title.title || title.name || "");
  if (!query) return [];
  const params: Record<string, string> = { query, lang: SEARCH_LANGS, imdbID: v.imdb };
  if (v.season != null) params.season = String(v.season);
  let results: any[] = [];
  for (let page = 1, pages = 1; page <= Math.min(3, pages); page++) {
    const j = await titloviPage(page > 1 ? { ...params, pg: String(page) } : params);
    results = results.concat(j && Array.isArray(j.SubtitleResults) ? j.SubtitleResults : []);
    pages = j && Number(j.PagesAvailable) || 1;
  }
  const value = items(results, v, FILES);
  if (found.size > 2000) found.clear();
  found.set(id, { at: Date.now(), value });
  return value;
}

// shortcut: any numeric id makes this server download from titlovi.com, and an archive without the asked episode is downloaded again each time; add a limit if it is misused
// One subtitle file, unpacked from titlovi.com's ZIP and kept, so each is downloaded once. null: there is no usable file in it.
async function subtitleFile(f: { type: number; id: number; season?: number; episode?: number }): Promise<Uint8Array | null> {
  const path = `titlovi/${f.type}_${f.id}${f.season != null ? `_${f.season}_${f.episode}` : ""}.srt`, files = db.storage.from("subtitles");
  const { data: kept } = await files.download(path);
  if (kept) { const bytes = new Uint8Array(await kept.arrayBuffer()); if (isSubtitle(bytes)) return bytes; }
  const res = await fetch(download(f.type, f.id), { headers: { "User-Agent": "Mozilla/5.0", Referer: "https://titlovi.com/" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error("titlovi download " + res.status);
  const raw = new Uint8Array(await res.arrayBuffer());
  if (raw.byteLength > 5_000_000) return null;
  let text: Uint8Array | null = raw;
  if (raw[0] === 0x50 && raw[1] === 0x4b) {
    const all = unzipSync(raw, { filter: (entry) => entry.originalSize < 3_000_000 }), name = pick(Object.keys(all), f.season, f.episode);
    text = name ? all[name] : null;
  } else if (raw[0] === 0x52 && raw[1] === 0x61 && raw[2] === 0x72) text = null; // shortcut: RAR archives are skipped; add a RAR reader if titles go missing because of it
  if (!text || !isSubtitle(text)) return null;
  text = utf8(text);
  await files.upload(path, text, { upsert: true, contentType: "text/plain" }).catch(() => null);
  return text;
}

// Shared learning: devices report whether a source or subtitle worked for a title (ok/bad), and read the tally before choosing.
// Nothing about the viewer is stored. A device class (@tv/@web) is part of a source's key, since a file one decodes the other may not.
const TITLE = /^tt\d{1,10}(:\d{1,4}:\d{1,5})?$/, ITEM = /^[\w.:@\/-]{1,220}$/;
const sent = new Map<string, number[]>();
// shortcut: the address as the proxy reports it (not verified which header Supabase fills from the connection itself)
const caller = (req: Request) => req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "?";
async function reporter(req: Request): Promise<string> { // a short hash: one reporter counts once per source, and no address is kept
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("chillduck-health:" + caller(req))));
  return Array.from(d.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}
function tooMany(req: Request): boolean { // shortcut: per-instance memory only, move to a table if reports get abused
  const who = caller(req), now = Date.now(), list = (sent.get(who) || []).filter((t) => now - t < 3600_000);
  list.push(now); sent.set(who, list); if (sent.size > 5000) sent.clear();
  return list.length > 120;
}
async function report(req: Request): Promise<number> {
  let b: any; try { b = JSON.parse((await req.text()).slice(0, 2000)); } catch { return 400; }
  if (!b || !["source", "subtitle"].includes(b.kind) || !TITLE.test(b.title || "") || !ITEM.test(b.item || "") || !["ok", "bad"].includes(b.result)) return 400;
  if (tooMany(req)) return 429;
  const { error } = await db.rpc("health_report", { p_kind: b.kind, p_title: b.title, p_item: b.item, p_ok: b.result === "ok", p_who: await reporter(req) });
  if (error) { console.error("health", error.message); return 502; }
  return 204;
}
// What shared learning has set aside lately (the rule the app uses: 2+ failures, more than twice the plays, within 14 days), for Dijagnostika.
async function flagged() {
  const since = new Date(Date.now() - 14 * 86400_000).toISOString();
  const { data, error } = await db.from("source_health").select("title, kind, item, ok, bad, last_bad").gte("bad", 2).gte("last_bad", since).order("last_bad", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return (data || []).filter((r) => r.bad > r.ok * 2).slice(0, 40).map((r) => ({ title: r.title, kind: r.kind, item: r.item, ok: r.ok, bad: r.bad, lastBad: Date.parse(r.last_bad) }));
}
// Taking a mark away: only an account listed in health_admins, signed in on this device (its session is in the sessions table,
// which the profiles function fills at TorBox sign-in; only the session's SHA-256 is kept there).
async function sessionHash(session: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session))), (x) => x.toString(16).padStart(2, "0")).join("");
}
async function reset(req: Request): Promise<number> {
  let b: any; try { b = JSON.parse((await req.text()).slice(0, 2000)); } catch { return 400; }
  if (!b || typeof b.account !== "string" || typeof b.session !== "string" || !/^tb:[a-f0-9]{32}$/.test(b.account) || !["source", "subtitle"].includes(b.kind) || !TITLE.test(b.title || "") || !ITEM.test(b.item || "")) return 400;
  if (tooMany(req)) return 429;
  if (!/^s1\.[0-9a-f]{64}$/.test(b.session)) return 401;
  const { data: signed } = await db.from("sessions").select("id").eq("account", b.account).eq("token_hash", await sessionHash(b.session)).maybeSingle();
  if (!signed) return 401;
  const { data: admin } = await db.from("health_admins").select("account").eq("account", b.account).maybeSingle();
  if (!admin) return 403;
  const { error } = await db.from("source_health").delete().eq("title", b.title).eq("kind", b.kind).eq("item", b.item);
  if (error) { console.error("health reset", error.message); return 502; }
  return 204;
}
async function tally(title: string) {
  const { data, error } = await db.from("source_health").select("kind, item, ok, bad, last_bad").eq("title", title).limit(500);
  if (error) throw new Error(error.message);
  const out: Record<string, Record<string, { ok: number; bad: number; lastBad: number }>> = { source: {}, subtitle: {} };
  for (const row of data || []) out[row.kind][row.item] = { ok: row.ok, bad: row.bad, lastBad: row.last_bad ? Date.parse(row.last_bad) : 0 };
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: HEADERS });
  const reply = (status: number, body: unknown, life = 0) => new Response(JSON.stringify(body), { status, headers: life ? { ...HEADERS, "Cache-Control": `public, max-age=${life}` } : HEADERS });
  const url = new URL(req.url), path = url.pathname.replace(/^(\/functions\/v1)?\/catalog(?=\/)/, "");
  if (req.method === "POST" && path === "/health") return new Response(null, { status: await report(req), headers: HEADERS });
  if (req.method === "POST" && path === "/health/reset") return new Response(null, { status: await reset(req), headers: HEADERS });
  if (req.method !== "GET") return reply(405, { error: "method" });
  if (path === "/health/flagged.json") {
    try { return reply(200, { items: await flagged() }); } catch (e) { console.error("health", String(e)); return reply(200, { items: [] }); }
  }
  const health = /^\/health\/([^/]+)\.json$/.exec(path);
  if (health) {
    let title = "";
    try { title = decodeURIComponent(health[1]); } catch { /* broken escape: answered below as a bad title */ }
    if (!TITLE.test(title)) return reply(400, { error: "title" });
    try { return reply(200, await tally(title), 300); } catch (e) { console.error("health", String(e)); return reply(200, { source: {}, subtitle: {} }); }
  }
  const lang = LANGS.includes(url.searchParams.get("lang") || "") ? url.searchParams.get("lang")! : "en-US";
  if (path === "/manifest.json") return reply(200, manifest(), 86400);
  const f = fileRoute(path);
  if (f) {
    try {
      const text = await subtitleFile(f);
      return text ? new Response(text, { headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=2592000" } }) : reply(404, { error: "no-file" });
    } catch (error) { console.error("subtitle file", String(error)); return reply(502, { error: "titlovi" }); }
  }
  const r = route(path);
  if (!r) return reply(404, { error: "not-found" });
  if (!TOKEN) return reply(503, { error: "tmdb-token-missing" });
  try {
    if (r.resource === "subtitles") { // a titlovi.com failure is answered empty but not cached, so the next play asks again
      try { return reply(200, { subtitles: await cached(`/subtitles/${r.kind}/${r.id}?subs`, 86400, () => subtitles(r.kind, r.id)) }, 3600); } catch (e) { console.error("titlovi", String(e)); return reply(200, { subtitles: [] }); }
    }
    // How long an answer is served from catalog_cache before TMDB is asked again: rows and searches a day, a film a month
    // (its details hardly change), a series two days (new episodes).
    const key = `${path}?${lang}`, day = 86400;
    if (r.resource === "catalog") { // an empty row is not kept by browsers either, so it is asked again
      const metas = await cached(key, day, () => catalog(r.kind, r.id, r.extra, lang));
      return reply(200, { metas }, !metas.length ? 0 : (metas as any).partial ? 600 : day);
    }
    const life = r.kind === "movie" ? 30 * day : 2 * day, m = await cached(key, life, () => meta(r.kind, r.id, lang));
    return m ? reply(200, { meta: m }, life) : reply(404, { error: "not-found" });
  } catch (error) {
    console.error("catalog", String(error));
    return reply(502, { error: "tmdb" });
  }
});
