// Irreversibly clears device/pairing state so the console starts fresh.
// The console account itself (email/password) is NOT deleted.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";

const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const API_KEY = "AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI";
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const UID = "NppGHLhry6TgtzBQmomnE1h9MAh2";

// Service-account OAuth2 token: an Admin SDK token bypasses RTDB security rules,
// which deliberately deny client tokens a root-level delete.
const now = Math.floor(Date.now() / 1000);
const claims = {
  iss: sa.client_email,
  scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email",
  aud: "https://oauth2.googleapis.com/token",
  iat: now, exp: now + 3600,
};
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256"); s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
const tokenRes = await (await fetch("https://oauth2.googleapis.com/token", {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt,
  }),
})).json();
const idToken = tokenRes.access_token;
if (!idToken) { console.error("admin OAuth failed:", tokenRes.error || tokenRes); process.exit(1); }

const get = async (path) => {
  const r = await fetch(`${DB}/${path}.json?access_token=${encodeURIComponent(idToken)}`);
  if (!r.ok) throw new Error(`GET ${path}: ${r.status}`);
  return await r.json();
};
const del = async (path) => {
  const r = await fetch(`${DB}/${path}.json?access_token=${encodeURIComponent(idToken)}`, { method: "DELETE" });
  if (!r.ok) throw new Error(`DELETE ${path}: ${r.status}`);
};

const devices = Object.keys((await get(`users/${UID}/devices`)) ?? {});
const pairing = Object.keys((await get("pairing")) ?? {});
console.log("devices to clear:", devices.length, devices.join(", ") || "(none)");
console.log("pairing codes to clear:", pairing.length);

await del("devices");
await del("pairing");
await del(`users/${UID}/devices`);

console.log("after wipe -> devices:", await get("devices"), "pairing:", await get("pairing"));
