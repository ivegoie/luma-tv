// TorBox Stream (a Pro feature): TorBox turns a file it holds into HLS the browser can always play, whatever its codecs. The TorBox API
// sends no CORS headers, so the viewer's key comes through here for each film; it is used for these calls only and never stored.
const TORBOX = "https://api.torbox.app/v1/api";
const VIDEO = /\.(mkv|mp4|m4v|avi|webm|mov|ts|m2ts|wmv)$/i;
// TorBox's fixed resolution steps; it only ever scales down.
const STEPS = [144, 240, 360, 480, 720, 1080, 1440, 2160];
// The app speaks of a language in two letters; files label audio in ISO 639-2 or by name.
const SPOKEN: Record<string, string[]> = { hr: ["hr", "hrv", "cro", "scr", "croatian", "hrvatski"], en: ["en", "eng", "english"] };

type TorboxFile = { id: number; name?: string; short_name?: string; size?: number; mimetype?: string };
type Audio = { language?: string; language_full?: string; title?: string };

export function resolutionIndex(height: unknown): number | null {
  const h = Number(height);
  if (!Number.isFinite(h) || h <= 0 || h >= 2160) return null; // null: the original, untouched
  let at = 0;
  STEPS.forEach((s, i) => { if (s <= h) at = i; });
  return at;
}

// Torrentio names the file in its address and in behaviorHints.filename; TorBox's own file ids need not follow the torrent's order.
export function pickFile(files: TorboxFile[], hint: string): TorboxFile | null {
  const videos = files.filter((f) => VIDEO.test(f.short_name || f.name || "") || /^video\//.test(f.mimetype || ""));
  const want = hint.toLowerCase().split("/").pop() || "";
  const named = want ? videos.filter((f) => (f.short_name || f.name || "").toLowerCase().split("/").pop() === want) : [];
  if (named.length === 1) return named[0];
  if (named.length > 1) return null; // Season 1/01.mkv and Season 2/01.mkv: not guessed, the source plays directly
  // Without a name match, a season pack would play some other episode: only a lone real video is taken; otherwise the source plays directly.
  const real = videos.filter((f) => !/\bsample\b/i.test(f.short_name || f.name || ""));
  return real.length === 1 ? real[0] : null;
}

export function audioIndex(audios: Audio[], wants: string[]): number {
  for (const lang of wants) {
    const names = SPOKEN[lang] || [lang];
    const at = audios.findIndex((a) => [a.language, a.language_full, a.title].some((x) => names.includes(String(x || "").toLowerCase())));
    if (at >= 0) return at;
  }
  return 0;
}

// The address Torrentio gives for a TorBox source: .../resolve/torbox/<key>/<infoHash>/<cache info>/<file index>/<file name>.
export function torrentioSource(url: string): { hash: string; name: string } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const parts = u.pathname.split("/").map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  const at = parts.indexOf("torbox");
  if (parts[at - 1] !== "resolve") return null;
  const hash = parts.slice(at + 1).find((p) => /^[0-9a-f]{40}$/i.test(p));
  return hash ? { hash: hash.toLowerCase(), name: parts[parts.length - 1] || "" } : null;
}

type Reply = { status: number; body: Record<string, unknown> };

export async function createStream(key: string, hash: string, hint: string, wants: string[], height: unknown): Promise<Reply> {
  const auth = { authorization: "Bearer " + key };
  const form = new FormData();
  form.set("magnet", "magnet:?xt=urn:btih:" + hash);
  form.set("add_only_if_cached", "true");
  form.set("allow_zip", "false");
  form.set("details", "true");
  const added = await fetch(`${TORBOX}/torrents/createtorrent`, { method: "POST", headers: auth, body: form, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  const add = added ? await added.json().catch(() => null) : null;
  if (add?.error === "PLAN_RESTRICTED_FEATURE") return { status: 402, body: { error: "pro" } };
  if (added && (added.status === 401 || added.status === 403)) return { status: 401, body: { error: "key" } };
  let id = add?.success ? add.data?.torrent_id : null;
  let files: TorboxFile[] = add?.success ? add.data?.details?.files || [] : [];
  if (id == null && add && add.error !== "DOWNLOAD_NOT_CACHED") {
    // The spec documents no answer for a torrent already in the list (re-watching, or one Torrentio added): look for it there by hash.
    const list = await fetch(`${TORBOX}/torrents/mylist?limit=1000`, { headers: auth, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const mine = (list && list.ok ? (await list.json().catch(() => null))?.data : null) || [];
    const found = Array.isArray(mine) ? mine.find((t: { hash?: string }) => String(t.hash || "").toLowerCase() === hash) : null;
    if (found && found.download_present !== false) { id = found.id; files = found.files || []; }
  }
  if (id == null) return { status: 409, body: { error: "not-cached" } };
  if (!files.length) {
    const item = await fetch(`${TORBOX}/torrents/myitem?id=${encodeURIComponent(id)}`, { headers: auth, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    files = (item && item.ok ? (await item.json().catch(() => null))?.data?.files : null) || [];
  }
  const file = pickFile(files, hint);
  if (!file) return { status: 404, body: { error: "file" } };
  const res = resolutionIndex(height);
  const q = new URLSearchParams({ id: String(id), file_id: String(file.id), type: "torrent", chosen_audio_index: "0" });
  if (res != null) q.set("chosen_resolution_index", String(res));
  const made = await fetch(`${TORBOX}/stream/createstream?${q}`, { headers: auth, signal: AbortSignal.timeout(30_000) }).catch(() => null);
  const stream = made ? await made.json().catch(() => null) : null;
  if (stream?.error === "PLAN_RESTRICTED_FEATURE" || made?.status === 403) return { status: 402, body: { error: "pro" } };
  let data = stream?.success ? stream.data : null;
  if (!data || typeof data.hls_url !== "string") return { status: 502, body: { error: "stream" } };
  const audios: Audio[] = Array.isArray(data.metadata?.audios) ? data.metadata.audios : [];
  const pick = audioIndex(audios, wants);
  if (pick > 0) {
    const again = new URLSearchParams({ token: key, presigned_token: String(data.presigned_token || ""), chosen_audio_index: String(pick) });
    if (res != null) again.set("chosen_resolution_index", String(res));
    const other = await fetch(`${TORBOX}/stream/getstreamdata?${again}`, { headers: auth, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    const got = other && other.ok ? (await other.json().catch(() => null))?.data : null;
    if (got && typeof got.hls_url === "string") data = { ...data, hls_url: got.hls_url };
  }
  const intro = data.intro_information;
  return { status: 200, body: {
    url: data.hls_url,
    audio: pick,
    audios: audios.map((a) => String(a.language_full || a.language || a.title || "").slice(0, 40)),
    intro: intro && Number(intro.end_time) > 0 ? { start: Number(intro.start_time) || 0, end: Number(intro.end_time) } : null,
  } };
}
