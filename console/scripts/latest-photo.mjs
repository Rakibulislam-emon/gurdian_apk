// Read-only: saves the newest RTDB photo to a local jpg so it can be viewed.
import { readFileSync, writeFileSync } from "node:fs";
import { createSign } from "node:crypto";
const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const DEVICE = process.argv[2] || "d4aaf95b-05ab-4551-87bd-bcc3d44acdf9";
const OUT = process.argv[3] || "C:/Users/UseR/AppData/Local/Temp/opencode/latest-photo.jpg";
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
const media = await (await fetch(`${DB}/devices/${DEVICE}/media.json?access_token=${encodeURIComponent(tok)}`)).json();
const list = Object.values(media ?? {}).filter((m) => m?.data).sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
if (!list.length) { console.log("no photos"); process.exit(1); }
const m = list[0];
writeFileSync(OUT, Buffer.from(m.data, "base64"));
console.log("saved", OUT, "bytes", m.bytes, "facing", m.facing, "ts", m.ts);
