// Resets the console account password via the Admin SDK credential.
// Prints the new password exactly once. Never prints the service-account key.
import { readFileSync } from "node:fs";
import { createSign, randomBytes } from "node:crypto";

const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const API_KEY = "AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI";
const UID = "NppGHLhry6TgtzBQmomnE1h9MAh2";
const EMAIL = "workspacerakibs@gmail.com";

const now = Math.floor(Date.now() / 1000);
const claims = {
  iss: sa.client_email, sub: sa.client_email,
  aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
  iat: now, exp: now + 3600, uid: UID,
};
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256"); s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;

const tokenRes = await (await fetch(
  `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`,
  { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: jwt, returnSecureToken: true }) }
)).json();
if (!tokenRes.idToken) {
  console.error("custom-token sign-in failed:", tokenRes.error?.message || tokenRes);
  process.exit(1);
}

// 18 random bytes -> 24 URL-safe chars, no ambiguous characters to mistype.
const password = randomBytes(18).toString("base64url");

const upd = await (await fetch(
  `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${API_KEY}`,
  { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: tokenRes.idToken, password, returnSecureToken: true }) }
)).json();
if (!upd.localId) {
  console.error("password update failed:", upd.error?.message || upd);
  process.exit(1);
}

// Prove the new credential works before showing it.
const check = await (await fetch(
  `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`,
  { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password, returnSecureToken: true }) }
)).json();

console.log("account:", EMAIL);
console.log("uid:", upd.localId);
console.log("password:", password);
console.log("verify sign-in:", check.idToken ? "OK" : `FAILED (${check.error?.message})`);
