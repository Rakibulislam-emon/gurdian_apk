// Writes one extra photo command past the daily cap and prints its resulting status.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const API_KEY = "AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI";
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const UID = "NppGHLhry6TgtzBQmomnE1h9MAh2";
const deviceId = process.argv[2];
const now = Math.floor(Date.now() / 1000);
const claims = { iss: sa.client_email, sub: sa.client_email,
  aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
  iat: now, exp: now + 3600, uid: UID };
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256"); s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
const tok = (await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`,
  { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: jwt, returnSecureToken: true }) })).json()).idToken;
const auth = `?auth=${encodeURIComponent(tok)}`;
const id = crypto.randomUUID();
const cmd = { type: "photo", payload: { facing: "back" }, status: "pending",
  createdAt: Date.now(), expiresAt: Date.now() + 60_000 };
await fetch(`${DB}/devices/${deviceId}/commands/${id}.json${auth}`,
  { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
let status = "pending";
for (let i = 0; i < 20; i++) {
  await new Promise(r => setTimeout(r, 1000));
  const r = await fetch(`${DB}/devices/${deviceId}/commands/${id}.json${auth}`);
  const v = await r.json();
  if (v && v.status !== "pending") { status = `${v.status} ${v.errorCode ?? ""}`; break; }
}
console.log("4th photo command =>", status);
process.exit(status.includes("QUOTA_EXCEEDED") ? 0 : 1);
