// Turns TMDB answers into the catalogue entries the app reads (id, name, poster, videos…), keyed by IMDb ids so the app's saved
// lists, progress and TorBox sources keep working. Pure functions: index.ts does the fetching.

export const IMG = "https://image.tmdb.org/t/p/";
export type Kind = "movie" | "series";
// deno-lint-ignore no-explicit-any
type Any = any;

const MOVIE_GENRES: Record<number, string> = { 28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History", 27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance", 878: "Science Fiction", 10770: "TV Movie", 53: "Thriller", 10752: "War", 37: "Western" };
const TV_GENRES: Record<number, string> = { 10759: "Action & Adventure", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary", 18: "Drama", 10751: "Family", 10762: "Kids", 9648: "Mystery", 10763: "News", 10764: "Reality", 10765: "Sci-Fi & Fantasy", 10766: "Soap", 10767: "Talk", 10768: "War & Politics", 37: "Western" };

export const tmdbType = (kind: Kind) => kind === "movie" ? "movie" : "tv";
const genreTable = (kind: Kind) => kind === "movie" ? MOVIE_GENRES : TV_GENRES;
export const genreNames = (kind: Kind) => Object.values(genreTable(kind));
export function genreId(kind: Kind, name: string): number | null {
  const hit = Object.entries(genreTable(kind)).find(([, n]) => n === name);
  return hit ? Number(hit[0]) : null;
}

const image = (path: unknown, size: string) => typeof path === "string" && /^\/[\w.-]+$/.test(path) ? IMG + size + path : undefined;
const year = (date: unknown) => typeof date === "string" && /^\d{4}/.test(date) ? date.slice(0, 4) : "";
const iso = (date: unknown) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date + "T00:00:00.000Z" : undefined;
const rating = (v: unknown) => typeof v === "number" && v > 0 ? v.toFixed(1) : "";

export function manifest(now = new Date()) {
  const years: string[] = [];
  for (let y = now.getUTCFullYear(); y >= 1920; y--) years.push(String(y));
  const list = (kind: Kind) => [
    { type: kind, id: "top", name: "Popular", extra: [{ name: "genre", options: genreNames(kind) }, { name: "search" }, { name: "skip" }], extraSupported: ["search", "genre", "skip"] },
    { type: kind, id: "year", name: "New", extra: [{ name: "genre", options: years, isRequired: true }, { name: "skip" }], extraSupported: ["genre", "skip"], extraRequired: ["genre"] },
    { type: kind, id: "imdbRating", name: "Featured", extra: [{ name: "genre", options: genreNames(kind) }, { name: "skip" }], extraSupported: ["genre", "skip"] },
    { type: kind, id: "week", name: "Trending this week", extra: [{ name: "skip" }], extraSupported: ["skip"] },
    ...(kind === "movie" ? [{ type: kind, id: "upcoming", name: "Coming to cinemas", extra: [{ name: "skip" }], extraSupported: ["skip"] }] : []),
  ];
  return {
    id: "luma.catalog", version: "1.0.0", name: "ChillDuck", description: "Films and series from TMDB, subtitles from titlovi.com",
    resources: ["catalog", "meta", "subtitles"], types: ["movie", "series"], idPrefixes: ["tt", "tmdb:"],
    catalogs: [...list("movie"), ...list("series")],
  };
}

// The TMDB list query for one catalogue page. null: this catalogue or genre does not exist.
export function listQuery(kind: Kind, id: string, extra: Record<string, string>): { path: string; params: Record<string, string> } | null {
  const t = tmdbType(kind), dated = kind === "movie" ? "primary_release_date" : "first_air_date";
  if (extra.search) return id === "top" ? { path: `/search/${t}`, params: { query: extra.search.slice(0, 100), include_adult: "false" } } : null;
  if (id === "week") return { path: `/trending/${t}/week`, params: {} }; // what people watch this week, films or series
  if (id === "upcoming") { // films in cinemas in the next four months; no sources yet, so the app offers a reminder instead of play
    if (kind !== "movie") return null;
    const day = (d: number) => new Date(Date.now() + d * 86400_000).toISOString().slice(0, 10);
    return { path: "/discover/movie", params: { include_adult: "false", "primary_release_date.gte": day(1), "primary_release_date.lte": day(120), with_release_type: "2|3", sort_by: "popularity.desc" } };
  }
  const params: Record<string, string> = { include_adult: "false", "include_video": "false", [`${dated}.lte`]: new Date().toISOString().slice(0, 10) };
  if (id === "year") {
    if (!/^\d{4}$/.test(extra.genre || "")) return null;
    params[kind === "movie" ? "primary_release_year" : "first_air_date_year"] = extra.genre;
    return { path: `/discover/${t}`, params: { ...params, sort_by: "popularity.desc", "vote_count.gte": "5" } };
  }
  if (extra.genre) {
    const g = genreId(kind, extra.genre);
    if (g == null) return null;
    params.with_genres = String(g);
  }
  if (id === "top") return { path: `/discover/${t}`, params: { ...params, sort_by: "popularity.desc", "vote_count.gte": "20" } };
  if (id === "imdbRating") return { path: `/discover/${t}`, params: { ...params, sort_by: "vote_average.desc", "vote_count.gte": kind === "movie" ? "1000" : "300" } };
  return null;
}

// One row entry. imdb is the IMDb id found for this TMDB id; entries without one are left out by the caller.
export function listItem(kind: Kind, x: Any, imdb: string) {
  const genres = (Array.isArray(x.genre_ids) ? x.genre_ids : []).map((g: number) => genreTable(kind)[g]).filter(Boolean);
  const date = kind === "movie" ? x.release_date : x.first_air_date;
  return {
    id: imdb, type: kind, name: String((kind === "movie" ? x.title : x.name) || ""), poster: image(x.poster_path, "w500"), background: image(x.backdrop_path, "w1280"),
    description: String(x.overview || ""), releaseInfo: year(date), released: iso(date), imdbRating: rating(x.vote_average), genres,
    originalTitle: String((kind === "movie" ? x.original_title : x.original_name) || ""), original_language: String(x.original_language || ""),
  };
}

function trailers(d: Any) {
  const list = (d.videos && Array.isArray(d.videos.results) ? d.videos.results : []).filter((v: Any) => v && v.site === "YouTube" && typeof v.key === "string" && /^[\w-]{11}$/.test(v.key));
  list.sort((a: Any, b: Any) => Number(b.type === "Trailer") - Number(a.type === "Trailer") || Number(!!b.official) - Number(!!a.official));
  return list.filter((v: Any) => v.type === "Trailer" || v.type === "Teaser").slice(0, 4);
}

// The full entry. episodes: TMDB seasons with their episodes (series only); parts: the other films of its collection;
// picks: TMDB's own recommendations for it, already as row entries (listItem) with IMDb ids.
export function fullMeta(kind: Kind, d: Any, imdb: string, episodes: Any[] = [], parts: Any[] = [], picks: Any[] = [], apple: string | null = null) {
  const date = kind === "movie" ? d.release_date : d.first_air_date;
  const ended = kind === "series" && /^(Ended|Canceled)$/.test(String(d.status || ""));
  const credits = d.credits || {}, cast = (Array.isArray(credits.cast) ? credits.cast : []).slice(0, 20), crew = Array.isArray(credits.crew) ? credits.crew : [];
  const logos = d.images && Array.isArray(d.images.logos) ? d.images.logos : [];
  const logo = logos.find((l: Any) => l.iso_639_1 === "en") || logos.find((l: Any) => !l.iso_639_1);
  const runtime = kind === "movie" ? d.runtime : Array.isArray(d.episode_run_time) ? d.episode_run_time[0] : 0;
  const tube = trailers(d), name = String((kind === "movie" ? d.title : d.name) || "");
  const videos = kind === "series" ? episodes.flatMap((season: Any) => (Array.isArray(season && season.episodes) ? season.episodes : []).map((e: Any) => ({
    id: `${imdb}:${e.season_number}:${e.episode_number}`, season: e.season_number, episode: e.episode_number, number: e.episode_number,
    name: String(e.name || ""), title: String(e.name || ""), released: iso(e.air_date), firstAired: iso(e.air_date),
    overview: String(e.overview || ""), description: String(e.overview || ""), thumbnail: image(e.still_path, "w300"), rating: rating(e.vote_average),
  }))) : [];
  return {
    id: imdb, imdb_id: imdb, moviedb_id: d.id, type: kind, name,
    poster: image(d.poster_path, "w500"), background: image(d.backdrop_path, "w1280"), logo: logo ? image(logo.file_path, "w500") : undefined,
    description: String(d.overview || ""), releaseInfo: year(date) + (kind === "series" && year(date) ? "–" + (ended ? year(d.last_air_date) : "") : ""),
    released: iso(date), year: year(date), runtime: runtime ? `${runtime} min` : "", imdbRating: rating(d.vote_average),
    genres: (Array.isArray(d.genres) ? d.genres : []).map((g: Any) => String(g.name || "")).filter(Boolean),
    originalTitle: String((kind === "movie" ? d.original_title : d.original_name) || ""), original_language: String(d.original_language || ""),
    cast: cast.map((c: Any) => String(c.name || "")).filter(Boolean),
    director: crew.filter((c: Any) => c.job === "Director").map((c: Any) => String(c.name)).slice(0, 4),
    writer: crew.filter((c: Any) => c.department === "Writing").map((c: Any) => String(c.name)).slice(0, 4),
    app_extras: { cast: cast.map((c: Any) => ({ name: String(c.name || ""), character: String(c.character || ""), photo: image(c.profile_path, "w185") })), recommendations: picks },
    trailers: tube.map((v: Any) => ({ source: v.key, type: "Trailer" })),
    // Apple's trailer, when there is one, plays first: no ads. YouTube stays behind it.
    trailerStreams: (apple ? [{ title: name, url: apple, mimeType: "application/vnd.apple.mpegurl" }] : []).concat(tube.map((v: Any) => ({ title: name, ytId: v.key }))),
    links: parts.filter((p: Any) => p && Number.isInteger(p.id) && p.id !== d.id).map((p: Any) => ({ name: String(p.title || ""), category: "Collection", url: "tmdb:" + p.id })),
    behaviorHints: kind === "movie" ? { defaultVideoId: imdb, hasScheduledVideos: false } : { defaultVideoId: null, hasScheduledVideos: !!d.next_episode_to_air },
    videos,
  };
}

// "/catalog/movie/top/genre=Action&skip=40.json" → its parts; null for anything else.
export function route(pathname: string): { resource: string; kind: Kind; id: string; extra: Record<string, string> } | null {
  const m = /^\/(catalog|meta|subtitles)\/(movie|series)\/([^/]+?)(?:\/([^/]+))?\.json$/.exec(pathname);
  if (!m) return null;
  let id: string, extra: Record<string, string> = {};
  try {
    id = decodeURIComponent(m[3]);
    if (m[4]) extra = Object.fromEntries(new URLSearchParams(m[4]));
  } catch { return null; }
  return { resource: m[1], kind: m[2] as Kind, id, extra };
}
