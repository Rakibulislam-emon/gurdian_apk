// Regression test for the "permission denied" lockout seen on the real phone:
// a stop-sharing write can create devices/<id>/meta = {sharing:false} before the
// device has claimed the node. The device must still be able to claim it.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";

const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const API_KEY = "AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI";
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const stamp = Date.now();
const DEVICE = `claimtest-${stamp}`;
const uidA = `claimtest-a-${stamp}`;
const uidB = `claimtest-b-${stamp}`;

function customToken(uid) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: sa.client_email,
    sub: sa.client_email,
    aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
    iat: now,
    exp: now + 3600,
    uid,
  };
  const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const s = createSign("RSA-SHA256");
  s.update(`${h}.${p}`);
  return `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
}

async function idTokenFor(uid) {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: customToken(uid), returnSecureToken: true }) }
  );
  const body = await res.json();
  if (!res.ok) throw new Error(`token exchange failed: ${JSON.stringify(body)}`);
  return body.idToken;
}

async function put(path, value, idToken) {
  const res = await fetch(`${DB}/${path}.json?auth=${encodeURIComponent(idToken)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
  return { status: res.status, body: (await res.text()).slice(0, 120) };
}

const tokenA = await idTokenFor(uidA);
const tokenB = await idTokenFor(uidB);

// 1. A "stop sharing" style write lands first, while meta does not exist yet.
const step1 = await put(`devices/${DEVICE}/meta/sharing`, false, tokenA);
// 2. The device now claims the node (previously: Permission denied -> the bug).
const step2 = await put(`devices/${DEVICE}/meta`, {
  ownerUid: uidA, name: "Guardian device", appVersion: "test", versionCode: 999,
  sdkInt: 35, model: "test", sharing: true, createdAt: { ".sv": "timestamp" },
}, tokenA);
// 3. A stranger must still be refused.
const step3 = await put(`devices/${DEVICE}/meta`, { ownerUid: uidB }, tokenB);

console.log("orphan sharing write :", step1.status, step1.body);
console.log("owning claim write   :", step2.status, step2.body);
console.log("stranger claim write :", step3.status, step3.body);

const pass = step1.status === 200 && step2.status === 200 && step3.status === 401;
console.log(pass ? "CLAIM TEST: PASS ✅" : "CLAIM TEST: FAIL ❌");

// Cleanup with an admin token.
const now = Math.floor(Date.now() / 1000);
const claims = { iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.database", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 };
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256");
s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
const tok = (await (await fetch("https://oauth2.googleapis.com/token", {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
})).json()).access_token;
await fetch(`${DB}/devices/${DEVICE}.json?access_token=${encodeURIComponent(tok)}`, { method: "DELETE" });
console.log("cleanup: deleted", DEVICE);
process.exit(pass ? 0 : 1);
