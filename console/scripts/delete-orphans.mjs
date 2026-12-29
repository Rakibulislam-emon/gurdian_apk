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
const tr = await (await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:jwt})})).json();
console.log("token ok:", !!tr.access_token, tr.error ?? "");
const tok = tr.access_token;
for (const path of ["devices/5fad6967-a290-4abd-99cc-cb35737f7855", "devices/claimtest-1796754142691"]) {
  const r = await fetch(`${DB}/${path}.json?access_token=${encodeURIComponent(tok)}`, { method: "DELETE" });
  console.log("DELETE", path.slice(0,12), r.status, (await r.text()).slice(0,120));
}
const rest = await (await fetch(`${DB}/devices.json?access_token=${encodeURIComponent(tok)}`)).json();
console.log("remaining device ids:", Object.keys(rest ?? {}).join(", "));
