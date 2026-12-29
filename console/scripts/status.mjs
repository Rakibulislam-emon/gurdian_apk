// Read-only admin view: paired device ids + latest device meta/presence.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const UID = "NppGHLhry6TgtzBQmomnE1h9MAh2";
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
const get = async (path) => (await (await fetch(`${DB}/${path}.json?access_token=${encodeURIComponent(tok)}`)).json());
const paired = Object.keys((await get(`users/${UID}/devices`)) ?? {});
console.log("paired device ids:", paired.length ? paired.join(", ") : "(none)");
for (const id of paired) {
  console.log(id, "meta:", JSON.stringify(await get(`devices/${id}/meta`)));
  console.log(id, "presence:", JSON.stringify(await get(`devices/${id}/presence`)));
}
