# GUARDIAN — Single Source of Truth

> **Version:** 4.0 · **Updated:** 2026-11-19 · **Workspace:** `Z:\android_apk`
> **What it is:** consent-based personal app — see the phone's location, take a photo on demand, sound an alert.
> **Ship:** signed APK + Next.js console on your PC · **Cost:** $0/month · **Build:** ~4.5 days
> **Rule for this file:** if it isn't written here, it isn't decided. Superseded sections get rewritten, not appended.

---

## Contents
1. [Locked decisions](#1-locked-decisions)
2. [MVP features](#2-mvp-features)
3. [Console](#3-console)
4. [Stack](#4-stack)
5. [Permissions — one time only](#5-permissions--one-time-only)
6. [Data model](#6-data-model)
7. [Security rules](#7-security-rules)
8. [Command flow](#8-command-flow)
9. [Location cadence](#9-location-cadence)
10. [Photos & limits](#10-photos--limits)
11. [Build phases](#11-build-phases)
12. [Repo layout](#12-repo-layout)
13. [Failure modes](#13-failure-modes)
14. [Reality checks](#14-reality-checks)
15. [Cost](#15-cost)
16. [Deferred backlog](#16-deferred-backlog)
17. [Next step](#17-next-step)

---

## 1. Locked decisions

| # | Decision | Value |
|---|---|---|
| 1 | Whose phone | Own second phone / family phone, **with consent** — notification always visible, no stealth mode |
| 2 | Roles | **One APK, two modes** (Target / Controller) |
| 3 | Console | **Next.js 15** web app, runs locally via `npm run dev`, reachable on LAN |
| 4 | Backend | **Firebase free tier** — Auth, Realtime DB, FCM. **No Storage** (see D13) |
| 5 | Location cadence | **2 min moving / 10 min idle**, 50 m distance filter, optional 20 s live mode (max 30 min) |
| 6 | Camera | **On-demand single photo**, front/back chosen in the Photos page, **10 per day** |
| 12 | Device count | **One phone only** — pair once; "Unpair device / start fresh" returns to the pairing screen |
| 7 | Alert | **Single tier** — full-screen + siren 60 s + vibration + `seen` status |
| 8 | Distribution | **Sideload only** (no Play Store) |
| 9 | Data retention | **7 days** for trail and photos |
| 10 | Scope | MVP only — no safe zones, activity log, check-in, watchdog, escalations (see §16) |
| 11 | Photo transport (D13) | **RTDB base64**, because Cloud Storage now requires Blaze; billing stays off forever |

Everything else in this file follows from these lines.

> **D13 (2026-11-19, found during live setup):** the Firebase console now refuses to create a Cloud Storage bucket without **Blaze** billing. Billing is a permanent "no", so photos move into RTDB as base64 JPEG (≤120 KB, 10/day, 7-day prune). `firebase/storage.rules` is kept only as documentation of the design we would have used.

---

## 2. MVP features

| # | Feature | Behaviour |
|---|---|---|
| 1 | **Location** | Foreground service (`location` type). Live marker, accuracy circle, 7-day trail, stale tint after 3× interval |
| 1b | **Live mode** | Toggle in console → 20 s updates for 30 min → auto-revert. Visible on the target phone |
| 2 | **Camera** | Console button → one photo (front/back) → RTDB base64 → gallery. 10/day. Honest errors: `DEVICE_LOCKED`, `CAMERA_BUSY`, `NO_PERMISSION` |
| 3 | **Alert** | Console button → full-screen + siren 60 s + vibration. Status `sending → ringing → seen` |
| 4 | **Presence** | Online/offline, last-seen, battery %, charging, current mode |
| 5 | **Onboarding** | 3 system dialogs + 2 optional Settings screens, once |

---

## 3. Console

```
/dashboard          map + presence strip + [Alert] [Photo] [Live mode]
/dashboard/media    gallery (base64 from RTDB, 7-day auto-delete, 10/day counter)
/dashboard/setup    re-pair device, cadence, "Fix permission" links
```

- Leaflet + OpenStreetMap — no API key, no billing.
- Realtime via RTDB `onValue`; updates land in under a second, no polling.
- Mobile-first: Alert button reachable with one thumb.

---

## 4. Stack

| Layer | Choice |
|---|---|
| Device | Kotlin + Jetpack Compose, minSdk 26, compile/targetSdk 35, CameraX, Fused Location, Room outbox |
| Console | Next.js 15 (App Router) + TypeScript + Tailwind + react-leaflet + Firebase JS SDK |
| Server routes | Next.js Route Handlers + Firebase Admin SDK (credential never leaves the server) |
| Backend | Firebase Auth (email for console, anonymous for device) + RTDB + FCM (no Storage — D13) |
| Build | AGP 8.10 + Gradle 8.11.1 · signed release APK |
| Toolchain present | JDK 21, Android SDK 36, Gradle 8.5/8.9 cached, Node 22 |

---

## 5. Permissions — one time only

**At install:** only "normal" permissions (INTERNET, FOREGROUND_SERVICE, FOREGROUND_SERVICE_LOCATION, FOREGROUND_SERVICE_CAMERA, WAKE_LOCK, BOOT_COMPLETED). No dialogs.

**First launch — 5 steps, ~60 s:**

| Step | Dialog / screen | Permission |
|---|---|---|
| 1 | Welcome — what the app does, in plain language | — |
| 2 | Location | `ACCESS_FINE_LOCATION` + `ACCESS_COARSE_LOCATION` |
| 3 | Notifications (13+) | `POST_NOTIFICATIONS` |
| 4 | Camera | `CAMERA` |
| 5 | Optional: battery exemption, DND bypass | Settings screens, skippable |

**Granted once → never asked again.** Survives reboots, updates, weeks of use. Re-asked only on uninstall/reinstall, manual revoke, or Android's months-long "unused app" auto-revoke (running service prevents it).

**Deny handling:** app keeps working; affected feature shows a red "Permission needed" badge + Fix button (`ACTION_APPLICATION_DETAILS_SETTINGS`).

---

## 6. Data model

```jsonc
devices/{deviceId}/
  meta:     { name, model, sdkInt, appVersion, ownerUid, sharing: true }
  presence: { online, lastSeen, battery, charging, net, mode: "idle"|"moving"|"live" }
  policy:   { intervalMs, distanceM, liveUntil, updatedAt }
  location/
    current: { lat, lng, acc, speed, provider, ts }
    trail/{tsKey}: { lat, lng, acc, ts }        // ~5k cap, pruned at 7 days
  commands/{cmdId}/
             { type: "alert"|"photo"|"location_now", payload,
               status: "pending"|"done"|"failed"|"expired",
               errorCode?, createdAt, expiresAt, ackAt? }
  media/{mediaId}/ { path, thumbPath, w, h, bytes, ts }

users/{uid}/     { name, devices: { deviceId: true } }
pairing/{code}/  { deviceId, ownerUid, createdAt, expiresAt, used }
```

Design notes: `location/current` is one node so a single write fans out to every open console; `trail` uses push keys for range queries and trivial pruning; `policy` is separate so cadence changes don't touch telemetry; `commands` carries lifecycle, nothing else.

---

## 7. Security rules

```jsonc
{
  "rules": {
    "devices": { "$d": {
      ".read":  "auth != null && root.child('users/'+auth.uid+'/devices/'+$d).exists()",
      "meta":   { ".write": "auth != null && (!data.exists() || data.child('ownerUid').val() == auth.uid)" },
      "policy": { ".write": "auth != null && root.child('devices/'+$d+'/meta/ownerUid').val() == auth.uid" },
      "location": { ".write": "auth != null && root.child('devices/'+$d+'/meta/ownerUid').val() == auth.uid" },
      "commands": { "$c": { ".write": "auth != null", "status": { ".write": "auth != null" } } },
      "media":  { ".write": "auth != null" }
    }},
    "users":   { "$uid": { ".read": "$uid == auth.uid", ".write": "$uid == auth.uid" } },
    "pairing": { "$code": { ".read": "auth != null", ".write": "auth != null" } }
  }
}
```

Deploy only after one test passes: a signed-in stranger must fail to read another device's `location`. A wrong rule here means anyone with the DB URL sees your location. No secrets in the APK — Firebase config is public by design; every privileged action goes through a server route.

---

## 8. Command flow

```
console  POST /api/devices/{id}/commands
           → check auth (owner) + rate limit
           → write commands/{uuid}: { status: "pending", expiresAt: now+60s }
           → FCM data-only { cmdId, type }

device   receives push
           → now > expiresAt ? mark "expired" : run
           → alert: siren + full-screen, ackAt on tap
           → photo: capture → base64 → media node
           → write status "done" | "failed" + errorCode

console  its existing onValue listener updates the button state
```

Guarantees: console-generated `uuid` stops duplicates; `expiresAt` stops a siren firing 20 minutes late; `status` is the only field the device may mutate. Server-side limits: photo 10/day and ≥20 s apart, alert 10/h, `location_now` 1/min.

---

## 9. Location cadence

| Mode | Interval | Distance | Priority | Battery (est.) |
|---|---|---|---|---|
| Idle | 10 min | 200 m | `BALANCED_POWER_ACCURACY` | 0.5–1.5 %/h |
| Moving | 2 min | 50 m | `BALANCED_POWER_ACCURACY` | 1.5–2.5 %/h |
| Live (≤30 min) | 20 s | 25 m | `HIGH_ACCURACY` | 5–8 %/h |
| Low battery (<20 %) | 10 min | 500 m | `LOW_POWER` | ~0.3 %/h |

- `setSmallestDisplacement()` is the main battery win — a stationary phone gets no fixes at all.
- Motion source: Activity Recognition (`STILL`/`WALKING`/`IN_VEHICLE`), accelerometer fallback.
- The console is realtime because it **listens**; cadence length never affects UI freshness.
- Estimates are validated in M2 with `dumpsys batterystats` over 2 h.

---

## 10. Photos & limits

- Capture → downscale (1080 px long edge, JPEG q60, ≤120 KB) → base64 into `devices/{id}/media/{ts}` in RTDB, with a 320 px thumb.
- **Why RTDB, not Storage:** Firebase now refuses to provision a Cloud Storage bucket without Blaze billing. Billing is a hard "never" (D13), so photos ride the RTDB quota instead: at 10/day, a 7-day window holds ~21 photos ≈ 4 MB, far under the 1 GB cap.
- Guard rails: device refuses >120 KB after compression; rules cap string length; console warns if a photo write is rejected.
- 10/day enforced in the console route by counting today's `media` entries.
- Auto-delete after 7 days via a purge route (no cron needed) + on-device ring buffer.
- Trail pruned client-side + purge route.

---

## 11. Build phases

### M0 — Toolchain proof (0.5 day)
- [x] Gradle skeleton: wrapper 8.9, Compose, `local.properties` → SDK path
- [x] Manifest: all permissions + FGS type declarations
- [x] Hello-world APK **installed on the phone**

### M1 — Firebase + pairing + console shell (1 day)
- [x] Firebase project, `google-services.json`, Auth (email + anonymous)
- [x] 6-digit pairing → writes `ownerUid`
- [x] `database.rules.json` deployed + the one rules test green
- [x] Console: login, device list, empty states

### M2 — Location + map + trail (1.5 days)
- [x] `LocationForegroundService` (`location` type, `START_STICKY`, partial wake lock)
- [x] `CadenceController`: speed-based idle/moving/live; live mode with auto-revert via `expiresAt`
- [x] Heartbeat 15 min → presence; RTDB `onDisconnect` → offline
- [x] Console: live map, accuracy circle, presence strip, 7-day trail, stale tint
- **Verified on emulator:** fix arrived within 20 s in live mode, ±5 m accuracy, console lag <2 s, trail growing. Real-phone battery test still pending M5.

### M3 — Camera (1 day)
- [x] `CommandForegroundService` (camera-type FGS) + `GuardianMessagingService` (FCM nudge only)
- [x] CameraX downscale (1080 px, JPEG ≤120 KB) → base64 into RTDB `media`
- [x] Console gallery from RTDB payload, 10/day cap (console + device), 7-day prune filter
- **Verified on emulator:** photo request → capture → 17.6 KB JPEG → gallery in <15 s; 4th request returns `QUOTA_EXCEEDED` on device. Real-phone screen-off camera still pending M5.

### M4 — Alert (0.5–1 day)
- [x] Command node + FCM high-priority data-only nudge (RTDB remains source of truth)
- [x] Full-screen intent + siren 60 s + vibration + `ackAt`
- [x] Console status `sending → ringing → seen`; 60 s TTL + auto-timeout
- **Verified on emulator:** console press → full-screen alert + siren/vibration in <3 s; manual tap → `seen` + `ackAt`; 60 s auto-timeout → `seen` + `AUTO_TIMEOUT`. Real-phone lock-screen wake pending M5.

### M5 — Release (0.5 day)
- [x] `BOOT_COMPLETED` restart + OEM battery-saver guide screen (verified on emulator reboot)
- [x] Signed `guardian-release.apk` (8.61 MB) + `INSTALL.md` + keystore backup warning
- [ ] **Real-phone sign-off (user):** lock-screen alert, screen-off camera, 2 h battery ≤2.5 %/h, OEM battery exemption

**Total ≈ 4.5 working days.** Every milestone ends with something usable on the phone.

---

## 12. Repo layout

```
Z:\android_apk\
├─ PLAN.md                   ← this file (single source of truth)
├─ app\src\main\java\com\guardian\app\
│  ├─ ui\        Onboarding, Pairing, TargetHome
│  ├─ location\  LocationForegroundService, CadenceController, MotionDetector
│  ├─ camera\    CameraForegroundService, PhotoUploader
│  ├─ alerts\    AlertMessagingService, Siren, FullScreenAlertActivity
│  ├─ data\      FirebaseRepo, Outbox (Room), CommandHandler
│  └─ presence\  PresenceAgent, HeartbeatWorker
├─ console\
│  ├─ app\        dashboard, media, setup, api\
│  ├─ components\ RealtimeMap, PresenceStrip, AlertButton, Gallery
│  └─ lib\        firebase-client.ts, firebase-admin.ts, auth.ts, rate-limit.ts
├─ firebase\     database.rules.json, rules.test.ts  (storage.rules kept as reference only — D13)
├─ guardian.jks  ← back up; losing it makes updates impossible (git-ignored)
└─ INSTALL.md
```

---

## 13. Failure modes (handled in code, not by hope)

| Failure | Handling |
|---|---|
| Device offline | Commands expire; console shows "last seen X ago" |
| Doze delays FCM | TTL expiry → `expired`, never a late siren |
| No GPS fix indoors | Network provider fallback, publish `acc` honestly |
| Camera busy / locked | `CAMERA_BUSY` / `DEVICE_LOCKED` + retry hint |
| Upload fails | 5 retries → Room outbox → retried when online |
| OEM kills the service | Heartbeat gap visible in console + autostart guide |
| Clock skew | Server timestamps decide TTL; device ts only for the trail |
| Duplicate command | Same `uuid` ignored by the device |

---

## 14. Reality checks

| Issue | Truth | Handling |
|---|---|---|
| Screen-off photo | Some OEMs block camera while locked | `DEVICE_LOCKED` + "unlock to retry" |
| Aggressive battery managers | Service can be killed | Battery exemption + guide + last-seen badge |
| GPS indoors | 20–100 m error | Accuracy circle, never fake precision |
| Play Store | This category is rejected | Sideload only |
| Live video while locked | Not in scope | Not built |
| Free tier | 1 GB DB + 10 GB/mo egress, no Storage (D13) | 3 photos/day ≤120 KB, 7-day retention, billing off |

---

## 15. Cost

$0/month at 3 devices: ~135k RTDB writes/month, ~10 MB of base64 photos in steady state (7-day window), ~15k FCM messages, 2 auth accounts. Billing stays **disabled** so overage is impossible — the app degrades, it never charges you.

---

## 16. Deferred backlog

Not built, not blocked by the schema — add only if you actually miss them:

1. Safe zones (requires "Allow all the time" location permission)
2. Transparency activity log
3. Two-way check-in ("I'm OK" / "Need help")
4. Offline watchdog (no heartbeat for X hours)
5. Alert escalation tiers / repeat until acknowledged
6. DLQ, uptime monitor, SLI dashboards
7. Multi-device switcher, live video

---

## 17. Next step

1. ✅ Scope, decisions and architecture locked in this one file.
2. **Start M0** — Gradle skeleton, then a hello-world APK installed on the phone.
3. **Needed from you:** one Android phone with USB debugging on, and (for M1) a Firebase project's `google-services.json`.
