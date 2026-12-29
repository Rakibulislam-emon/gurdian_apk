// Publishes firebase/database.rules.json to the live RTDB via the REST
// settings endpoint (Admin OAuth token), then prints what is live.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";

const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const rules = readFileSync(new URL("../../firebase/database.rules.json", import.meta.url), "utf8");

const now = Math.floor(Date.now() / 1000);
const claims = {
  iss: sa.client_email,
  scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email",
  aud: "https://oauth2.googleapis.com/token",
  iat: now,
  exp: now + 3600,
};
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256");
s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
const tok = (await (await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: jwt,
  }),
})).json()).access_token;

const put = await fetch(`${DB}/.settings/rules.json?access_token=${encodeURIComponent(tok)}`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: rules,
});
console.log("PUT", put.status, (await put.text()).slice(0, 300));

const live = await (await fetch(`${DB}/.settings/rules.json?access_token=${encodeURIComponent(tok)}`)).json();
const metaWrite = live?.rules?.devices?.["$d"]?.meta?.[".write"] ?? "(missing)";
console.log("live meta .write:", metaWrite);
