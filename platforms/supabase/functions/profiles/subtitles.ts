import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { type Cue, chunks, parseCues, toVTT } from "./subtitle-format.ts";

// Croatian subtitles for a title no addon has them for. The TV picks the subtitle that best fits the file it plays and sends
// its address; this translates the text of each cue with Claude and keeps the source times, so the result fits the same file.
// The work runs in the background in parts of 150 cues, each saved as it finishes, so a run cut off by the time limit is picked
// up by the next request instead of starting over. A finished subtitle is kept, so every title is paid for once.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const BUCKET = "subtitles";
const SOURCE = Deno.env.get("SUPABASE_URL") + "/functions/v1/catalog/file/"; // titlovi.com files through the catalogue function; add a prefix when another source should be translated
const PART = 150;
const PARALLEL = 4;
const LEASE = 90_000; // a run that has not reported for this long has stopped (time limit or crash) and the next request restarts it
const PER_ACCOUNT_DAY = 8, ALL_DAY = 40; // new translations a day; finished ones cost nothing to fetch again
const MAX_SOURCE = 2_000_000;

// Loaded on the first translation only, so the rest of this function (profiles, remote, quiz) never depends on it.
// deno-lint-ignore no-explicit-any
let claude: Promise<any> | null = null;
const client = () => claude ??= import("npm:@anthropic-ai/sdk@1.22.0").then((m) => new m.default()); // ANTHROPIC_API_KEY, a Supabase secret

const SYSTEM = `You translate film and TV subtitles into Croatian (hrvatski standardni jezik, latinica).
You receive numbered subtitle lines from one part of a film. Translate each line on its own, keeping its number.
- Keep the meaning, tone and register. Swearing stays swearing; do not soften or censor anything.
- Keep names of people and places as they are. Use Croatian conventions for titles of address and numbers.
- Keep it short enough to read while it is on screen: at most two lines, the line break where the source has one.
- A line that continues in the next one may end mid-sentence; keep that flow rather than closing the sentence.
- If the source is Serbian or Bosnian, write proper Croatian (ijekavica, Croatian vocabulary), not a copy.
Return every number exactly once.`;

const SCHEMA = {
  type: "object",
  properties: { lines: { type: "array", items: { type: "object", properties: { i: { type: "integer" }, text: { type: "string" } }, required: ["i", "text"], additionalProperties: false } } },
  required: ["lines"],
  additionalProperties: false,
};

type Job = { total: number; at: number; title: string; lang: string };

async function sha(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 20);
}

// Translated texts for one part, in order; a line the model did not return is left undefined (toVTT keeps the source text there).
async function translate(cues: Cue[], job: Job, retry = true): Promise<(string | undefined)[]> {
  const response = await (await client()).beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // a part declined by a safety check is re-run on a fallback model instead of staying untranslated
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: JSON.stringify({ title: job.title, source_language: job.lang, lines: cues.map((c, i) => ({ i, text: c.text })) }) }],
  // deno-lint-ignore no-explicit-any
  } as any);
  const out: (string | undefined)[] = new Array(cues.length);
  if (response.stop_reason !== "refusal") {
    // deno-lint-ignore no-explicit-any
    const text = (response.content as any[]).filter((b) => b.type === "text").map((b) => b.text).join("");
    try {
      for (const line of JSON.parse(text).lines || []) {
        if (Number.isInteger(line.i) && line.i >= 0 && line.i < cues.length && typeof line.text === "string") out[line.i] = line.text;
      }
    } catch { /* cut off mid-answer: handled below like missing lines */ }
  }
  const missing = out.filter((t) => t === undefined).length;
  if (missing && retry && cues.length > 20) { // a long answer that ran short or broke: halve the part and try once more
    const half = Math.ceil(cues.length / 2);
    const [a, b] = await Promise.all([translate(cues.slice(0, half), job, false), translate(cues.slice(half), job, false)]);
    return a.concat(b).map((t, i) => out[i] ?? t);
  }
  return out;
}

export async function subtitle(db: SupabaseClient, account: string, body: Record<string, unknown>): Promise<[number, unknown]> {
  const video = typeof body.video === "string" ? body.video : "";
  if (!/^tt\d{1,10}(:\d{1,4}:\d{1,5})?$/.test(video)) return [400, { error: "video" }];
  // The TV sends candidates best first; the first from a host this server fetches from is the one translated.
  let src: URL | null = null, lang = "";
  for (const s of Array.isArray(body.sources) ? body.sources.slice(0, 8) : []) {
    try { const u = new URL(String(s && s.url)); if (u.protocol === "https:" && u.href.startsWith(SOURCE) && !u.search && !u.pathname.includes("..")) { src = u; lang = String(s.lang || "").slice(0, 30); break; } } catch { /* next */ }
  }
  if (!src) return [400, { error: "src" }];
  const title = String(body.title || "").slice(0, 200);

  const files = db.storage.from(BUCKET);
  // "2:" retired the keys made before the trailer check (one translation of a trailer subtitle, left in the bucket unused).
  const key = `${video.replace(/:/g, "_")}/${await sha("2:" + src.href)}`;
  const ready = async (): Promise<[number, unknown]> => {
    const { data, error } = await files.createSignedUrl(`${key}.vtt`, 24 * 3600);
    return error || !data ? [500, { error: "storage" }] : [200, { status: "ready", url: data.signedUrl }];
  };
  const read = async (path: string) => {
    const { data } = await files.download(path);
    return data ? JSON.parse(await data.text()) : null;
  };
  const write = (path: string, value: unknown, type = "application/json") =>
    files.upload(path, typeof value === "string" ? value : JSON.stringify(value), { upsert: true, contentType: type });

  const [folder, name] = key.split("/");
  const { data: done } = await files.list(folder, { search: name + ".vtt" });
  if (done && done.some((f) => f.name === name + ".vtt")) return ready();

  let job: Job | null = await read(`${key}/job.json`);
  if (!job) {
    // A second request while the first is still fetching the source (a reopened player, another TV) waits instead of paying again.
    const lock = await read(`${key}/lock.json`).catch(() => null);
    if (lock && Date.now() - Number(lock.at) < 60_000) return [200, { status: "working", done: 0, total: 1 }];
    if (!(await db.storage.getBucket(BUCKET)).data) await db.storage.createBucket(BUCKET, { public: false });
    await write(`${key}/lock.json`, { at: Date.now() });
    const day = new Date().toISOString().slice(0, 10);
    const { data: today } = await files.list(`log/${day}`, { limit: 1000 });
    if ((today || []).length >= ALL_DAY || (today || []).filter((f) => f.name.startsWith(account + "__")).length >= PER_ACCOUNT_DAY) return [429, { error: "limit" }];
    const res = await fetch(src.href, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return [502, { error: "source" }];
    const raw = await res.arrayBuffer();
    if (raw.byteLength > MAX_SOURCE) return [413, { error: "source-size" }];
    const cues = parseCues(new TextDecoder("utf-8").decode(raw));
    if (cues.length < 20) return [422, { error: "source-empty" }];
    // A source that stops within 15 minutes is a trailer's subtitle, not the film's or an episode's.
    if (Math.max(...cues.map((c) => c.end)) < 15 * 60) return [422, { error: "source-short" }];
    job = { total: Math.ceil(cues.length / PART), at: 0, title, lang };
    await write(`${key}/source.json`, cues);
    await write(`log/${day}/${account}__${key.replace("/", "_")}`, "");
  }

  const { data: listed } = await files.list(key, { limit: 1000 });
  const have = new Set((listed || []).map((f) => f.name).filter((n) => /^part-\d+\.json$/.test(n)));
  const missing = [...Array(job.total).keys()].filter((n) => !have.has(`part-${n}.json`));
  if (!missing.length) {
    const cues: Cue[] = await read(`${key}/source.json`);
    const texts: (string | undefined)[] = new Array(cues.length);
    for (let n = 0; n < job.total; n++) ((await read(`${key}/part-${n}.json`)) || []).forEach((t: string | null, j: number) => { texts[n * PART + j] = t ?? undefined; });
    await write(`${key}.vtt`, toVTT(cues, texts), "text/vtt");
    return ready();
  }
  if (Date.now() - job.at > LEASE) {
    const running: Job = { ...job, at: Date.now() };
    await write(`${key}/job.json`, running);
    EdgeRuntime.waitUntil((async () => {
      const alive = setInterval(() => write(`${key}/job.json`, { ...running, at: Date.now() }), 20_000); // parts can take longer than the lease
      try {
        const cues: Cue[] = await read(`${key}/source.json`);
        const parts = chunks(cues, PART), queue = missing.slice();
        await Promise.all(Array.from({ length: PARALLEL }, async () => {
          for (let n = queue.shift(); n !== undefined; n = queue.shift()) {
            const texts = await translate(parts[n], running).catch((error) => { console.error("subtitle part", key, n, String(error)); return null; });
            if (!texts) continue; // left missing; the next request after the lease starts it again
            await write(`${key}/part-${n}.json`, texts);
          }
        }));
      } finally { clearInterval(alive); }
    })());
  }
  return [200, { status: "working", done: job.total - missing.length, total: job.total }];
}
