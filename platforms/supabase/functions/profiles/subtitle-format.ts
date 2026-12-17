// Subtitle files in and out, with no I/O: the translation sends only the text of each cue, and the times come back from here.

export type Cue = { start: number; end: number; text: string };

function seconds(stamp: string): number {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})$/.exec(stamp.trim());
  if (!m) return NaN;
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, "0")) / 1000;
}

// SRT or WebVTT. Styling tags are dropped (the player draws plain text); a cue keeps its line breaks.
export function parseCues(raw: string): Cue[] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const cues: Cue[] = [];
  for (const block of text.split(/\n[ \t]*\n/)) {
    const lines = block.split("\n");
    const at = lines.findIndex((line) => line.includes("-->"));
    if (at < 0) continue;
    const [from, rest] = lines[at].split("-->");
    const start = seconds(from), end = seconds((rest || "").trim().split(/\s+/)[0] || "");
    const body = lines.slice(at + 1).join("\n").replace(/<[^>]*>/g, "").replace(/\{\\[^}]*\}/g, "").trim();
    if (isFinite(start) && isFinite(end) && end > start && body) cues.push({ start, end, text: body });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function stamp(value: number): string {
  const ms = Math.round(value * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}

// The source times with the translated texts; a cue with no translation keeps its source text rather than going missing.
export function toVTT(cues: Cue[], texts: (string | undefined)[]): string {
  return "WEBVTT\n\n" + cues.map((c, i) => {
    const line = (texts[i] || "").trim() || c.text;
    return `${stamp(c.start)} --> ${stamp(c.end)}\n${line.replace(/\n{2,}/g, "\n")}`;
  }).join("\n\n") + "\n";
}
