import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const UID = "NppGHLhry6TgtzBQmomnE1h9MAh2";
const [dev, field, value] = process.argv.slice(2);
if (!dev || !field || value === undefined) { console.error("usage: set-node.mjs <deviceId> <path under device> <json value>"); process.exit(2); }
const now = Math.floor(Date.now()/1000);
const claims = { iss: sa.client_email, sub: sa.client_email, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: now, exp: now + 3600, uid: UID };
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256"); s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
const tr = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: jwt, returnSecureToken: true }) });
const auth = `?auth=${encodeURIComponent((await tr.json()).idToken)}`;
const r = await fetch(`${DB}/devices/${dev}/${field}.json${auth}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: /^[\[{]|^(true|false|null|[0-9]+)$/.test(value) && !/^0[0-9]/.test(value) ? value : JSON.stringify(value) });
console.log("PUT", field, "->", r.status, await r.text());

