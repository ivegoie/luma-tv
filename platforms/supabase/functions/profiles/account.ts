// Who a signed-in viewer is, without keeping anything of theirs: the account is a hash of TorBox's user number. Each device that
// signs in gets its own random session; the sessions table keeps only its SHA-256 and a label, so one device can be signed out alone.
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

export async function accountOf(torboxId: unknown): Promise<string> {
  return "tb:" + hex(await crypto.subtle.digest("SHA-256", enc.encode("chillduck-torbox:" + String(torboxId)))).slice(0, 32);
}

export const newSession = () => "s1." + hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
export const isSession = (s: unknown): s is string => typeof s === "string" && /^s1\.[0-9a-f]{64}$/.test(s);
export async function sessionHash(session: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(session)));
}
// What the device calls itself ("TV", "Računalo · Chrome"), shown in the list of signed-in devices.
export const deviceLabel = (s: unknown) => typeof s === "string" && s.trim() ? s.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) : "Uređaj";
