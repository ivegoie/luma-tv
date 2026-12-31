// Film trailers from Apple TV: the studio's own cut as plain HLS, with no ads and no YouTube. Apple has them for most films it sells,
// and none for series. This is the API Apple's own web app uses, not a documented one.
// shortcut: the tokens below are the ones Apple's web app sends; if Apple changes them every lookup returns null and YouTube stays, swap them then.
const SEARCH = "https://uts-api.itunes.apple.com/uts/v2/search/incremental?sf=143441&locale=en-US&caller=wta&utscf=OjAAAAEAAAAAAAAAEAAAACMA&utsk=6e3013c6d6fae3c2::::::9318c17fb39d6b9c&v=34&pfm=desktop&q=";
const MOVIE = "https://tv.apple.com/api/uts/v3/movies/";
const QUERY = "?caller=web&locale=en-US&pfm=web&sf=143441&v=90&utscf=OjAAAAEAAAAAAAIAEAAAACMAKwAtAA..&utsk=6e3013c6d6fae3c2::::::235656c069bb0efb";

// deno-lint-ignore no-explicit-any
type Any = any;
const plain = (s: unknown) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
const yearOf = (ms: unknown) => new Date(Number(ms)).getUTCFullYear();

// The same title, a film, out within a year of TMDB's date: Apple's year is often the US release, a year after a festival premiere.
export function pickMovie(items: Any[], title: string, year: number): Any | null {
  return items.find((i) => i && i.type === "Movie" && typeof i.id === "string" && plain(i.title) === plain(title) && Math.abs(yearOf(i.releaseDate) - year) <= 1) || null;
}

// The trailer Apple plays on the film's page, else its first clip named a trailer. Only Apple's own player host is taken.
export function trailerUrl(detail: Any): string | null {
  const ok = (u: unknown) => typeof u === "string" && /^https:\/\/play-edge\.itunes\.apple\.com\//.test(u) ? u : null;
  const content = detail && detail.data && detail.data.content;
  const background = ok(content && content.backgroundVideo && content.backgroundVideo.assets && content.backgroundVideo.assets.hlsUrl);
  if (background) return background;
  for (const p of Object.values((detail && detail.data && detail.data.playables) || {}) as Any[]) {
    const clips = p && p.itunesMediaApiData && p.itunesMediaApiData.movieClips;
    const clip = Array.isArray(clips) ? clips.find((c: Any) => c && /trailer/i.test(String(c.title || "")) && ok(c.hlsUrl)) : null;
    if (clip) return clip.hlsUrl;
  }
  return null;
}

async function get(url: string): Promise<Any> {
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(`apple ${r.status}`);
  return r.json();
}

// Never throws: a film with no Apple trailer, or Apple not answering in time, keeps its YouTube trailers.
export async function appleTrailer(title: string, year: number): Promise<string | null> {
  if (!title || !year) return null;
  try {
    const found = await get(SEARCH + encodeURIComponent(title));
    const shelves = (found && found.data && found.data.canvas && found.data.canvas.shelves) || [];
    const hit = pickMovie(shelves.flatMap((s: Any) => (s && s.items) || []), title, year);
    return hit ? trailerUrl(await get(MOVIE + hit.id + QUERY)) : null;
  } catch (e) {
    console.log("apple", String(e));
    return null;
  }
}
