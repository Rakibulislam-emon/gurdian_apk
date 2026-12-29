// One focused security test: a signed-in stranger must NOT be able to read a
// device that belongs to another user. Uses the Admin key only to mint test
// tokens — it never prints the key or writes any real data.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";

const serviceAccount = JSON.parse(
  readFileSync(new URL("../service-account.json", import.meta.url), "utf8")
);
const API_KEY = "AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI";
const DB_URL =
  "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const OWNER_UID = "NppGHLhry6TgtzBQmomnE1h9MAh2"; // console user created in M1
const STRANGER_UID = "rules-test-stranger-" + Date.now();
const DEVICE_ID = process.argv[2];
if (!DEVICE_ID) {
  console.error("usage: node scripts/rules-test.mjs <deviceId>");
  process.exit(2);
}

function customToken(uid) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud:
      "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
    iat: now,
    exp: now + 3600,
    uid,
  };
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT" })
  ).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sign = createSign("RSA-SHA256");
  sign.update(`${header}.${payload}`);
  const signature = sign.sign(serviceAccount.private_key, "base64url");
  return `${header}.${payload}.${signature}`;
}

async function idTokenFor(uid) {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: customToken(uid), returnSecureToken: true }),
    }
  );
  const body = await res.json();
  if (!res.ok) throw new Error(`token exchange failed: ${JSON.stringify(body)}`);
  return body.idToken;
}

async function readDevice(idToken) {
  const res = await fetch(
    `${DB_URL}/devices/${DEVICE_ID}/location/current.json?auth=${encodeURIComponent(idToken)}`
  );
  return { status: res.status, body: await res.text() };
}

const owner = await readDevice(await idTokenFor(OWNER_UID));
const stranger = await readDevice(await idTokenFor(STRANGER_UID));

console.log("owner reads device location :", owner.status, owner.body.slice(0, 80));
console.log("stranger reads device location:", stranger.status, stranger.body.slice(0, 80));

const pass = owner.status === 200 && stranger.status === 401;
console.log(pass ? "RULES TEST: PASS ✅" : "RULES TEST: FAIL ❌");
process.exit(pass ? 0 : 1);
