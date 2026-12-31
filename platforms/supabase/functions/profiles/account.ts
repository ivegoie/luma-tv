// Who a signed-in viewer is, without keeping anything of theirs: the account is a hash of TorBox's user number, and the
// session that unlocks its profiles is an HMAC of the account with a key only this server has.
// shortcut: one session per account, so signing one device out means changing SESSION_KEY; add a sessions table when per-device sign-out is wanted.
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

export async function accountOf(torboxId: unknown): Promise<string> {
  return "tb:" + hex(await crypto.subtle.digest("SHA-256", enc.encode("chillduck-torbox:" + String(torboxId)))).slice(0, 32);
}

export async function sessionOf(account: string, secret = Deno.env.get("SESSION_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""): Promise<string> {
  if (!secret) throw new Error("no session key");
  const signer = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", signer, enc.encode("session:" + account)));
}

export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
