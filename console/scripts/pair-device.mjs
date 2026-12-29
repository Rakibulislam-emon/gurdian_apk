// Pairs a phone by its 6-digit code using the console owner's identity.
// Usage: node scripts/pair-device.mjs <6-digit-code>
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const API_KEY = "AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI";
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const UID = "NppGHLhry6TgtzBQmomnE1h9MAh2";
const code = process.argv[2];
if (!/^\d{6}$/.test(code || "")) { console.error("usage: node scripts/pair-device.mjs <6-digit-code>"); process.exit(2); }

const now = Math.floor(Date.now() / 1000);
const claims = { iss: sa.client_email, sub: sa.client_email,
  aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
  iat: now, exp: now + 3600, uid: UID };
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256"); s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
const tokenRes = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`,
  { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: jwt, returnSecureToken: true }) });
const tokenBody = await tokenRes.json();
if (!tokenRes.ok) { console.error("TOKEN ERROR", JSON.stringify(tokenBody).slice(0, 200)); process.exit(1); }
const auth = `?auth=${encodeURIComponent(tokenBody.idToken)}`;

// 1. read the pairing node (rule: auth != null)
const pr = await fetch(`${DB}/pairing/${code}.json${auth}`);
const pairing = await pr.json();
if (!pairing || !pairing.deviceId) { console.error("Code not found or incomplete:", JSON.stringify(pairing)); process.exit(1); }
if (pairing.used) { console.error("Code already used"); process.exit(1); }
if (pairing.expiresAt && pairing.expiresAt < Date.now()) { console.error("Code expired"); process.exit(1); }
console.log("device:", pairing.deviceId);

// 2. grant owner access + mark code used
const w1 = await fetch(`${DB}/users/${UID}/devices/${pairing.deviceId}.json${auth}`,
  { method: "PUT", headers: { "Content-Type": "application/json" }, body: "true" });
const w2 = await fetch(`${DB}/pairing/${code}/used.json${auth}`,
  { method: "PUT", headers: { "Content-Type": "application/json" }, body: "true" });
const w3 = await fetch(`${DB}/devices/${pairing.deviceId}/pairedAt.json${auth}`,
  { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Date.now()) });
console.log("grant:", w1.status, "mark used:", w2.status, "pairedAt:", w3.status);
if (!w1.ok || !w2.ok || !w3.ok) process.exit(1);
console.log("PAIRED OK");
