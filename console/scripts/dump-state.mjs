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
  const m = d?.meta ?? {};
  console.log(`${id}\n  metaKeys=${Object.keys(m).join(",")}\n  ownerUid=${m.ownerUid} model=${m.model} v=${m.appVersion}/${m.versionCode} sharing=${m.sharing} createdAt=${m.createdAt}`);
  console.log(`  presence=${JSON.stringify(d?.presence)}`);
}
const users = await get("users") ?? {};
console.log("\nUSERS:");
for (const [uid, u] of Object.entries(users)) console.log(` ${uid}: keys=${Object.keys(u).join(",")} lastError=${u?.lastError?.message}`);
