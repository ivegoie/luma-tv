// Subtitles from titlovi.com, through the API its Kodi add-on uses (https://kodi.titlovi.com/api/subtitles): a search signed in
// with the owner's account (TITLOVI_USERNAME / TITLOVI_PASSWORD secrets), files downloaded from titlovi.com/download as a ZIP.
// Pure functions here; index.ts does the fetching.

export const API = "https://kodi.titlovi.com/api/subtitles";
export const download = (type: number, id: number) => `https://titlovi.com/download/?type=${type}&mediaid=${id}`;
// Croatian first; the neighbours are close enough to read, and English is what a Croatian translation is made from.
export const LANGS: Record<string, string> = { Hrvatski: "hrv", Bosanski: "bos", Srpski: "srp", English: "eng" };
export const SEARCH_LANGS = Object.keys(LANGS).join("|");

// deno-lint-ignore no-explicit-any
type Any = any;

// "tt0903747:1:2" → its parts; null for anything else.
export function video(id: string): { imdb: string; season?: number; episode?: number } | null {
  const m = /^(tt\d{1,10})(?::(\d{1,4}):(\d{1,5}))?$/.exec(id);
  return m ? { imdb: m[1], season: m[2] ? Number(m[2]) : undefined, episode: m[3] ? Number(m[3]) : undefined } : null;
}

// Search results → subtitle entries the app reads. base: the address of this function's file route.
// A season pack (Episode 0) is kept for an episode and its file route picks that episode out of the archive.
export function items(results: Any[], v: { imdb: string; season?: number; episode?: number }, base: string) {
  const out: Any[] = [], seen = new Set<string>();
  for (const r of Array.isArray(results) ? results : []) {
    if (!r || !Number.isInteger(r.Id) || !Number.isInteger(r.Type) || !(r.Lang in LANGS)) continue;
    if (v.season != null && Number(r.Season) !== v.season) continue;
    const pack = v.episode != null && Number(r.Episode) === 0;
    if (v.episode != null && !pack && Number(r.Episode) !== v.episode) continue;
    const key = r.Type + ":" + r.Id;
    if (seen.has(key)) continue;
    seen.add(key);
    const release = String(r.Release || "").trim().slice(0, 300);
    out.push({
      id: "titlovi-" + r.Id, lang: LANGS[r.Lang], label: "Titlovi.com" + (release ? " · " + release : ""), releaseName: release,
      season: v.season, episode: pack ? undefined : v.episode,
      url: `${base}/${r.Type}/${r.Id}` + (pack ? `/${v.season}/${v.episode}` : "") + ".srt",
    });
  }
  return out;
}

// The subtitle file inside an archive: for an episode the one named after it (S01E02, 1x02), otherwise the first .srt.
export function pick(names: string[], season?: number, episode?: number): string | null {
  const subs = names.filter((n) => /\.(srt|sub|txt)$/i.test(n) && !/(^|\/)__MACOSX\//.test(n));
  if (!subs.length) return null;
  if (season != null && episode != null) {
    const s = String(season), e = String(episode), mark = new RegExp(`(^|[^0-9])(s0?${s}[ ._-]*e0?${e}|0?${s}x0?${e})([^0-9]|$)`, "i");
    const hits = subs.filter((n) => mark.test(n.split("/").pop() || ""));
    return hits.find((n) => /\.srt$/i.test(n)) || hits[0] || null; // .srt first: a MicroDVD .sub has no cue times and is refused
  }
  return subs.find((n) => /\.srt$/i.test(n)) || subs[0];
}

// A real subtitle has cue times; titlovi.com answers a bad request with a short text ("Wrong parameters.").
// Its placeholder for unsupported clients is a real but tiny file ("Koristiš plugin koji nije podržan"): refused too.
export const isSubtitle = (bytes: Uint8Array) => {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 65536));
  return bytes.byteLength >= 1024 && head.includes("-->") && !/titlovi_titl_plugin_message|kodi\.titlovi\.com/i.test(head);
};

// The text as UTF-8 without a BOM: titlovi.com files are often Windows-1250 (č, ć, š, ž, đ).
export function utf8(bytes: Uint8Array): Uint8Array {
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1250").decode(bytes); }
  return new TextEncoder().encode(text.replace(/^\uFEFF/, ""));
}

// File route: "/file/1/12345.srt" or, for an episode out of a season pack, "/file/1/12345/2/7.srt".
export function fileRoute(path: string): { type: number; id: number; season?: number; episode?: number } | null {
  const m = /^\/file\/(\d{1,2})\/(\d{1,9})(?:\/(\d{1,4})\/(\d{1,5}))?\.srt$/.exec(path);
  return m ? { type: Number(m[1]), id: Number(m[2]), season: m[3] ? Number(m[3]) : undefined, episode: m[4] ? Number(m[4]) : undefined } : null;
}
