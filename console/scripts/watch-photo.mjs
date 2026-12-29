import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const now = Math.floor(Date.now()/1000);
const claims = { iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now+3600 };
const h = Buffer.from(JSON.stringify({alg:"RS256",typ:"JWT"})).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256"); s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key,"base64url")}`;
const tok = (await (await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:jwt})})).json()).access_token;
const auth = `access_token=${encodeURIComponent(tok)}`;
const dev = "d4aaf95b-05ab-4551-87bd-bcc3d44acdf9";
const cmd = crypto.randomUUID();
const t = Date.now();
await fetch(`${DB}/devices/${dev}/commands/${cmd}.json?${auth}`, { method: "PUT", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ type: "photo", payload: { facing: "back" }, status: "pending", createdAt: t, expiresAt: t + 180000 }) });
console.log("new photo cmd", cmd);
for (let i = 0; i < 4; i++) {
  await new Promise(r => setTimeout(r, 5000));
  const c = await (await fetch(`${DB}/devices/${dev}/commands/${cmd}.json?${auth}`)).json();
  console.log(i, "status:", c?.status, c?.errorCode ?? "");
}
const media = await (await fetch(`${DB}/devices/${dev}/media.json?${auth}`)).json() ?? {};
console.log("media count:", Object.keys(media).length);
