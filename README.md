# Guardian

A consent-based Android safety app hidden behind a plain **Notes** cover, plus a local **Next.js** web console backed by Firebase (free tier). Built for personal use on your own phones.

> Use only on devices you own or have explicit permission to track. The app is designed so the phone's owner can reveal and control it at any time with the siren PIN.

## How it works

- **Phone app (`app/`)** — Kotlin + Jetpack Compose, package `com.guardian.app`, minSdk 26 / targetSdk 35. On the surface it is an ordinary offline notes app (list, editor, delete, FAB). The owner panel is revealed by tapping the "Notes" title **4 times** within ~2.5 s. From there the owner can pair with a console (6-digit code), toggle location sharing, check permissions, and configure the offline SMS siren.
- **Console (`console/`)** — Next.js 15 + Tailwind + Firebase Auth + Realtime Database. Sign in to see the paired phone:
  - live location on a dark map, trail, and "Open in Maps"
  - tracking cadence (Faster / Balanced / Battery saver)
  - sound alert + siren PIN, reverse "phone requested PC alarm"
  - location diagnostics from the phone
  - request photos from the front/back camera (capped per day)
  - unpair / start fresh
- **Alerting** — the console can ring the phone (lock-screen keypad, PIN stops it, `0000` default). If the phone has no data connection, it can be rung by SMS (`RING`, `RING <pin>`, `GUARDIAN RING` to start; `STOP <pin>` to stop). Sharing can be stopped from the phone; the console then hides map/trail and shows that sharing is disconnected.
- **Reverse siren** — holding the Notes `+` button for 2.5 s (or a button in the owner panel) asks the console's PC to sound an alarm.
- **Privacy** — data lives in your own Firebase project; no third-party analytics or data brokers.

## Repository layout

```
app/                    Android app (Kotlin, Compose)
  src/main/java/com/guardian/app/   MainActivity, Notes UI, services, SMS/alert logic
console/                Next.js console
  app/                  routes: /login, /dashboard, /dashboard/media, /api/notify
  components/           dashboard view, map, icons
  lib/                  firebase client, formatting helpers
  scripts/              one-off admin/diagnostic scripts (need service-account.json)
firebase/               Realtime Database + Storage rules and setup notes
releases/               release APKs (not committed — see .gitignore)
screenshots/            milestone screenshots
PLAN.md                 design + scope
INSTALL.md              install/testing notes
apktracker.md           working log / step-by-step history
PROBLEM-REPORT.md       earlier debugging report
```

## Building the Android app

Not committed (kept out of git on purpose):

- `app/google-services.json` — from your Firebase project (Android app `com.guardian.app`)
- `keystore.properties` + `guardian.jks` — release signing key
- `local.properties` — Android SDK path

```powershell
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-21.0.10.7-hotspot"
.\gradlew.bat :app:assembleDebug --console=plain
.\gradlew.bat :app:assembleRelease --console=plain
```

Release APKs are copied to `releases/` (ignored by git via `*.apk`).

## Running the console

Not committed: `console/service-account.json` (Firebase service account used by `/api/notify` and the admin scripts).

```powershell
cd console
npm install
npm run dev        # http://127.0.0.1:3000
# or: npm run build && npm run start
```

Firebase setup (once):

1. Create the Firebase project, enable **Email/Password** and **Anonymous** auth, and a Realtime Database.
2. Deploy the rules from `firebase/database.rules.json` (`node scripts/deploy-rules.mjs` or paste into the Firebase console).
3. Create a console user, then pair a phone: open Notes → tap "Notes" title 4 times → enter the 6-digit code in the dashboard.

## Secrets and what is not in git

`.gitignore` excludes: `google-services.json`, `keystore.properties`, `*.jks`, `local.properties`, `console/service-account.json`, `*.apk`, `.env*`, `node_modules/`, `.next/`, build outputs and editor/agent folders. The Firebase web API key in `console/lib/firebase.ts` is a client identifier, not a secret; access is controlled by the database rules.

## Status

- Console UI redesigned (night-watch instrument style; responsive at 1440 / 768 / 390 px).
- Latest phone build: **v1.3.1** (`versionCode` 18), verified on a real Xiaomi device.
- Multi-device console support is the planned next step; the data model (`users/{uid}/devices/{id}`) and rules already allow several paired phones.
