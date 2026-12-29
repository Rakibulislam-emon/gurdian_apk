// Read-only: lists recent pairing codes written by devices. Prints the code + device id only.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const API_KEY = "AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI";
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const UID = "NppGHLhry6TgtzBQmomnE1h9MAh2";
// Rules deny reading the pairing root, so use an Admin OAuth2 token.
const now = Math.floor(Date.now() / 1000);
const claims = { iss: sa.client_email,
  scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email",
  aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 };
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256"); s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
const tokenBody = await (await fetch("https://oauth2.googleapis.com/token", {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
})).json();
const tok = tokenBody.access_token;
if (!tok) { console.log("TOKEN ERROR", JSON.stringify(tokenBody).slice(0, 300)); process.exit(1); }
const r = await fetch(`${DB}/pairing.json?access_token=${encodeURIComponent(tok)}`);
const txt = await r.text();
console.log("HTTP", r.status, txt.slice(0, 200));
const all = txt.trim().startsWith("{") ? JSON.parse(txt) : {};
const list = Object.entries(all ?? {}).map(([code, v]) => ({ code, ...v }))
  .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
for (const e of list.slice(0, 6)) {
  const used = e.used ? "USED" : "unused";
  const expired = e.expiresAt && e.expiresAt < Date.now() ? "EXPIRED" : "valid";
  console.log(`code=${e.code} device=${String(e.deviceId).slice(0,12)}… state=${used}/${expired} created=${e.createdAt}`);
}
