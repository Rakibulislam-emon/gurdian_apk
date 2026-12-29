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
const get = async (p) => await (await fetch(`${DB}/${p}.json?access_token=${encodeURIComponent(tok)}`)).json();
const devices = await get("devices") ?? {};
for (const [id, d] of Object.entries(devices)) {
  if (id === "5fad6967-a290-4abd-99cc-cb35737f7855") continue;
  console.log(id, "keys:", Object.keys(d ?? {}).join(","), "pairedAt:", d?.pairedAt ?? null, "sharing:", d?.meta?.sharing, "location:", d?.location ? JSON.stringify(d.location).slice(0,140) : "ABSENT", "policy:", d?.policy ? "present" : "absent");
}
const users = await get("users") ?? {};
for (const [uid,u] of Object.entries(users)) console.log("user", uid, "devices:", JSON.stringify(u?.devices ?? null));
