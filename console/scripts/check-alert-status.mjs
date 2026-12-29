import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
const sa = JSON.parse(readFileSync(new URL("../service-account.json", import.meta.url), "utf8"));
const API_KEY = "AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI";
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
const UID = "NppGHLhry6TgtzBQmomnE1h9MAh2";
const deviceId = process.argv[2];
const now = Math.floor(Date.now() / 1000);
const claims = { iss: sa.client_email, sub: sa.client_email,
  aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
  iat: now, exp: now + 3600, uid: UID };
const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
const s = createSign("RSA-SHA256"); s.update(`${h}.${p}`);
const jwt = `${h}.${p}.${s.sign(sa.private_key, "base64url")}`;
const tok = (await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`,
  { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: jwt, returnSecureToken: true }) })).json()).idToken;
const r = await fetch(`${DB}/devices/${deviceId}/commands.json?auth=${encodeURIComponent(tok)}`);
const cmds = await r.json();
const alerts = Object.entries(cmds ?? {})
  .filter(([, v]) => v.type === "alert")
  .sort((a, b) => (b[1].createdAt ?? 0) - (a[1].createdAt ?? 0));
for (const [id, v] of alerts.slice(0, 4)) {
  console.log(id.slice(0, 8), "status=" + v.status,
    "errorCode=" + (v.errorCode ?? "none"),
    "ackAt=" + (v.ackAt ? "yes" : "no"),
    "createdAt=" + v.createdAt);
}
