// Read-only admin view: reports the newest error message uploaded by any device.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const now = Math.floor(Date.now() / 1000);
const claims = { iss: sa.client_email,
  scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email",
  aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 };
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256"); s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
const tok = (await (await fetch("https://oauth2.googleapis.com/token", {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
})).json()).access_token;
const get = async (path) => await (await fetch(`${DB}/${path}.json?access_token=${encodeURIComponent(tok)}`)).json();

const found = [];
for (const [uid, user] of Object.entries((await get("users")) ?? {})) {
  if (user?.lastError) found.push({ where: `users/${uid}/lastError`, ...user.lastError });
}
for (const [key, diag] of Object.entries((await get("pairing")) ?? {})) {
  if (key.startsWith("diag_") && diag?.message) found.push({ where: `pairing/${key}`, ...diag });
}
found.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
if (!found.length) { console.log("no reported errors"); process.exit(0); }
for (const e of found.slice(0, 10)) {
  console.log(`[${e.where}] ts=${e.ts} version=${e.version} model=${e.model} sdk=${e.sdkInt}`);
  console.log(`  ${e.message}`);
}
