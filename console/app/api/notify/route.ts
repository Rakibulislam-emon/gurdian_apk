/**
 * Wakes the phone with a high-priority FCM data message.
 *
 * The RTDB command is the source of truth; this push only nudges the device so
 * alerts/photos are not lost while Android has the app frozen in the background.
 * Uses the service account directly (signed JWT) — no Admin SDK dependency.
 */
import { NextResponse } from "next/server";
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";

export const runtime = "nodejs";

const PROJECT = "guardian-home-78c07";
const DB = "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app";
// One token covers both calls. Note: database access needs the extra
// userinfo.email scope to be treated as an admin, not as a client.
const SCOPE =
  "https://www.googleapis.com/auth/firebase.database " +
  "https://www.googleapis.com/auth/userinfo.email " +
  "https://www.googleapis.com/auth/firebase.messaging";
const SA = JSON.parse(readFileSync(`${process.cwd()}/service-account.json`, "utf8"));

const cache = new Map<string, { token: string; exp: number }>();

async function accessToken(scope: string) {
  const hit = cache.get(scope);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: SA.client_email,
    scope,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const s = createSign("RSA-SHA256");
  s.update(`${h}.${p}`);
  const jwt = `${h}.${p}.${s.sign(SA.private_key, "base64url")}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  const body = await res.json();
  if (!body.access_token) throw new Error(`token failed: ${JSON.stringify(body)}`);
  cache.set(scope, { token: body.access_token, exp: Date.now() + 55 * 60_000 });
  return body.access_token;
}

async function push(deviceId: string, type: string, commandId?: string) {
  const bearer = await accessToken(SCOPE);
  const tokenRes = await fetch(`${DB}/devices/${deviceId}/meta/fcmToken.json?access_token=${encodeURIComponent(bearer)}`);
  const token = (await tokenRes.json()) as unknown;
  if (typeof token !== "string" || !token) return { ok: false, error: "device has no FCM token" };

  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        data: { type, ...(commandId ? { commandId } : {}) },
        android: { priority: "high", ttl: "120s" },
      },
    }),
  });
  const body = await res.json();
  if (!res.ok) return { ok: false, error: body?.error?.message ?? "FCM rejected the message" };
  return { ok: true };
}

export async function POST(request: Request) {
  try {
    const { deviceId, type, commandId } = (await request.json()) as {
      deviceId?: string;
      type?: string;
      commandId?: string;
    };
    if (!deviceId || !type) {
      return NextResponse.json({ ok: false, error: "deviceId and type are required" }, { status: 400 });
    }
    return NextResponse.json(await push(deviceId, type, commandId));
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "notify failed" },
      { status: 500 }
    );
  }
}
