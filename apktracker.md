# apktracker.md — Execution Log

> **What this file is:** the running record of what was actually done, in order — environment facts, decisions, files, downloads, commands, gotchas and open items.
> **What this file is not:** the spec. `PLAN.md` is the single source of truth for *what we are building*. This file records *how we got there*.
> **Rule:** append new work at the top of §4 (Timeline). Never rewrite history — if something was wrong, add a correction entry.

| | |
|---|---|
| Project | Guardian — consent-based personal tracker |
| Workspace | `Z:\android_apk` |
| Session | 1 · 2026-11-19 |
| Current milestone | **M0 — toolchain proof (in progress)** |
| Blocking item | SDK system image download (see §6) |

---

## 1. Status snapshot

| Area | State |
|---|---|
| Spec (`PLAN.md`) | ✅ v4.0 written, lean scope, all decisions locked |
| Project skeleton | ✅ Gradle + Kotlin + Compose files written, **not yet compiled** |
| Gradle wrapper | ✅ 8.9, generated from the already-cached distribution |
| SDK tooling | ✅ `cmdline-tools` 19.0 installed (sdkmanager/avdmanager) |
| SDK packages | ✅ all installed: `platforms;android-35`, `build-tools;35.0.0`, `system-images;android-35;google_apis;x86_64` |
| Emulator | ✅ AVD `guardian_api35` booted — Android 15 / API 35, `sdk_gphone64_x86_64` |
| First APK build | ✅ `app-debug.apk` — **9.02 MB**, built in 1 m 08 s after the fix |
| APK installed anywhere | ✅ installed + launched on `emulator-5554`; screenshot in `screenshots\m0-home.png` |
| Firebase project | ✅ `guardian-home` (`guardian-home-78c07`) — both app IDs registered, config in `app\google-services.json` |
| Firebase Auth | ✅ Email/Password + Anonymous enabled; console user `workspacerakibs@gmail.com` created |
| Realtime Database | ✅ `asia-southeast1`, locked→owner rules published; URL `https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app` |
| Cloud Storage | ❌ **blocked by Blaze requirement** → photos move to RTDB base64 (D13) |
| Admin SDK credential | ✅ `console\service-account.json` (git-ignored, contents never printed) |
| Real phone | ❌ not connected — deliberately deferred |
| Console (Next.js) | ✅ login + pairing + device list + Leaflet map + trail + presence + cadence/live controls; `next dev` on `127.0.0.1:3000` |
| M1 pairing | ✅ end-to-end: phone code → console claim → both sides show paired |
| M2 location | ✅ FGS + adaptive cadence + presence + trail + live mode verified on emulator |
| Rules test | ✅ owner 200 / stranger 401 (`console\scripts\rules-test.mjs`) |
| Location service | ✅ FGS running, notification visible, 14.59 MB APK, no crashes |
| Map + trail | ✅ live marker, ±5 m circle, 7-day trail, stale tint, presence strip |
| Live mode | ✅ console toggle → phone switches to `mode: live`, 20 s cadence, policy read fixed |
| On-demand photo | ✅ console request → CameraX capture → 17.6 KB JPEG → RTDB → gallery in <15 s |
| 3/day photo cap | ✅ console disables button at 3/3; device returns `QUOTA_EXCEEDED` on 4th |
| Real-phone battery ≤2.5 %/h | ❌ pending — real device needed (M5) |
| Real-phone screen-off camera | ❌ pending — emulator cannot prove OEM lock-screen camera behaviour |
| Alert full-screen + siren + ack | ✅ console press → alert in <3 s; tap → `seen`+`ackAt`; 60 s auto → `seen`+`AUTO_TIMEOUT` |
| Boot restart | ✅ reboot → BootReceiver fired, both services running with `code:BOOT_COMPLETED` |
| Signed release APK | ✅ `app-release.apk` **v1.0.3** 8.62 MB (versionCode 5), same key, installs + launches on emulator |
| Real-phone sign-off | ❌ pending — user installs APK, tests lock-screen alert / screen-off camera / 2 h battery |

---

## 2. Environment audit (verified, not assumed)

| Item | Finding |
|---|---|
| OS | Windows 11 build 26300 · drive `Z:` holds the project (71 GB free), `C:` 100 GB free |
| CPU / RAM | AMD Ryzen 5 5600G · 13.9 GB RAM |
| JDK | Eclipse Adoptium **JDK 21.0.10.7** |
| Android SDK | `C:\Users\UseR\AppData\Local\Android\Sdk` — pre-installed by Android Studio |
| SDK before this session | `platforms/android-36.1` only · `build-tools 36.1.0, 37.0.0` · `platform-tools` present |
| SDK **missing** before | any `system-images`, any AVD, `cmdline-tools` (no `sdkmanager` at all) |
| Emulator acceleration | **AEHD 2.2 installed and usable** → hardware acceleration works without Hyper-V/WHPX |
| Gradle | no binary on PATH, but distributions 8.5 and 8.9 already cached in `~/.gradle/wrapper/dists` |
| Flutter | not installed → Kotlin native chosen |
| Node | v22.23.4 + npm available (needed later for the Next.js console) |
| Network | reachable: `repo1.maven.org`, `services.gradle.org`, `firebase.google.com`, `dl.google.com` (~2.2 MB/s observed) |
| Connected devices | **none** (`adb devices` empty) |

---

## 3. Decision log

| # | Decision | Why | Alternatives rejected |
|---|---|---|---|
| D1 | Kotlin + Jetpack Compose (not Flutter) | JDK + SDK already present, Flutter not installed, best foreground-service control | Flutter |
| D2 | One APK with Target/Controller roles + separate Next.js console | One codebase, one signing pipeline | Two APKs |
| D3 | Firebase free tier (Auth, RTDB, Storage, FCM) | $0, realtime, no server to operate | Custom Node server, local-only Wi-Fi |
| D4 | Adaptive cadence **2 min moving / 10 min idle**, 20 s live session | 15 s continuous ≈ 8 %/h battery for near-duplicate data | Fixed 15 s |
| D5 | Console = Next.js 15 + Leaflet/OSM, runs locally | Server routes keep the admin credential off the client; no Maps API key | Plain HTML, Google Maps |
| D6 | Single-tier alert (full-screen + siren 60 s + vibration) | Enough for personal use | Escalation ladder |
| D7 | Cut safe zones, activity log, check-in, offline watchdog, DLQ, uptime monitoring | Personal project — they add work, not value (parked in `PLAN.md` §16) | Building the v2.0 feature set |
| D8 | **compileSdk/targetSdk 35** (not 36) | Only `android-36.1` (QPR preview) is installed; API 36 needs AGP 8.10+; nothing in the feature set needs 36 | compileSdk 36 (+newer AGP) |
| D9 | AGP 8.7.3 + Kotlin 2.0.21 + Compose BOM 2024.12.01 + Gradle 8.9 | All verified present in the real repos; Gradle 8.9 already cached → zero wrapper download | Bleeding-edge AGP 8.13 |
| D10 | Emulator (API 35, `google_apis`, x86_64) instead of the real phone for now | User's request; AEHD acceleration available; good enough for M0–M4 except battery/OEM behaviour | Real phone first |
| D11 | One doc: `PLAN.md` is the source of truth, `apktracker.md` is the log | Avoids the drift that two spec files caused (v2.0 had `ARCHITECTURE.md`) | Keep 2–3 docs |
| D12 | Photos capped **3/day/device**, retention **7 days** | Free-tier safety + privacy | Unlimited |

---

## 4. Timeline

### Step 49 - 2027-01-01 - Triple Volume Up on Notes sounds the PC/dashboard alarm (v1.4.2/21)

User request: pressing the Volume Up button 3 times inside the app (plain Notes screen) should ring the reverse alarm on the dashboard / PC — the same reverse siren as holding + for 2.5 s or "Sound PC alarm" (the "@siren" text idea was dropped). Phone-only change; no console, Firebase rules or npm changes. Phone APK becomes `releases\guardian-1.4.2.apk` (versionCode 21, versionName 1.4.2, same signing key `29c42b53...`, sha256 `508FE8D3...`); it installs over 1.4.1.

Phone (`app/src/main/java/com/guardian/app/MainActivity.kt`, `app/build.gradle.kts`):
- `MainActivity.dispatchKeyEvent`: while the plain Notes face is visible (`!showPanel`), every `KEYCODE_VOLUME_UP` is consumed (no volume change/HUD) and non-repeat `ACTION_DOWN` events are counted; 3 presses within a 1.5 s window invoke the latest `sendPcAlarm()` closure (same path as the FAB long-press / owner-panel button → `DeviceRepository.sendPhoneAlert()` writes `devices/{id}/phoneAlert {at, kind:"alarm", status:"pending"}`; toast "Alarm sent to PC" / "Alarm not sent"). Hold repeats are ignored. Owner panel and other screens are not touched: Volume Up works normally there.
- `GuardianRoot` passes Notes visibility and the alarm handler to the activity (`rememberUpdatedState` so `paired` is never stale).
- Owner panel tip updated: "holding + on the Notes screen for 2.5 seconds, or pressing Volume Up 3 times quickly, also sounds the PC alarm."
- `versionCode` 20 → 21, `versionName` 1.4.1 → 1.4.2.

Verification:
- `:app:assembleRelease` BUILD SUCCESSFUL; `releases\guardian-1.4.2.apk` 9,140,953 bytes, versionCode 21 / versionName 1.4.2, signer `29c42b53c5f8...` (same key), minSdk 26 / targetSdk 35.
- Android 15 emulator `guardian_api35` (linked test device `47bd8615-6e0a-4a66-999c-a9515a063a7b`, "Google sdk_gphone64_x86_64"): on Notes, media volume stayed 5 after volume-up presses (consumed, no HUD, no volume dialog); 2 presses → no alarm; 2 presses + 1 press after a >1.5 s gap → no alarm (window reset); 3 rapid presses → toast "Alarm sent to PC" and `phoneAlert {at, kind:"alarm", status:"pending"}`; the console dashboard tab showed the "Phone requested alarm — Received 0s ago from Google sdk_gphone64_x86_64" banner and the phone tab badge "ALARM REQUESTED"; "Stop alarm" cleared the banner and set `phoneAlert` `seen`/`ackBy:"console"`. On the owner panel volume up behaved normally (5 → 6) and the updated tip text was shown.
- Not yet tested on the real Xiaomi / HONOR hardware.

### Step 48 - 2027-01-01 - Dashboard "Stop sound" for the phone siren (v1.4.1/20)

User request: add a way to turn the phone sound alert OFF from the dashboard (previously the siren could only be stopped by the siren PIN on the phone or SMS `STOP <pin>`); do it now, no separate release cycle. Phone APK becomes `releases\guardian-1.4.1.apk` (versionCode 20, versionName 1.4.1, same signing key `29c42b53...`, sha256 `902F1A11...`); it installs over 1.4.0. No Firebase rules change, no new npm deps.

Phone (`app/src/main/java/com/guardian/app/`):
- `CommandForegroundService`: new command `stop_alert` (`payload.targetCommandId` = the alert command being stopped). `handleStopAlert()` calls the same stop path as the PIN keypad / SMS `STOP` (`AlertLauncher.stop`: siren off, alert notification cancelled, keypad screens dismissed), then in a transaction marks the target alert `seen` + `errorCode=REMOTE_STOP` + `ackAt` only while it is still `pending`/`ringing` (so a stop can never clobber a newer alert), and marks the stop command `done`.
- `GuardianMessagingService`: FCM `type=stop_alert` calls `stopIfStillValid(commandId)` for latency (same guard as alert ringing: honour only while that stop command is pending and unexpired), then starts the command service which records the final state in RTDB. Works while the screen is off and regardless of whether the keypad activity was shown.
- `app/build.gradle.kts`: versionCode 19 → 20, versionName 1.4.0 → 1.4.1.

Console (`console/`):
- `types.ts`: `AlertState` now carries `id` and `errorCode`.
- `useDashboard.ts`: alert command snapshot keeps `id`/`errorCode`; new `stopAlert(deviceId)` (online + active-alert guards, writes `{type:"stop_alert", payload:{targetCommandId}, status:"pending", createdAt, expiresAt:+60 s}` + `nudge()`), `alertStopBusy` state cleared when the alert leaves `pending`/`ringing` or after a 12 s safety timer, exposed as `alertStopBusy`/`onStopAlert`.
- `DashboardView.tsx`: **03 Alert & siren** — when an alert is pending or ringing, a green **Stop sound** button appears under Sound alert (shows "Stopping…" until the phone confirms, then the panel reads "Stopped from the dashboard. The phone is silent." and the chip "Stopped from dashboard"); `alertSummary`/`alertTone` handle `REMOTE_STOP`; helper `supportsRemoteStop(meta)` (versionCode ≥ 20 or appVersion ≥ 1.4.1). Older phones (≤ 1.4.0) see Stop sound disabled with "Stop from the dashboard needs phone app 1.4.1…" + the PIN / SMS fallback. Offline phone: Stop sound disabled, the offline block now adds that the siren keeps ringing until the code is entered on the phone. Mobile sticky bar swaps to a green **Stop sound** button while an alert is active and shows the stop-sent / stopped states. New inline `IconStop` in `components/icons.tsx`.

Verification:
- Android `:app:assembleRelease` BUILD SUCCESSFUL; `releases\guardian-1.4.1.apk` 9,140,949 bytes, versionCode 20 / versionName 1.4.1, signer `29c42b53c5f8...` (same key), minSdk 26 / targetSdk 35. Not yet installed on the real phones.
- Console `npx tsc --noEmit` exit 0, `npm run build` ✓ (routes unchanged). Playwright on a temporary test phone (app 1.4.1, via service-account REST; deleted afterwards): ringing → Stop sound enabled → click writes `stop_alert pending` with `targetCommandId`, button "Stopping…" disabled, notice "Stop sent…"; simulated phone handling (alert → seen/REMOTE_STOP, stop → done) → panel "Stopped from the dashboard", chip "Stopped from dashboard", Stop sound gone, Sound alert enabled again; pending alert (no keypad yet) also stoppable; PIN-stopped "Seen on phone" unchanged; app 1.4.0 phone shows disabled Stop sound + upgrade note; offline phone shows disabled Stop sound and the SMS/PIN reminder; 390×844 mobile bar swaps to Stop sound and shows Stopping… → Sound alert after stop, docW 375 (no overflow); phone-switch isolation verified (alert state does not leak to the Xiaomi tab); 0 console errors. Real phones: read-only check, test phone removed from `users/{uid}/devices` and `devices/` (Xiaomi `526582aa…` on app 1.4.0, HONOR `12ff4a9d…` sharing off, both untouched).

Limits: dashboard stop needs phone app **1.4.1** installed on the phone; 1.4.0 phones keep PIN / SMS `STOP <pin>` only. Offline phones cannot be stopped from the dashboard (internet command cannot reach them) — PIN or SMS `STOP <pin>`. `stop_alert` is a new command type the old apps ignore (they only handle pending `alert`/`photo`/`location_now`/`unpair`), so the console never shows Stop sound for them.

### Step 47 - 2026-12-30 - On-demand location + Live mode only (v1.4.0/19) — privacy indicators only while actually used

User request: make location and camera on-demand so Android's privacy indicators (green dot / camera icon) only appear when the app is actually taking a fix or a photo; keep the consent/cover/pairing/alarm behaviour and multi-device console intact; design choice delegated. Phone APK becomes `releases\guardian-1.4.0.apk` (versionCode 19, versionName 1.4.0, same signing key `29c42b53...`, sha256 `1B161C18...`); Firebase rules unchanged.

Android (`app/src/main/java/com/guardian/app/`):
- **Idle = nothing running.** `LocationForegroundService` rewritten to a live-only, time-boxed session (`startLive(ctx, liveUntil)`, `stop(ctx)`, `@Volatile isLiveRunning`; 20 s HIGH_ACCURACY updates; `FOREGROUND_SERVICE_TYPE_LOCATION`; started only when `policy.liveUntil` is in the future while sharing is on; auto-stops at the window end and clears the expired `policy/liveUntil` via transaction; `onDestroy` writes `alive=false`, `normalStop`, presence heartbeat). No idle/moving cadence, no initial-fix polling, no `debug/alive` from boot. `BootReceiver` only starts `CommandForegroundService`. `MainActivity` no longer starts location on enable-sharing / launch; Stop sharing stops live + clears `policy.liveUntil` + presence `off`; Owner panel drops "Restart location service", adds a "Background location" permission row + "Open app settings" and on-demand copy ("Location mode: On demand — idle / Live (temporary)").
- **Command listener FGS is `specialUse`** (manifest `camera|dataSync|specialUse` + `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`; `FOREGROUND_SERVICE_SPECIAL_USE`; runtime base type `SPECIAL_USE` on API 34+, `DATA_SYNC` on 29–33) so it never holds camera/location while idle → no privacy indicator, no Android 15 dataSync 6 h cap, allowed from BOOT_COMPLETED. `CommandForegroundService` now watches `policy` (liveUntil + sirenPin) and `applyLivePolicy()` starts/stops the live service; 60 s heartbeat re-applies it, writes `Presence.heartbeat(ctx, Presence.currentMode(ctx))` and `LocationStore.snapshot(ctx)`.
- **Get location now** (one-shot): console writes command `{type:"location_now", payload:{}, status:"pending", createdAt, expiresAt: created+90s}` + high-priority FCM nudge (unchanged `/api/notify`). `CommandForegroundService.handleLocationNow` (Mutex-serialised) checks sharing → permission → system Location switch → `LocationStore.canUseLocationNow` (fine/coarse && (app visible || `ACCESS_BACKGROUND_LOCATION`)), marks `running`, calls `OneShotLocation.get()` (races fused `getCurrentLocation` + fused updates + platform GPS/NETWORK listeners, 40 s timeout, wake lock, cleans up every listener in `finally`; no location FGS is started for one-shot), writes `location/current` + `location/trail` with `src:"now"` via `LocationStore.write`, then `done`; failures write `failed` + `errorCode` (`SHARING_OFF`, `NO_PERMISSION`, `LOCATION_OFF`, `NEED_BACKGROUND_LOCATION`, `NO_FIX`) and debug `lastAttemptOk=false/lastAttemptCode` without touching the last good fix.
- **Camera only during capture**: the listener is no longer a camera-type FGS. `handlePhoto` promotes to `SPECIAL_USE|CAMERA` (Q–33: `CAMERA`) just before `PhotoCapture.take` (`beginCameraCapture`), restores the base type in `finally` (`endCameraCapture`), and classifies failures: `QUOTA_EXCEEDED`, `NO_PERMISSION`, `CAMERA_BLOCKED` (SecurityException, or background + camera type refused on Q+), `CAMERA_ERROR:<Exception>:<msg>`. Android 14/15 refuse a background camera FGS start → `CAMERA_BLOCKED` with console guidance to open Notes and retry (android 12/13 may pass through the high-priority FCM exemption).
- New files: `AppVisibility.kt` (activity lifecycle callback, installed in `GuardianApp.onCreate`), `DeviceOps.kt` (`deviceRef`, `setCommandStatus`, `debug`, `clearLiveUntil`, `clearExpiredLiveUntil`), `LocationStore.kt` (permission helpers, `write`, `attemptStarted/attemptFailed`, `snapshot`, 7-day trail prune every 50 writes), `OneShotLocation.kt`, `NotesNotifications.kt` (channel `guardian_commands` "Background sync", ids 1002/1001). `Presence.currentMode` = `off` / `live` / `standby`; `GuardianPrefs.bumpFixCount`; `AndroidManifest.xml` adds `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_SPECIAL_USE`, special-use property. Version `19 / 1.4.0`.

Console (`console/`):
- `types.ts`: `LocDebug` gains `bgLocation`, `appVisible`, `fixSrc`, `lastAttemptAt/Ok/Code/Src`; new `LocationRequestState`; `LIVE_MINUTES = 30`; cadence list/types removed.
- `useDashboard.ts`: commands listener also tracks the latest `location_now` command (`locRequest`, reset on phone switch, gated by `boundDevice`); `requestLocationNow()` guards (offline / sharing off / already in-flight), writes the command + `nudge(deviceId, "location_now", cmd)`; `saveCadence` removed; `toggleLive` keeps 30-min window and guards offline; exposes `locRequest`, `locSending`, `onGetLocation`.
- `DashboardView.tsx`: **01 Location** gets "Get location now" in the map footer and the empty state (pending → "Locating…" spinner, disabled; failure banner explains each `errorCode`); status chip is "On demand · fix X ago" / "Live · fix X ago". **02 Location mode** replaces the cadence tiles with the on-demand story + timed "Start live mode · 30 min" / "Stop live mode now" card (copy says the phone's location indicator stays on for the window; auto-off at end) + "Allow all the time" hint when `debug.bgLocation` is false. Masthead: Location vital `Live / On demand / Stopped` and header line `live location / location on demand`. `buildDiagItems` adapted (location service idle/live, background location, last request, fixes with `src`; old request error row only when present). Old APK (1.3.x, presence mode `idle`/`moving`): shown honestly as "Always on / old app · tracks continuously" with an "Install 1.4.0" banner, the on-demand button disabled with reason, and diagnostics "Always-on service (old app)". Masthead "+ Add phone" and Photos device switcher untouched.
- `app/dashboard/media/page.tsx`: listener for the latest `photo` command → "Waiting for the phone to capture…", expired notice after 70 s, and plain-language failure (`CAMERA_BLOCKED`, `QUOTA_EXCEEDED`, `NO_PERMISSION`, raw text for old APKs).

Verification:
- Android: `:app:compileReleaseKotlin` + `:app:assembleRelease` BUILD SUCCESSFUL (only pre-existing deprecation warnings); `releases\guardian-1.4.0.apk` 9,140,953 bytes, versionCode 19 / versionName 1.4.0, signer `29c42b53c5f8...` (same as 1.3.1 → in-place update), manifest contains `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_SPECIAL_USE`, `CommandForegroundService foregroundServiceType=0x40000041` (camera|dataSync|specialUse) with `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`. Not installed on real phones yet → runtime behaviour of specialUse FGS, one-shot fix, Live mode and background photo still to be confirmed on the Xiaomi + HONOR.
- Console: `npx tsc --noEmit` exit 0; `npm run build` ✓ (routes unchanged). Playwright at 1440×900 / 768 / 390 (temporary device `testphone-ondemand-01` via service-account REST, deleted afterwards; real phones never triggered): idle-no-fix, idle-with-fix, pending (empty state + map footer "Locating…"), failed `NEED_BACKGROUND_LOCATION` (banner + bg hint + diagnostics), `done` fix with `src:"now"`, `live` (masthead Live, chip, Stop live mode), `live` with no fix yet (sweep, no locate button), old-APK state on the real Xiaomi (Always on, disabled button with reason, legacy diagnostics), phone-switch isolation (test-phone failure banner does not leak to Xiaomi; URL `?device=` correct), Photos `CAMERA_BLOCKED` message; click path on the test device wrote `location_now` pending (90 s expiry) + "Locating…" disabled + notice; 0 console errors; docW 1425 / 753 / 375 (no horizontal overflow); reduced-motion global rule unchanged.
- Real devices checked read-only afterwards: no `location_now` commands, `policy` null, mode `idle`, sharing true (both still on 1.3.1). Membership: Xiaomi `{addedAt:0, label:"My Xiaomi"}`, HONOR `{addedAt: ...}`. Not pushed to GitHub (user instruction); committed locally only.

Not done / limits: no new npm deps; Firebase rules untouched (already allowed command status/errorCode, `policy/liveUntil`, `debug`, `location` writes). Live mode from the console needs the phone to be able to start a location FGS from the background: "Allow all the time" + battery No restrictions (or opening Notes) is required — otherwise `debug/location.fgError` is reported and the dashboard shows the amber hint. Background photo capture on Android 14/15 will normally report `CAMERA_BLOCKED` unless Notes is open on screen. Old APK 1.3.x phones stay always-on until 1.4.0 is installed.

### Step 46 - 2026-12-29 - Multi-device console (2+ phones, per-phone switcher, global PC alarm; console only, no APK/rules change)

User request: pair two phones to one console and choose between them on the dashboard; free rein on architecture, do not break what works, single-phone UI unchanged. Phone APK stays `releases\guardian-1.3.1.apk`; Firebase rules unchanged.

What changed (`Z:\android_apk\console`):
- Membership stays `users/{uid}/devices/{id}`: new pairings write `{ addedAt }`, renames add `label`; legacy `true` entries are still accepted (and still grant phone access) and convert on first rename. `lib/devices.ts` = `parseDeviceEntries` (sorted oldest first, legacy handled), `deviceDisplayName` (label → model when several phones → name), `readDeviceParam`/`writeDeviceParam` (`?device=<id>`, survives refresh/bookmarks/Photos).
- `components/dashboard/useDashboard.ts`: per-phone metadata list; selection initialized from `?device=` only after the first membership read (so deep links are not wiped), then kept in the URL with `history.replaceState`; per-phone mini listeners (`presence`, `listener`, `phoneAlert`) for every linked phone + full telemetry only for the selected phone (egress guard); selection change resets telemetry and gates it through `boundDevice`, so switching phones never paints phone A's numbers under phone B; `claim()` now links + auto-selects the new phone and keeps existing devices; `unpair()` sends the same unpair command, removes only the selected phone, falls back to the next phone (or the original pairing screen at zero); `renameDevice()`; PC alarm now listens to `phoneAlert` on every linked phone, picks the freshest pending alert ≤60 s old, names the source phone in the banner, acks (`status:"seen"`, `ackBy:"console"` / `"auto"`) on the phone that actually requested it, marks >60 s pending alerts `expired`, and keeps a per-tab handled set so a lingering pending snapshot cannot re-ring after Stop.
- `components/dashboard/DeviceSwitcher.tsx` (new): horizontally scrollable phone rail (desktop tabs / mobile pills) with online dot, battery/sharing/last-seen status, red pulsing "Alarm requested" state, and "+ Add phone"; rendered only when 2+ phones are linked (Dashboard gates it; Photos gates it). DashboardView: phone rail under the header, masthead inline rename (pencil → Save/Cancel/Esc; empty label restores default name), `PairingView` gains an "adding" mode with Cancel that reuses the same claim flow, `MobileAlertBar` hidden while adding, footer copy scoped to the selected phone ("Unpair this phone", "...Other phones stay linked") and an "Add phone" button when only one phone is linked.
- `app/dashboard/media/page.tsx`: uses the shared device helpers + `DeviceSwitcher`, initialises from `?device=`, keeps `?device=` in sync, clears the previous gallery before loading the chosen phone, and Back to Dashboard returns to `/dashboard?device=<selected>`.
- `app/globals.css`: `.gd-scroll-x` quiet horizontal scrollbar for the rail; `app/icon.svg` (new, LogoMark glyph) removes the pre-existing `/favicon.ico` 404 in the console.
- `components/dashboard/types.ts`: `DeviceInfo`, `DeviceSummary`, `PcAlarm`; `components/icons.tsx`: `IconPlus`, `IconPencil` (inline SVG, no emoji, no new deps).

Verification (Playwright, authenticated; real Xiaomi `1dad0ca7-...` otherwise read-only):
- Single phone (unchanged layout): 1440x900 / 768x900 / 390x844, no rail, masthead "Notes phone", footer "Add phone" + "Unpair device / start fresh", 0 console errors, docW 1425 / 753 / 375 (innerWidth minus scrollbar). Rename exercised on the real phone's console entry: "My Xiaomi" saved → persisted → cleared with empty value ("Custom name cleared.", h1 back to "Notes phone"); the membership entry was then restored to its original legacy `true` value via the service account.
- Two phones: created a temporary second device (`testphone-2nd-01` + pairing code `864209`, sample presence/listener/location/policy) via service account and paired it through the real UI ("Add phone" footer → code → "Device paired."); verified real rules allowed `pairedAt` + `{addedAt}` write and old phone was untouched. Rail showed `Xiaomi 23053RN02I | 44% · ONLINE` and `Test Pixel 8 | 72% · ONLINE` with "+ Add phone"; new phone auto-selected, URL `?device=testphone-2nd-01`; masthead named "Test Pixel 8" (model fallback because both phones report name "Notes phone"); rename → "Test Pixel" propagated to masthead, rail, footer and DB (addedAt preserved); switching tabs reset telemetry correctly (44%/stale vs 72%/live trail); deep link reload kept the chosen phone; `?device=` round-trips Dashboard → Photos → Dashboard.
- Global PC alarm: alert pending on the test phone while the real Xiaomi was open → banner "Phone requested alarm / Received 0s ago from Test Pixel." + test tab "ALARM REQUESTED" (red pulse), real phone unaffected; Enable PC alarm sound → banner switched to "Ringing on this PC…"; Stop alarm → banner cleared and `phoneAlert` on the test phone became `{ status:"seen", ackBy:"console", ackAt }` (real phone's `phoneAlert` remained null); alert still shown after switching selection while ringing; stale pending alert (`at` 2 min old) was marked `status:"expired"` with no banner.
- Photos multi-device at 1440 and 390 (no page overflow; 375 docW): rail with fixed detail lines, selection updates `?device=`, real phone gallery showed 4 photos / "6 left today", test phone empty state; real "Take photo" never clicked. Photos single-device: no rail, "Notes phone", 0 console errors.
- Unpair fallback: "Unpair this phone" on Test Pixel → confirm dialog names "Test Pixel" → command `unpair` written to test phone, membership removed, selection fell back to the real Xiaomi, rail disappeared, single-phone footer copy restored, notice "Unpaired Test Pixel.", URL `?device=1dad...`, 0 console errors. Temporary test device + pairing record deleted afterwards; `users/NppGHLhry6TgtzBQmomnE1h9MAh2/devices` is back to `{ "1dad0ca7-...": true }`.
- `npx tsc --noEmit` exit 0; `npm run build` ✓ (routes `/`, `/dashboard`, `/dashboard/media`, `/login`, `/api/notify`, `/icon.svg`); dev server restarted on `http://127.0.0.1:3000` and final real-phone dashboard smoke check: 0 console errors.
- Follow-up (2026-12-30, after user could not find add-device): "+ Add phone" button moved into the visible top of the phone status card (`Masthead`, top-right of the status line; wraps below the status line on 390px) so it is above the fold at 1440/768/390; footer "Add phone" stays for single-phone. Verified: visible in first viewport at all three widths, opens `Setup · Add phone` pairing card with 4-tap instructions, Cancel returns to the dashboard with no state change, 0 console errors, tsc exit 0. Not pushed (user asked not to push).

Not done / limits: no APK or Firebase rules change; no new npm dependencies. The 1→0 phone unpair branch (original pairing screen) is unchanged logic but was not re-run live because unpairing the real phone would drop its console link. PC alarm ringing still lives on the dashboard route only (Photos has no alarm listener/audio, same as before). With 3+ phones the rail scrolls horizontally; it does not auto-scroll the selected pill into view on first paint. The 404 favicon is now fixed by `app/icon.svg`.

### Step 45 - 2026-12-29 - Project pushed to GitHub (`Rakibulislam-emon/gurdian_apk`)

- Initialized git in `Z:\android_apk` (branch `main`), added a proper `README.md` (project overview, layout, build/run steps, secret hygiene), extended `.gitignore` (`*.tsbuildinfo`, `.kotlin/`, `.firebase/`, `*.log`, `console/out/`).
- First commit `b69c9e0` ("Initial commit: Guardian Android app + Next.js console"), 118 files (~0.5 MB): `app/` sources, `console/` sources + scripts, `firebase/`, `gradle/` wrapper, docs, 8 screenshots. Pushed to `https://github.com/Rakibulislam-emon/gurdian_apk.git` (empty repo → `main` created, tracks `origin/main`).
- Verified not committed (still on disk, ignored): `guardian.jks`, `keystore.properties`, `local.properties`, `app/google-services.json`, `console/service-account.json`, `releases/*.apk`, `node_modules/`, `.next/`, build dirs, `.playwright-mcp/`. Scanned the index for passwords/private keys → none.
- Note: repo contents include `apktracker.md` / `PROBLEM-REPORT.md` (console account email, device IDs, test pairing codes, old test siren codes) and emulator screenshots — make the GitHub repo private if that matters.

### Step 44 - 2026-12-29 - Console UI redesign: dashboard, login, photos (frontend only, no APK change)

User request: redesign the console frontend (professional, responsive on every device) under the `ui-redesign` skill; presentational only, all data logic/routes/behaviour unchanged. Phone APK stays `releases\guardian-1.3.1.apk`; console still paired to real phone `1dad0ca7-cbad-4b85-8557-df085605a279`.

What changed (`Z:\android_apk\console`):
- Design system ("night-watch instrument"): `tailwind.config.ts` (ink/line/mist/signal/warn/danger/trail colors, Instrument Serif + Manrope + JetBrains Mono, shadow.panel/alarm, keyframes status-pulse / radar-sweep / alarm-flash), `app/globals.css` (blueprint grid, `.panel/.eyebrow/.field/.btn*/.cmd/.icon-btn`, Leaflet dark chrome + marker/ping CSS, reduced-motion override, dark autofill), `app/layout.tsx` (fonts via `next/font/google`, viewport themeColor, fixed blueprint layer), `components/icons.tsx` (LogoMark + inline SVG icon set; emoji removed), `lib/format.ts` (`ago`, `formatCoord`, `formatBytes`, `shortAgo`).
- Dashboard logic kept verbatim but split: `components/dashboard/types.ts`, `components/dashboard/useDashboard.ts` (all Firebase listeners/handlers + `dismissNotice`), `components/dashboard/DashboardView.tsx` (pure view), `app/dashboard/page.tsx` (thin wrapper). View: sticky header (brand, PC sound, Photos, Sign out) → device masthead with 6-cell vitals rail (Connection, Location, Battery, Network, Listener, Last fix) → `lg+` 12-col grid: `01 Location` map hero + `02 Tracking cadence` (3-tile radio: Faster 60 s/25 m, Balanced 120 s/50 m, Battery saver 300 s/100 m) | `03 Alert & siren` → `04 Location diagnostics` collapsible (`<details>`, open when `locProblem`) → footer unpair strip; sticky bottom sound-alert bar below `lg`. `CADENCES` reordered faster/balanced/saver with `DEFAULT_CADENCE_INDEX = 1` (no policy → Balanced, same effective default as before); policy writes still only `intervalMs/distanceM/updatedAt`.
- Map (`components/DeviceMap.tsx`): Esri `World_Dark_Gray_Base` + `World_Dark_Gray_Reference` tiles (CARTO `dark_all` rendered no visible tiles in the real browser), zoom control bottom-right, `MapBridge` recenters via `setView` and `invalidateSize` on resize, CSS marker + pulsing ping + trail glow; attribution `Esri, HERE, Garmin, © OpenStreetMap contributors`.
- `app/login/page.tsx` restyled (brand panel + sign-in form, same logic) and `app/dashboard/media/page.tsx` restyled (same header/brand, segmented Back/Front camera, 2/3/4-col gallery, FRONT/BACK badge on thumbnail, Esc/backdrop lightbox, empty state; same logic).

Bugs caught and fixed during QA:
- Tailwind opacity modifiers on rgba tokens (`ring-signal/70`, `bg-ink-950/80`, `hover:bg-ink-850/60`, ...) failed the CSS build with "class does not exist" → replaced by hex-token modifiers or arbitrary `rgba(...)` values.
- Leaflet panes (z-index 400–1000) painted over the sticky header (z-40) when scrolled → `.leaflet-container { isolation: isolate; z-index: 0 }` + `isolate` on the map wrapper.
- Mobile: masthead meta truncated mid-word → wrapped items with dot separators; diagnostics heading wrapped to 3 lines → tighter tracking + neutral "Details" chip hidden below `sm`; PC-sound header button hidden while no device is paired; photo caption truncated the camera name → moved to a badge on the thumbnail.

Verification (Playwright, authenticated; real paired phone touched read-only):
- Real dashboard at 1440x900 / 768x1024 / 390x844: 0 console errors, no horizontal overflow (docW 1425 / 753 / 375 = innerWidth minus scrollbar); map tiles loaded (30 tiles, zoom 16, all complete; labels Shaukrabad/Green Road), marker + 3-point trail; trail toggle 3 → 1 → 3 paths; diagnostics `<details>` opens/closes with real rows (Service Running, Foreground start OK, Permission Fine, Location switch On, Provider Fused (OK), Request sent 32 min ago, Fixes received 3, Provider availability Available, Battery optimisation Unrestricted); keyboard focus ring visible on brand/buttons/map; `prefers-reduced-motion: reduce` emulated → animation-duration 1e-06s, iteration 1.
- Hard-to-reach states rendered with a temporary `app/zz-preview/page.tsx` (deleted after QA) supplying sample props to `DashboardView`: live+trail, stale (amber chip/marker, "Ringing on phone" chip, Last SMS), alarm (sticky "Phone requested alarm" banner with "Enable PC alarm sound" + "Stop alarm", phone offline → "Sound alert (phone offline)" + "Blocked — phone is offline" + SMS-trigger-not-set-up copy), offline-sms (SMS `RING 2468` copy + Last SMS), stopped ("Location sharing is disconnected on the phone", map/cadence/diagnostics hidden), waiting (radar sweep, GPS-off warning, diagnostics auto-open, Live mode countdown, ringing alert), pairing + 6-digit code, loading. Checked at 1440 / 768 / 390.
- `/login` at 1440 / 768 / 390 and `/dashboard/media` at 1440 / 768 / 390 (2 real photos in gallery; lightbox opens on thumbnail click, Escape closes it; autofilled inputs now dark). Real "Take photo" was not clicked.
- `npx tsc --noEmit` exit 0; `npm run build` ✓ (routes `/`, `/dashboard`, `/dashboard/media`, `/login`, `/api/notify`); production `next start` re-checked at 1440 / 390 with 0 console errors; dev server restored on `http://127.0.0.1:3000`.

Not done / limits: no APK or Android change; no new npm dependencies; map tiles + Google fonts are remote (free) and need internet; Sound alert / Save code / cadence / Live mode / Unpair were not exercised on the live device during UI QA (they were verified earlier on the emulator in Step 43).

### Step 43 - 2026-12-29 - v1.3.1/18: stop sharing truly disconnects + real-phone location diagnostics/initial fix/fallback

User report (Bangla/English): after "Stop sharing" the Permissions rows still said "granted" and should show disconnected; map showed on emulator but not on the real Xiaomi.

What changed:
- **Stop sharing now disconnects everything visible**:
  - `MainActivity.stopSharing()` additionally writes `Presence.heartbeat(context, "off")` after stopping the location service; `CommandForegroundService` heartbeat passes mode `"off"` while `GuardianPrefs.isSharing` is false (stays online for alerts, but no longer pretends to be in location mode).
  - `Presence.heartbeat` now also writes `presence.sharing = GuardianPrefs.isSharing(context)`.
  - Owner panel: permission rows are only "connected/granted" while `paired && sharing`; when sharing is off ALL rows (Location, Camera, SMS trigger, Notifications) show **disconnected**, Device status shows Location "disconnected", and the Sharing card copy says sharing is disconnected. New "Location check" card (only while sharing is on) shows Location service (running / stopped by phone), Phone Location (GPS) on/off, Last GPS fix age, with "Open phone Location settings" button when the system location switch is off and "Restart location service" when the phone killed the service.
  - **Service-alive stamp**: `GuardianPrefs.locationServiceSeenAt` is refreshed by the location service on create/request/fix/heartbeat and cleared to 0 in `onDestroy`; if it is 0 or older than 20 min while sharing is on, the panel shows "stopped by phone" + Restart button instead of falsely claiming "running".
  - Dashboard (`console/app/dashboard/page.tsx`): live-subscribes to `meta/sharing`; `sharingOn = sharingFlag !== false && presence.sharing !== false && presence.mode !== "off"`. When off: badge shows "sharing off", map/trail/Cadence are hidden and replaced by "Location sharing is disconnected on the phone" card. When on: map appears as before. Also live-subscribes to `debug/location` + `debug/lastError` and shows a "Location diagnostics from the phone" panel (service state, foreground start, permission fine/coarse, phone Location switch, fused/fallback provider, request time/mode/interval, fixes count/last fix/provider/accuracy, provider availability, last error).
- **Real-phone location robustness + diagnostics (`LocationForegroundService.kt`)**:
  - Writes small fields to `devices/{id}/debug/location` at every stage: `onCreateAt,alive,fusedOk,fine,coarse,locationEnabled,gpsEnabled,networkEnabled,ignoringBatteryOpt,sdk,model,startAt,fgOk,fgError,requestAt,requestOk,requestError,mode,intervalMs,callbackAt,available,availabilityAt,fixAt,fixCount,fixProvider,fixAcc,initialSource,platformFallback,platformProviders,lastError,lastErrorAt,destroyedAt,normalStop,taskRemovedAt` (+ `at`, `version`).
  - `onStartCommand` wraps `startForeground` and `startLocationUpdates` in try/catch (a refused FGS start no longer crashes the process; recorded as `fgError`/`lastError` and stops itself).
  - **Initial fix**: once per service start calls `fused.lastLocation` (if <15 min), `fused.getCurrentLocation(PRIORITY_HIGH_ACCURACY, maxUpdateAge 30 s, 45 s timeout)` and platform `getLastKnownLocation` (GPS/NETWORK, <15 min) so the map shows immediately even while idle cadence is 10 min / 50 m displacement.
  - **Platform fallback**: if Play Services fused client is unavailable or request throws (some Xiaomi/Honor ROMs), registers platform `LocationManager` GPS/NETWORK updates directly; availability callback recorded.
  - `onDestroy` records `alive=false, normalStop, destroyedAt` and writes presence mode `"off"` if the service was killed unexpectedly while sharing was wanted; `onTaskRemoved` records `taskRemovedAt`.
  - `DeviceRepository.reportError` also mirrors errors to `devices/{id}/debug/lastError` (owner-readable), so "Location service: ..." failures surface on the dashboard.
  - Version bumped to `versionCode = 18`, `versionName = "1.3.1"`.

Verification (emulator-5554, upgraded 17 -> 18 over paired device `47bd8615-...`):
- Before enabling: owner panel rows Location/Camera/SMS trigger/Notifications all `disconnected`; Device status Location `disconnected`; dashboard badge `sharing off` + "Location sharing is disconnected on the phone" card, old map hidden.
- Tapped Enable sharing (notification permission dialog allowed): `meta.sharing=true`, `presence {mode:"idle",sharing:true}`, `location/current` fresh (lat 23.8219983, lng 90.4219983, acc 5 m, provider fused, initialSource getCurrentLocation); `debug/location` showed `alive=true, fgOk=true, fine=true, locationEnabled=true, requestOk=true, fixCount=3`; dashboard showed `live · fix 26s ago`, `±5 m`, map + trail + collapsed diagnostics.
- Tapped Stop sharing: all 4 rows `disconnected`; `debug/location {alive:false, normalStop:true, destroyedAt}`, `meta.sharing=false`, `presence {mode:"off",sharing:false,online:true}`; dashboard showed `sharing off` + disconnected card, map hidden.
- Simulated phone kill (`adb shell am stopservice .../LocationForegroundService` while sharing on): panel Location check showed "Location service: stopped by phone", warning + "Restart location service" button; `debug/location {alive:false, normalStop:false}`, presence mode `off`. Tapped Restart: service `alive:true`, `initialSource=getCurrentLocation`, fixCount 4, fresh `location/current`, presence back to `mode:"idle"`; panel returned to "running / 0 min ago (±5 m)".
- Emulator unpaired via `unpair-device.mjs`; console mapping now empty so the dashboard shows the "Pair your phone" form for the real phone. Not yet tested on the real Xiaomi (build not yet installed there).

Checks run: `npx tsc --noEmit` exit 0; `:app:assembleRelease` BUILD SUCCESSFUL (only the existing deprecated `Icons.Filled.ArrowBack` warning); `releases\guardian-1.3.1.apk` built (9,124,225 bytes, sha256 `973B538BA917E08208DD1EB45C44003003BF8C68816A0F9E0436E32CB4DA9DED`, signer `29c42b53...`, versionCode 18 / versionName 1.3.1, label Notes, package com.guardian.app). Note: an earlier 1.3.1 build (hash `BE066867...`) was superseded by the service-alive/restart addition; same versionCode/versionName.

### Step 42 - 2026-12-29 - 4 taps (was 7) + v1.3.0/17 release + real-phone map diagnosis

- Hidden-panel gesture reduced from 7 taps to **4 taps** on the "Notes" title within ~2.5 s: `NotesScreen.kt` (`taps >= 4`, Toast "Notes ready" on the 4th; 3 taps then pause resets silently), `MainActivity.kt` KDoc, dashboard copy ("4 times", "4 taps"). Supersedes the 7-tap wording in Step 41.
- Version bumped to `versionCode = 17`, `versionName = "1.3.0"`; `:app:assembleRelease` BUILD SUCCESSFUL; `releases\guardian-1.3.0.apk` (9,107,841 bytes, sha256 `75300E1A83A385ABFB5AA7E7118BDC225E1D9126D8EF430EA664582E4746E2F0`, signer `29c42b53...`, label Notes, package com.guardian.app). Installed over 16 on emulator (Notes/pairing preserved); 4 taps opens panel, 3 taps + pause does not; Version line 1.3.0. `npx tsc --noEmit` exit 0.
- Map behavior confirmed OK on emulator: after pairing (`pair-device.mjs`) + Enable sharing, `location/current` + trail appeared and Leaflet/OSM map rendered (`live · fix 21s ago`, `±100 m`, trail 1); dashboard renders map only when the selected device has `location/current` (by design, not a bug).
- Real-phone map failure diagnosis (no adb on Xiaomi `72eb7e16-...`, model Xiaomi 23053RN02I, v1.3.0/17): `meta.sharing=true`, location permissions granted, presence online with fresh heartbeat, `listener.online=true`, `meta.lastCrash` absent, `debug/triggers {sms:false}`, but `location` stayed absent for 2.5 min of 20 s polling. Presence is kept alive by `CommandForegroundService`, so it does not prove `LocationForegroundService` ran or received fixes. Earlier reinstalls created fresh device nodes (`1dad0ca7-...` sharing=false, `86019d7b-...`, `12ff4a9d-...` HONOR NIC-LX2). Ruled out: crash upload, pairing/license, offline. Suspects: MIUI preventing the location FGS, `startForeground`/fused request throwing, phone Location switch off, or GMS fused provider not delivering; Step 43 adds on-phone diagnostics + initial fix + platform fallback to resolve/identify this.

### Step 41 - 2026-12-28 - PENDING BATCH (no version bump / not in `releases\`): presence fix, offline sound-alert block, Notes cover, reverse siren

Status: source complete and verified on emulator. `app/build.gradle.kts` is still `versionCode = 16`, `versionName = "1.2.3"`; test builds were installed on `emulator-5554` only. **`releases\guardian-1.2.3.apk` is still the old build and does NOT contain any Step 41 change.** Final bump/build waits for the user's confirmation that the update list is complete.

What changed:
- **Presence bug (phone online only while location sharing was on)**:
  - New `Presence.kt` (`Presence.heartbeat(context, mode)`): writes `presence/{online:true,lastSeen,battery,charging,net,mode}` and registers `presence.online = false` `onDisconnect`; read helpers.
  - `CommandForegroundService` now publishes `Presence.heartbeat` every 60 s and immediately whenever `.info/connected` returns true (in addition to its existing `listener` heartbeat). `LocationForegroundService.writePresence` delegates to `Presence.heartbeat`. `DeviceRepository` gained `observeConnection`.
  - Phone owner panel reads the live local `.info/connected` state for its online line and `presence.mode` for idle/gps. Console badges/banner use `presence.online || listener.online`, so an online phone no longer shows offline while sharing is off.
- **Console sound alert blocked while offline** (`console/app/dashboard/page.tsx`):
  - When `!(presence.online || listener.online)`: button disabled, label `Sound alert (phone offline)`, amber `Blocked - phone is offline`, and `sendAlert()` itself refuses to write a command. Verified with emulator offline after force-stop.
- **"Notes" cover app** (hidden owner panel):
  - App label/launcher icon/theme switched to Notes (`strings.xml`, `colors.xml`, `drawable/ic_launcher_foreground.xml`, `themes.xml` `Theme.Notes` light paper; manifest MainActivity + FullScreenAlertActivity use it). Tunnel/package stays `com.guardian.app`, so update installs keep data/pairing.
  - New `NotesStore.kt` (SharedPreferences JSON notes) and `NotesScreen.kt`: plain paper Notes list with relative timestamps, empty state, FAB, full-screen auto-save editor (title/body, back/check), per-note delete (long-press + dialog), Delete all + About dialogs; no Guardian/pairing/permission/siren wording on visible cover screens.
  - Hidden owner panel: 7 silent taps on the "Notes" title inside a 2.5 s window (uptime clock; Toast "Notes ready" only on the 7th, partial taps reset silently) switches to `OwnerPanel` in `MainActivity.kt`; back returns to Notes. Panel has device status, Sharing & alarm (Enable/Stop sharing, Test siren, Sound PC alarm), pairing code, Offline SMS trigger, permissions (incl. camera grant), app info, battery guide.
  - All ongoing notifications/channels rewritten neutral: "Notes sync active" / "Background sync"; alarm channel "Alarm" / "Reminders and alarm alerts"; lock screen title "Notes is locked", prompt "Enter your 4-digit PIN", neutral keypad with 4 dots, wrong PIN shakes + "Wrong PIN - try again" and keeps ringing. `OemGuideScreen` says Notes.
  - `FullScreenAlertActivity` rewritten as `NotesLockScreen`; edge-to-edge + light status/nav icons on both activities. Alarm keypad correct PIN now returns to the ordinary Notes list (`EXTRA_SHOW_NOTES`) even if the owner panel was open when the alarm rang.
- **Reverse siren (phone -> PC)**:
  - `DeviceRepository.sendPhoneAlert()` checks live `.info/connected` first and returns false when offline (never queues); otherwise writes `devices/{id}/phoneAlert = {at, status:"pending", kind:"alarm"}`. Rules updated (`firebase/database.rules.json`, deployed via `node scripts/deploy-rules.mjs`) to allow the device write.
  - Trigger: hold the round `+` FAB for 2500 ms (progress ring + haptic; toast "Alarm sent to PC" / "Alarm not sent"), or panel button "Sound PC alarm".
  - Dashboard subscribes to `phoneAlert`: renders a red "Phone requested alarm" banner with `Stop alarm`; "Enable PC alarm sound" unlocks browser Web Audio once and shows "PC sound ready"; ringing uses a warbling oscillator loop until Stop or after a 2-minute safety auto-stop; alerts older than 60 s are marked `expired` and never ring; Stop marks `{status:"seen", ackAt, ackBy}`. Full copy/instructions on dashboard updated to Notes 7-tap flow.
  - `registerDevice` meta name now "Notes phone".

Emulator verification (test builds still 16 / 1.2.3, `emulator-5554`):
- Cover home shows only Notes / empty state / FAB; created note "Buy" via editor persisted across relaunch and listed with relative time; old unpaired Guardian UI is gone.
- 7 quick taps on the title opened Owner panel; pairing with `pair-device.mjs 279345` linked device; panel showed Linked, presence online with sharing off, then after Enable sharing; later after Wi-Fi+data off showed offline; after reconnect showed online again (presence + listener both refreshed).
- Reverse siren panel button wrote `phoneAlert {kind:"alarm",status:"pending",at}`; dashboard showed red banner; "Enable PC alarm sound" -> "PC sound ready" + "Ringing on this PC"; `Stop alarm` wrote `{status:"seen",ackBy:"console",ackAt}` and banner cleared. Holding `+` 2.8 s sent a new alert (dashboard banner `0s ago`); short tap opened the editor; holding `+` while Wi-Fi+data were off did not write `phoneAlert`.
- Offline console state: after force-stop + Wi-Fi/data off, dashboard showed offline, `Sound alert (phone offline)` disabled + `Blocked - phone is offline`; after reconnect showed online and enabled.
- Dashboard "Sound alert" sent an alert to the paired emulator: `FullScreenAlertActivity` showed "Notes is locked" keypad; Back did not leave; wrong PIN showed "Wrong PIN - try again"; correct PIN stopped it and returned to the Notes list (owner panel had been open before).
- Offline SMS `RING` (Wi-Fi+data off) opened the same neutral Notes lock screen; offline PIN stopped it and returned to Notes. Dashboard alert status updated to `seen`.
- Emulator was unpaired afterwards; console mapping is back to only the real Xiaomi (`55fd8fbe-...`, old 1.2.2/15) and emulator left unpaired.
- Not explicitly waited out on emulator: 2-minute PC auto-stop and >60 s stale-alert expiry (logic present in `page.tsx`; tsc clean).

Checks run: `:app:compileReleaseKotlin` and `:app:assembleRelease` BUILD SUCCESSFUL (warnings: deprecated `Icons.Filled.ArrowBack` in `MainActivity.kt`/`NotesScreen.kt` only); `npx tsc --noEmit` exit 0; Firebase rules deployed, live rule includes `phoneAlert`; test APK output at `app\build\outputs\apk\release\app-release.apk` (not copied to `releases\`).

### Step 40 - 2026-12-28 - v1.2.3: incoming-call siren trigger removed (SMS only)

User decision: **remove the incoming-call siren trigger** — not needed. SMS is the only offline siren trigger now.

Android (`versionCode = 16`, `versionName = "1.2.3"`):
- Deleted `CallTriggerReceiver.kt`; removed `READ_PHONE_STATE` permission and the `PHONE_STATE` receiver from `AndroidManifest.xml`.
- `DeviceRepository.kt`: removed `RING_ON_CALL` pref, `ringOnCall`/`setRingOnCall`, and the `SelfUnpair` reset line; `reportTriggers(sms)` now writes only `{sms, at}` (no `call`).
- `MainActivity.kt`: removed the incoming-call Switch, `phoneGranted`, `requestPhonePermission` launcher, "Phone (call trigger)" permission line, and the fallback tip; "Offline siren trigger" card now shows only SMS status + `Set up` + a one-line hint. `Switch` import removed.
- Console `app/dashboard/page.tsx`: `Triggers` type loses `call`; status line is now "Offline SMS trigger ready on the phone: ✓/✗" with SMS-only not-set-up instructions; offline banner no longer mentions the call trigger. `npx tsc --noEmit` exit 0.

Emulator verification (v1.2.3 / 16, `emulator-5554`):
- Installed over 1.2.2; pairing screen shows current UI: Permissions card = Location, Camera, SMS trigger, Notifications — no Phone line, no incoming-call card/switch.
- `dumpsys package` has no `READ_PHONE_STATE`; manifest merger has no `CallTriggerReceiver`.
- Paired via `pair-device.mjs 558634`; `debug/triggers` = `{sms:false, at}` (no `call` key); `Set up` → Allow → "SMS trigger is ON", triggers `{sms:true, at}`.

Artifact: `Z:\android_apk\releases\guardian-1.2.3.apk` (9,058,473 bytes, versionCode 16, same `guardian.jks` cert `29c42b53…`).
- **User action (real Xiaomi):** install `guardian-1.2.3.apk` over the existing app. Offline siren = SMS only: save code in dashboard while online → Offline siren trigger → Set up (App info → ⋮ → Allow restricted settings → Grant SMS) → send `RING` from another phone; stop with `STOP <code>` or keypad.

### Step 39 - 2026-12-28 - v1.2.2: SMS permission out of "Enable Guardian" + guided Restricted-settings setup

User reported: tapping **Enable Guardian** on the sideloaded APK made the SMS permission fail (MIUI/HyperOS "Restricted settings" wall), and even granting SMS inside the app felt too complex. Fix: keep SMS out of the one-tap onboarding and give it a separate, self-explanatory setup card; incoming-call trigger remains the zero-wall offline fallback.

Android (`versionCode = 15`, `versionName = "1.2.2"`):
- `MainActivity.kt`:
  - `startSharing()` ("Enable Guardian") now requests only Location + Camera + Notifications. `RECEIVE_SMS` is never in that batch (so onboarding cannot break on it).
  - New **"Offline siren trigger"** card: status dot + `SMS trigger is ON` / `SMS trigger is not set up` + `Set up` button; incoming-call Switch + tip.
  - `Set up` requests `RECEIVE_SMS` on its own; if denied or blocked, a guide dialog opens: 1) Open App info, 2) ⋮ top-right, 3) Allow restricted settings, 4) come back → Grant SMS (plus a Bangla line). `Open App info` jumps to the app's system details page; the card polls permission state every 2 s so returning to the app updates it.
  - Screen is now vertically scrollable; Permissions card labels updated ("SMS trigger").
  - `LaunchedEffect(paired, smsGranted, ringOnCall)` reports `reportTriggers(...)` to Firebase.
- `DeviceRepository.kt`: `reportTriggers(sms, call)` writes `devices/{id}/debug/triggers` (`sms`, `call`, `at`) so the console shows what actually works offline.
- `MainActivity.kt` permission polling also refreshes `phoneGranted`.
- Note: Android/HyperOS does not allow bypassing restricted settings for sideloaded apps — the one-time App-info toggle is the only legitimate path; the UI now walks the user through it instead of failing silently.

Console:
- `app/dashboard/page.tsx`: subscribes to `debug/triggers`; shows **"Offline triggers ready on the phone: SMS ✓/✗ · Call ✓/✗"** under Last SMS and warns when neither is active; offline banner distinguishes SMS-not-set-up from normal. `npx tsc --noEmit` exit 0.

Emulator verification (v1.2.2 / 15, `emulator-5554`):
- Upgraded from 1.2.1 over the top; paired via `pair-device.mjs 987747`; `debug/triggers` = `{sms:true, call:false}` with SMS granted.
- `pm revoke RECEIVE_SMS` → app restarted → card shows "SMS trigger is not set up" + `Set up`; triggers = `{sms:false, call:false}`.
- Tap `Set up` → system SMS dialog → **Don't allow** → guide dialog with 4 steps + Bangla text; `Open App info` opens Guardian App info; back → Guide → `Grant SMS` → **Allow** → card shows "SMS trigger is ON", triggers back to `{sms:true,...}`.
- Revoked SMS + Notifications + Camera + Location, tapped **Enable Guardian** → dialogs shown only for Camera, Location (precise), Notifications; **no SMS dialog**; final state: Camera/Location/Notifications granted, `RECEIVE_SMS: granted=false`; "All set — sharing is on" shown.

Artifact: `Z:\android_apk\releases\guardian-1.2.2.apk` (9,074,929 bytes, versionCode 15, same `guardian.jks` cert `29c42b53…`).
- **User action (real Xiaomi):** install `guardian-1.2.2.apk` over the existing app → open app. `Enable Guardian` no longer asks for SMS. For SMS siren: scroll to **Offline siren trigger** → `Set up` → if the system blocks it: `Open App info` → ⋮ → Allow restricted settings → back → `Grant SMS` → Allow. Then in dashboard confirm "SMS ✓". Or simply turn on **Incoming-call trigger** (no restricted settings needed) and call the phone from another phone.

### Step 38 - 2026-12-21 - v1.2.1: offline SMS diagnostics, code-free RING, incoming-call trigger

Real phone still had no `policy` (default code `0000`), the user confirmed the default code was not the issue: **offline SMS trigger did not ring the phone**. v1.2.1 makes the offline path diagnosable and adds a second offline trigger.

Android (`versionCode = 14`, `versionName = "1.2.1"`):
- `SmsLog.kt` (new): every SMS the trigger sees is stored in `GuardianPrefs` (`lastSmsAt`, `lastSms` summary shown on the phone) and written to `devices/{id}/debug/lastSms` (`at`, `sender`, redacted `body`, `result`, `uid`) — queued offline and flushed on reconnect by RTDB persistence. Digits in the body are replaced with `#` so the siren code never leaves the phone.
- `SmsTriggerReceiver.kt` rewritten: logs first (also when unpaired/empty), results `NO_BODY`, `NOT_PAIRED`, `RING_OK`, `RING_WRONG_CODE`, `STOP_OK`, `STOP_WRONG_CODE`, `NO_MATCH`. **`RING` with no code now starts the siren** (plus `RING <pin>` and `GUARDIAN RING`); `STOP <pin>` still requires the correct code, so the person holding the phone cannot stop it by texting.
- `CallTriggerReceiver.kt` (new) + `READ_PHONE_STATE`: opt-in toggle in the app — any incoming call (`ACTION_PHONE_STATE_CHANGED`, `EXTRA_STATE_RINGING`) rings the siren while paired. Works offline and needs no SMS permission; logs `RING_OK_CALL` (`body=CALL`). Caller number is not inspected (needs restricted call-log permission).
- `MainActivity.kt`: paired card shows **"Last SMS"** (`result · redacted body · HH:mm`, or "none yet" + hint that the SMS never reached the app), refreshed every 3 s; "Ring on incoming call" `Switch` (requests `READ_PHONE_STATE` on enable); "Phone (call trigger)" permission line; offline SMS hint `RING` / `STOP <code>`.
- `GuardianPrefs`: `ringOnCall`, `lastSmsAt`/`lastSms` getters/setters + `clearLastSms`; `SelfUnpair.run()` resets `ringOnCall` and clears the last SMS.
- `AndroidManifest.xml`: `READ_PHONE_STATE`, `CallTriggerReceiver` for `android.intent.action.PHONE_STATE`, updated SMS comment.
- `firebase/database.rules.json`: `devices/$d/debug` writable by the device owner (`meta/ownerUid == auth.uid`); deployed (`deploy-rules.mjs` PUT 200).

Console:
- `app/dashboard/page.tsx`: subscribes to `devices/{id}/debug/lastSms`; siren card shows "Last SMS seen by the phone (syncs after reconnect): RESULT · BODY · ago" or "none yet — no SMS has reached the app"; offline banner + help text now say `RING` (or `RING <pin>`) starts, `STOP <pin>` stops. `npx tsc --noEmit` exit 0.

Emulator verification (v1.2.1 / 14, `emulator-5554`):
- Paired via `pair-device.mjs 666671` (script now also writes `pairedAt`); set `policy/sirenPin = "0069"` via new `set-node.mjs`.
- **Important finding:** when `sirenPin` was written while the phone was already offline, the cached pin stayed `0000`; `STOP 0069` was recorded as `STOP_WRONG_CODE` and did not stop the siren. After reconnect the listener cached `0069`. **Rule: save the code in the console while the phone is online, then go offline.** (`debug/lastSms` exposed this immediately.)
- Network off (`Active default network: none`), app backgrounded: SMS `RING` → "Siren is ringing" notification posted; `STOP 1111` ignored; `STOP 0069` → siren stopped, notification gone, launcher on top (no stale keypad).
- In-app "Test siren" with network off: `1111` → "Wrong code — the siren keeps ringing.", notification persists; `0069` → MainActivity on top, notification gone.
- Incoming-call trigger: toggle on (READ_PHONE_STATE granted), network off, `adb emu gsm call 01700000000` → "Siren is ringing" notification posted; `adb emu gsm cancel`; `STOP 0069` SMS stopped it.
- On-phone "Last SMS": `STOP_OK · STOP #### · 21:32`; `debug/lastSms` synced to RTDB after reconnect (`result: STOP_WRONG_CODE` / `STOP_OK`, body redacted).
- Unpair: `unpair-device.mjs` sends `unpair` command + removes `users/.../devices/{id}`; emulator shows new code `605 584`, node `pairedAt: null`, `policy`/`location` absent; console mapping left with only the real phone `90e62c17…`.

Artifact: `Z:\android_apk\releases\guardian-1.2.1.apk` (9,058,491 bytes, versionCode 14, same `guardian.jks`); console dev server left running on `http://127.0.0.1:3000`.
- **User action (real Xiaomi, v1.2.0 → v1.2.1 update install):** open Guardian → dashboard (code must be saved while phone is online) → "Siren code" `0069` → Save → wait ~10 s → turn off Wi-Fi + mobile data (keep cellular on — airplane mode disables SMS too) → from another phone send plain SMS `RING` → siren rings → `STOP 0069` or keypad `0069` stops it. If "Last SMS" says "none yet", SMS never reached the app: enable "Ring on incoming call" and call the phone instead. When SMS arrived but says `RING_WRONG_CODE`/`STOP_WRONG_CODE`, the phone cached a different code (set it while online).

### Step 37 - 2026-12-21 - v1.2.0 tested on emulator + 3 bugs found and fixed

Testing (emulator `emulator-5554`, release v1.2.0 / versionCode 13):
- **Console siren code**: saved `0069` in the dashboard card -> `devices/<id>/policy/sirenPin`; offline SMS hint shows `RING 0069` / `STOP 0069`. `npx tsc --noEmit` exit 0.
- **In-app "Test siren" with Wi-Fi + data OFF**: keypad opens, notification "Siren is ringing" posted; wrong code `1234` -> "Wrong code - the siren keeps ringing", siren + notification continue; Volume Down/Up and Back do nothing; correct `0069` stops the siren, clears the notification, returns to `MainActivity`.
- **Offline SMS trigger (Wi-Fi + data OFF, `Active default network: none`)**: `RING 1111` ignored (no notification); `RING 0069` rings + posts ongoing notification; background activity launch is BAL-blocked by Android 15, so tapping the notification opens the keypad; wrong code keeps ringing; `0069` stops. `STOP 1111` ignored; `STOP 0069` stops. `STOP` also stops an alert started from the console.
- **Console -> background phone "Sound alert"**: phone on launcher -> console click -> FCM + RTDB both handled -> notification posted, command `ringing`; tap notification -> keypad; wrong code keeps ringing; `0069` -> notification gone, only `MainActivity` in the stack, command `seen` + `errorCode=PIN_OK`.
- **Offline location** (live mode ON): network cut, `adb emu geo fix 90.4200 23.8200` then `90.4220 23.8220`. Firebase trail stayed at 8 points while offline; on reconnect it jumped to 12. The queued points kept their capture time (`at=...856004`, `at=...876021`) and got `ts=...910780` / `...910784` on flush (lags 54.8 s and 34.8 s). An earlier unplanned offline window also replayed with `at` = capture, `ts` = reconnect (140 s lag). Console shows the replayed points ("fix 10s ago", trail 12) using `at ?? ts`.
- **Unpair with final build**: console -> pairing form with "Device unpaired"; phone immediately shows a fresh `PAIR WITH THE CONSOLE` code (in-process `UnpairSignal` path); device node: `location` ABSENT, `policy` ABSENT, `pairedAt` null, `meta.sharing` false. Console left with zero devices and emulator left **unpaired** so the pairing form is ready for the real Xiaomi.

Bugs found during this test and fixed (same versionCode 13, rebuilt):
1. **Stale keypad after the correct code** - a blocked background launch still leaves an `ActivityRecord` in the stack; it is only instantiated when it surfaces. It showed a fresh keypad (siren already stopped) after the correct code was entered in another instance. Fix: `FullScreenAlertActivity` has a global `isRinging` flag set by `AlertLauncher.ring` (`beginRinging()`); `onCreate`/`onNewIntent` finish immediately when `isRinging` is false; `acknowledge()` clears the flag and finishes all live instances. Stale screens can never restart or show a keypad for a stopped siren.
2. **Late/duplicate FCM nudge could ring after ack/expiry** - FCM TTL is 120 s, alerts expire at 60 s. `GuardianMessagingService` now reads `commands/{id}` and rings only when `status == "pending"` and not expired (rings anyway if the state cannot be read, so a real alert is never missed). Verified: re-sending `/api/notify` for a `seen` command returns `ok:true` and produces no siren/notification.
3. **One location point left after unpair** - `SelfUnpair` cleared `location` before stopping the location FGS, so one in-flight fix landed after the wipe. Fix: stop `LocationForegroundService` first, wait 1 s, then `resetForUnpair()` (also `AlertLauncher.stop` first so a ringing siren cannot be stranded by the PIN reset to `0000`). Re-verified: `location` ABSENT after unpair.

Final artifact: `Z:\android_apk\app\build\outputs\apk\release\app-release.apk` (v1.2.0, versionCode 13, 9,058,473 bytes, signed with the same `guardian.jks`). Console dev server left running on `http://127.0.0.1:3000`.
- **User action (real Xiaomi):** install `app-release.apk` over v1.1.5, open Guardian -> pairing code -> enter it in the dashboard -> "Enable Guardian" (now also asks for SMS permission) -> set the siren code in the console -> test "Test siren (code stops it)" on the phone and SMS `RING <code>` / `STOP <code>` with mobile data off. Camera stays parked for now.

### Step 36 - 2026-12-21 - MVP pivot: offline siren + offline location, v1.2.0 (versionCode 13)
- User parked the camera work; the MVP is now (1) a siren that keeps ringing until the 4-digit code is entered and (2) location recording, both working fully offline.
- Siren design: the code is set from the console (`devices/<id>/policy/sirenPin`), cached on the phone in `GuardianPrefs` (default `0000`) so the keypad works with no internet. Siren lives in the `Siren` object (not the activity); no 60 s auto-stop; Back/Home/volume keys do not stop it. Offline triggers: SMS `RING <pin>` / `STOP <pin>` (optional `GUARDIAN` prefix, wrong code ignored, only when paired) and an on-phone "Test siren" button.
- Android changes:
  - `Siren.kt` (new earlier): `object` with `start(context)` / `stop()`; max alarm volume, `ToneGenerator` loop (`TONE_CDMA_ALERT_CALL_GUARD`), looping vibration; idempotent `start()`.
  - `AlertLauncher.kt` (new): single entry point `ring(context, commandId)` -> `beginRinging()`, `Siren.start`, `AlertNotification.show`, `startActivity(FullScreenAlertActivity)` with `NEW_TASK|SINGLE_TOP|CLEAR_TOP|REORDER_TO_FRONT`; `stop(context)` -> `Siren.stop`, `AlertNotification.cancel`, `FullScreenAlertActivity.stopActive`.
  - `AlertNotification.kt`: high-importance ongoing notification "Siren is ringing" with full-screen intent + tap-to-open keypad; `cancel(context)`.
  - `FullScreenAlertActivity.kt`: rewritten as a 4-digit PIN keypad; wrong code shows "Wrong code - the siren keeps ringing" and clears entry; correct code -> `seen` + `ackAt` + `errorCode=PIN_OK`, stops siren, cancels notification, finishes; Back and volume keys consumed; `singleTop` + `onNewIntent`; `onDestroy` deliberately does not stop the siren.
  - `SmsTriggerReceiver.kt` (new): `SMS_RECEIVED` receiver, regex `^(GUARDIAN\s+)?(RING|STOP)\s+(\d{4})$`, PIN must equal cached `sirenPin`, only when paired. Manifest: `RECEIVE_SMS` permission + receiver (`BROADCAST_SMS`), alert activity `launchMode=singleTop`.
  - `AlertStopReceiver.kt`: routes to `AlertLauncher.stop(context)`.
  - `GuardianApp.kt`: `Firebase.database.setPersistenceEnabled(true)` before any DB use so offline location points and command acks are queued on disk and flushed on reconnect.
  - `LocationForegroundService.kt`: each fix carries `"at" to System.currentTimeMillis()` (real capture time) next to server-resolved `ts`; trail pruning uses `at ?: ts`; policy listener calls `keepSynced(true)` and caches `sirenPin`.
  - `CommandForegroundService.kt`: listens to `policy/sirenPin` (cached to prefs), `handleAlert` sets `ringing` + calls `AlertLauncher.ring`; old inline notification/startActivity code removed.
  - `MainActivity.kt`: `RECEIVE_SMS` added to the one-tap permission list, "SMS siren command" permission line, "Test siren (code stops it)" button when paired; `DeviceRepository.kt`: `SelfUnpair` calls `AlertLauncher.stop`, resets cached pin to `0000`, and clears `policy` on unpair.
  - `app/build.gradle.kts`: `versionCode = 13`, `versionName = "1.2.0"`.
- Console changes:
  - `app/dashboard/page.tsx`: `Policy.sirenPin`, "Siren code (4 digits)" input + "Save code", current code shown; offline banner shows the SMS hint with the current code (`RING <pin>` / `STOP <pin>`); `Current`/`TrailPoint` gain `at?: number`; trail sort, stale check and "fix X ago" use `at ?? ts`.
  - `components/DeviceMap.tsx`: `TrailPoint` adds optional `at`.
- Build note: same gradle file-lock routine (`gradlew --stop`, delete stale intermediates if `mergeDexRelease` is locked); build succeeded in ~30 s.

### Step 35 - 2026-12-09 - real unpair handshake (console -> phone), v1.1.4
- User report: after "Unpair device / start fresh" on the dashboard, the phone still said "This device is linked", never showed a pairing code, yet presence kept showing online.
- Cause: the dashboard only deleted `users/{consoleUid}/devices/{id}` (its bookmark). Nothing told the phone, and `GuardianPrefs.paired` stayed true, so `MainActivity` never re-entered pairing mode; `LocationForegroundService` kept writing presence.
- Added a real handshake:
  - Console: `unpair()` writes `devices/{id}/commands/{uuid}` `{type:"unpair", status:"pending"}` **before** removing the bookmark (rules already allow that via the mapping).
  - Device service: new `"unpair"` branch → marks the command done, `SelfUnpair.run()`, `UnpairSignal.fire()`, `stopSelf()`.
  - `SelfUnpair`: clears `meta.sharing`, sets `presence.online = false`, deletes `location`/`media`, resets prefs (`paired=false`, `sharing=false`), stops both FGS.
  - UI: `UnpairSignal` (in-process listener set) + a command listener as backup when the service was killed; either path sets `paired=false`, which restarts `LaunchedEffect(retryKey, paired)` and mints a fresh code.
- Two races found and fixed while testing:
  1. Clearing `commands` inside the handler deleted the command before the screen's listener saw it → app stayed "linked". Commands are no longer wiped; they are marked `status = "done"` instead, and listeners only react to `pending`.
  2. A stale `pending` unpair command re-fired on every launch, clearing the new code and leaving a blank screen. Same fix: status gate + `markCommandDone()`.
- Verified on emulator 1.1.4 end-to-end: console Pair → device linked; console Unpair → device screen immediately shows a new code (107324), presence `online:false`, console back to the pairing form; re-pair works.
- Also observed: the **real Xiaomi is now registered** (`devices/5fad6967…`, ownerUid `6I10uBO0…`, model `Xiaomi 23053RN02I`, v1.1.2) — the rules fix from Step 34 worked. It has no live pairing code because its prefs still say `paired=true` from an older attempt (v1.1.2 has no unpair handler), so its UI shows "This device is linked".
- Emulator left **unpaired** on purpose so the single-device console shows the pairing form for the real phone.
- **User action:** clear Guardian's app data (or uninstall) on the Xiaomi, install v1.1.4, open it → code appears → enter it in the console.

### Step 34 - 2026-12-09 - REAL-PHONE CAUSE FOUND: ownerless meta node locked the device out
- The Xiaomi (v1.1.2) uploaded the missing message: `Firebase Database error: Permission denied`, `users/6I10uBO0xZUD2T5ztUf30q8luoI3/lastError`. So diagnostics work; auth works (that write succeeded).
- Root cause found in live data: `devices/5fad6967-a290-4abd-99cc-cb35737f7855/meta` contained **only** `{"sharing":false}` — no `ownerUid`, no `createdAt`, no model. That is the phone's half-created node.
  - Rules allowed a write at `meta` when `!data.exists()`. A stop-sharing write (`meta/sharing = false`) therefore landed *before* `registerDevice()` claimed the node, creating an ownerless `meta`.
  - From then on `registerDevice()`'s `updateChildren` saw `data.exists() == true` but `data.child('ownerUid') == null != auth.uid` → **Permission denied**, forever, on every launch. The emulator never hit it because its meta was created in one full write.
- Fix 1 (rules, deployed live): `devices/$d/meta .write` is now `auth != null && (!data.exists() || !data.child('ownerUid').exists() || data.child('ownerUid').val() == auth.uid)` — an unowned node can be claimed; a stranger still cannot take an owned one.
  - Deployed with new `console/scripts/deploy-rules.mjs` (Admin OAuth → `PUT /.settings/rules.json`), verified by reading the live rules back.
  - Gotcha: an OAuth token with only the `firebase.database` scope is treated as a *client* and hits the rules; include `userinfo.email` (like `wipe-all.mjs`) for admin bypass.
- Fix 2 (data): deleted the orphan nodes (`devices/5fad…`, test leftovers) with `console/scripts/delete-orphans.mjs` so the phone starts from a clean first run.
- Fix 3 (app, v1.1.3): `setSharing()` now writes `ownerUid` in the same `updateChildren` as `sharing`, so a stop-sharing tap can never create an unowned meta again. `reportError()` also stamps `deviceId`.
- New regression test `console/scripts/claim-test.mjs`: orphan `meta/sharing` write (200) → owner claim (200) → stranger claim (401). **PASS**. This is the exact phone scenario, so it cannot silently regress.
- Built signed **v1.1.3 (versionCode 9)**, installed over the emulator app (pairing kept), launches clean, presence online, permissions still granted.
- Console side note: `users/NppGHL…/devices/<id>` mapping was missing, so the dashboard listed no device; restored it (the pairing flow writes this when a code is redeemed, so new pairings are unaffected).
- **User action:** reinstall is NOT required for the phone fix — the rules change is server-side. Open Guardian once; it should register and show a pairing code.

### Step 33 - 2026-12-09 - v1.1.2: UI errors now self-report; real-phone issue still open
- User confirmed the **camera works on the real device**; webcam passthrough into the emulator was abandoned (QEMU `camera.provider.ranchu` cannot read frames from the USB camera: `qemuRunQuery failure`, `captureFrameForCompressing: nullptr`). Emulator is back on `emulated` cameras.
- Honest status given to the user: the original real-phone "Connection problem / Firebase database error" was **never reproduced or fixed** — every fix so far was verified on the PC emulator only, and the Xiaomi has never registered in Firebase.
- Added `DeviceRepository.reportError(message)`: writes `users/{anonUid}/lastError` (device's own node, allowed pre-registration), falling back to `pairing/diag_{deviceId}` if auth fails. `MainActivity.fail()` sets the UI error and launches the report. All error assignments now go through `fail()`.
- Added read-only `console/scripts/read-error.mjs` (admin token; prints newest reported errors from `users/*/lastError` and `pairing/diag_*`).
- Compile gotcha: a `pairing/*` literal inside a KDoc block comment opened a nested comment and swallowed the rest of the file (`TEN_MINUTES` unresolved, "Unclosed comment"). Reworded to "any pairing node".
- Built signed **v1.1.2 (versionCode 8)**, installed on emulator-5554, launches with no crash. Offline test could not trigger an error (RTDB served from local cache), so the report path is compiled but not yet exercised live.
- **Next:** user installs v1.1.2 on the Xiaomi, opens it; read `node console/scripts/read-error.mjs` for the exact message.

### Step 32 - 2026-12-08 - virtual phone paired end-to-end + stale error card fixed
- User asked to open the **PC emulator**, not the console. Booted `guardian_api35` (`emulator-5554`), installed the release APK, launched Guardian **v1.1.0**, read pairing code **225359** from a screenshot, and paired it from the PC browser dashboard.
- Enabling Guardian produced three runtime dialogs. The taps on the dialog buttons did not register in the right positions, so permissions were granted deterministically with `adb shell pm grant` (fine/coarse location, camera, notifications). Tapped "Enable Guardian", presence became `online · idle`, sharing on, all three permissions granted. Console dashboard showed `online / idle / 100% / wifi`, live fix ±5 m, trail 1 point, map rendered.
- **UI bug found and fixed:** after the first denied permission attempt, the red "Connection problem / Location permission is required to share" card stayed on screen even after all permissions were granted. `requestPermissions` now clears `error = null` on the granted branch. Bumped to **v1.1.1 (versionCode 7)**, rebuilt, reinstalled over the running app (pairing + prefs preserved). Verified: no error card, all permissions granted, sharing on, no FATAL in crash buffer.
- Added read-only admin helpers: `console/scripts/status.mjs` (paired devices + meta/presence), `check-rules.mjs` (live rules). Fixed `find-pairing.mjs`: the rules deny reading the `pairing` root with a client token, so it now uses an Admin OAuth2 token (`access_token=`), same as `wipe-all.mjs`.
- **Next:** user's real Xiaomi still unpaired; the earlier "Firebase database error" report needs the exact message from the phone screen. Emulator is available on this PC as the known-good reference.

### Step 31 - 2026-11-29 - v1.1.0: fresh start, one phone, one-tap permissions, 10 photos/day
- User decisions locked: **one device only**, wipe all old data, **10 photos/day**, one click grants all three permissions.
- Wipe script `console/scripts/wipe-all.mjs`: a client token cannot delete RTDB roots (rules only grant leaf writes), so it mints a service-account **OAuth2 access token** (`access_token=`, not `auth=`) that bypasses rules. Removed **3 devices** (Xiaomi `5fad6967...`, old emulator `b202d5df...`, test `c71ca629...`) and **7 pairing codes**; `devices` and `pairing` now read `null`. Console account untouched.
- Android: `PHOTOS_PER_DAY = 10`; `handlePhoto(commandId, facing)` now reads `payload/facing` from the command instead of hardcoding `back`; version bumped to **v1.1.0 / versionCode 6**.
- MainActivity: the post-pairing button is now **"Enable Guardian"** and states plainly that one tap grants Location + Camera + Notifications and starts sharing.
- Console: pairing form renders only when there are **zero** devices; device selector removed; "Unpair device / start fresh" added. Media page: front/back toggle saved in `localStorage`, cap constant `PHOTO_CAP = 10`, single device shown as text, counter shows `n/10`.
- Verified: `npm run typecheck` clean; signed v1.1.0 APK installs + launches on emulator-5554 with empty crash buffer; browser (signed in) shows "Pair your phone", `0/10 today`, and the front/back toggle.
- Docs updated: `PLAN.md` locked decisions §1 (rows 6 and 12) and photo-cap references; `INSTALL.md` permissions + photos sections.

### Step 30 - 2026-11-29 - Console password reset
- User could not recall the console password (it was generated once in Step 18 and intentionally never stored). Added `console/scripts/reset-password.mjs`: mints a custom token with the Admin credential, exchanges it for an ID token, calls `accounts:update` with a fresh 24-char random password, then proves it with `accounts:signInWithPassword`.
- Reset for `workspacerakibs@gmail.com` (uid `NppGHLhry6TgtzBQmomnE1h9MAh2`); verification sign-in returned OK. The new password was shown to the user once and **is not written to any file** - rerunning the script always issues a new one.
- Also noted: `localhost:3000` resolves to `::1` and hits `Z:\customer-baki-tracker`, while the Guardian console listens on `127.0.0.1:3000` only - use the IPv4 URL until one of them moves ports.

### Step 29 - 2026-11-29 - v1.0.3: remote crash capture + two more crashes fixed
- User reports the app **still closes immediately when opened** on the Xiaomi, and there is no adb access to that phone. Instead of guessing, crash self-reporting was added:
  - `GuardianApp` (new `Application`, registered as `android:name=".GuardianApp"`) installs `CrashLog.install()` before any activity exists.
  - `CrashLog` writes the trace (version, model, sdk, thread, full stack) to `filesDir/last_crash.txt` and calls `fd.sync()`, because a dying process cannot finish a network write.
  - On the **next** launch, `CrashLog.uploadPending()` writes it to `devices/{id}/meta/lastCrash` and deletes the file only if the write succeeded. `meta` was chosen because the device already has write access there - no rules change needed.
  - The flush is driven from `GuardianApp.onCreate` (via an `AuthStateListener`, 15 s cap) **and** from `MainActivity` after sign-in, because a launch-loop crash would otherwise kill the app before the activity ever finished composing and the trace would never leave the phone.
- `registerDevice()` now uses `updateChildren` instead of `setValue`: it refreshes `appVersion`/`versionCode` every launch (the console used to show a stale version forever) and no longer wipes `lastCrash` or resets `sharing` to true.
- **Bug introduced and caught by testing:** the new `createdAt` read in `registerDevice()` is denied on a fresh install (read is only allowed once `meta/ownerUid` exists), which showed up as "Permission denied" on the app screen. Fixed with `runCatching { ... }.getOrDefault(true)`.
- **Second real crash found and fixed** (reproduced on emulator via `adb logcat -b crash`): `ForegroundServiceStartNotAllowedException: FGS type dataSync not allowed to start from BOOT_COMPLETED!` - Android 15 forbids `dataSync` from `BOOT_COMPLETED`, and the throw happens inside `onStartCommand`, so the receiver's try/catch could never stop it. `startAsForeground()` now returns `Boolean`, catches the refusal, posts an "Open Guardian to resume" notification, and `onStartCommand` does `stopSelf()` + `START_NOT_STICKY` instead of killing the process.
- Built signed **v1.0.3 (versionCode 5)**, same `guardian.jks` key (SHA-256 `29c42b53...8084c8`), 8.62 MB.
- **Verified on emulator-5554:** clean install launches, pairing code shown, crash buffer empty; `adb shell am crash` then relaunch produced `meta/lastCrash` in RTDB with the full stack, and `meta.appVersion` now reads `1.0.3`. Test device `c71ca629-e80a-42ce-b01f-4c7f7b85b0ae` is paired to the console.
- **Next:** install v1.0.3 over v1.0.2 (no uninstall, keeps pairing) and open it twice; then read `devices/5fad6967-a290-4abd-99cc-cb35737f7855/meta/lastCrash` for the real cause.

### Step 28 — 2026-11-29 · Console restart after another shutdown
- Dev server exited on PC shutdown. Tail of its log showed a `)}` Unexpected-token error on `dashboard/page.tsx:302` — this was a Fast Refresh snapshot taken mid-edit while the multi-device pairing fix was being applied, not a real defect (typecheck clean; log ended with `GET /dashboard 200`).
- Verified current `page.tsx` has no stray `)}`, `npm run typecheck` clean. Cleared nothing this time; restarted `npm run dev -- --hostname 127.0.0.1 --port 3000`. All routes `/login`, `/dashboard`, `/dashboard/media` return 200.

### Step 27 — 2026-11-28 · Launch crash fixed (missing FGS permission)
- After installing v1.0.1, user reported the app closes immediately on open. Root cause: changing `CommandForegroundService` to `foregroundServiceType="dataSync"` requires `FOREGROUND_SERVICE_DATA_SYNC` permission on API 34+; without it, starting the service throws SecurityException and crashed MainActivity on launch.
- Fix: added `<uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />`. Also wrapped all service-start calls in try/catch in MainActivity and BootReceiver so a service failure can never crash the UI again.
- Rebuilt signed release **v1.0.2 (versionCode 4)**, same key. Verified on emulator: uninstalled old release, installed fresh, launched → top activity `com.guardian.app/.MainActivity`, no FATAL/SecurityException/FGS errors.

### Step 26 — 2026-11-28 · Real-phone bug fixed: command service never started
- User reported from Xiaomi: photo capture doesn't work and alert makes no sound. RTDB inspection: all 4 commands (2 photo, 1 alert) still `status=pending`, no media. But presence=online with a real Bangladesh GPS fix and `sharing=true` — so `LocationForegroundService` runs.
- Root cause: `CommandForegroundService` was declared `foregroundServiceType="camera"`, which **requires CAMERA permission to start on API 35**. On the phone, Location was granted but Camera wasn't, so MainActivity's `if (camera granted) start(CommandService)` gate left it never running → photo + alert (both handled there) stayed pending forever.
- Fix: changed the service to `foregroundServiceType="dataSync"` (no camera permission needed to start). Now starts whenever paired; alerts work without camera. `handlePhoto` checks CAMERA and returns `NO_PERMISSION` gracefully instead of failing generically. Removed camera gates in MainActivity and BootReceiver.
- Rebuilt signed release **v1.0.1 (versionCode 3)**, same keystore signature — installs as an upgrade over v1.0.0. User must reinstall APK; no re-pairing needed (local prefs preserved).

### Step 25 — 2026-11-28 · Real phone paired (Xiaomi) + multi-device pairing fix
- User installed the signed release APK on a real phone (Xiaomi 23053RN02I). Phone generated pairing code **489765**, device id `5fad6967-a290-4abd-99cc-cb35737f7855`.
- Tried to read the pending code from RTDB with the Admin credential — got 401: rules grant `.read` at `pairing/$code`, not at the `pairing` root, so bulk listing is denied. Correct approach is to enter the code in the console (or read the specific code node), which is what we did.
- The console's pairing form was hidden whenever any device existed (`deviceIds.length === 0` guard) — a real bug for adding a second device. Fixed: pairing section now always renders. Typecheck clean, verified both form + device list show together.
- Paired via `console\scripts\pair-device.mjs 489765`: read `pairing/{code}` with owner token, wrote `users/{uid}/devices/{deviceId}=true` + `pairing/{code}/used=true` (both HTTP 200). Console now lists the Xiaomi phone (offline, no location yet — permissions/share not started on phone).
- Console restarted (dev server had been cancelled on PC shutdown) and verified all routes 200.

### Step 24 — 2026-11-21 · Console restart after PC shutdown
- On shutdown the `next dev` process exited code 4; its log showed one `SyntaxError: Unexpected end of JSON input` on `/dashboard` plus one 500.
- Investigated: no `JSON.parse` anywhere in our own source (grep found matches only inside `node_modules`). Later requests in the same log returned 200, so the error was transient — abrupt shutdown interrupting a request / a corrupted `.next` dev cache, not an app bug.
- Fix: cleared `console\.next` cache and restarted `npm run dev -- --hostname 127.0.0.1 --port 3000`. Verified `/login`, `/dashboard`, `/dashboard/media` all return 200; fresh server log has 0 JSON errors and 0 500s.

### Step 23 — 2026-11-20 · M5 code complete ✅ (release + boot + safety), real-phone sign-off pending
- **Code review first:** fixed a real bug where the "Retry" button on the connection-error card only cleared the error but never re-ran sign-in/registration. Added a `retryKey` so it actually retries.
- Added safety escapes for the alert: volume keys / Back now stop it (`ESC_KEY`); ADB broadcast kill switch `com.guardian.STOP_ALERT` (best-effort — on this emulator the manifest receiver was enqueued to 0 receivers, so documented but not depended on). Fixed a **write-cancellation bug**: `acknowledge()` used a coroutine that `onDestroy()` cancelled before the `seen`/`ackAt` write landed — changed to fire-and-forget `updateChildren()`.
- Added `BootReceiver` (BOOT_COMPLETED + LOCKED_BOOT_COMPLETED) restoring only what was already on (paired + camera permission + sharing). Added `OemGuideScreen` with per-brand battery/background steps, reachable from the app's Build card.
- Generated `guardian.jks` (RSA 2048, 10 000 days) + `keystore.properties` (git-ignored, 32-char random password never printed). Added a signing config gated on the properties file. Had to strip a UTF-8 BOM from the properties file or the key names didn't parse.
- **Signed release APK**: `app\build\outputs\apk\release\app-release.apk` — **8.61 MB**, signature verified via apksigner (SHA-256 `29c42b53…8084c8`), `versionName=1.0.0`, `versionCode=2`, package `com.guardian.app`.
- **Verified:** release APK installs + launches on emulator with no crashes; screenshot `screenshots\m5-release.png` shows a fresh pairing code and "Battery & background guide" button. **Boot restart verified:** after `adb reboot` with no manual launch, logcat showed `Start proc com.guardian.app/.BootReceiver`, and both `CommandForegroundService` + `LocationForegroundService` were running with `code:BOOT_COMPLETED`.
- Wrote `INSTALL.md` (install, pair, permissions, OEM battery guide, usage, privacy, troubleshooting, keystore backup warning).
- **Pending real phone:** lock-screen alert wake, screen-off camera, 2 h battery ≤2.5 %/h, OEM battery exemption. User will install and test; report errors for rebuild.
- **M5 code phase complete.** All five milestones implemented; only real-device sign-off remains.

### Step 22 — 2026-11-20 · M4 VERIFIED ✅ (alert: full-screen + siren + vibration + seen)
- Android: `FullScreenAlertActivity.kt` — full-screen above lock screen (`setShowWhenLocked`/`setTurnScreenOn`, FLAG_KEEP_SCREEN_ON), red ALERT UI with "I'M SAFE — STOP" button, ToneGenerator alarm (STREAM_ALARM @100), repeating vibration waveform, 60 s hard auto-stop. Writes `status: ringing` on open, `status: seen` + `ackAt` (or `AUTO_TIMEOUT`) on close.
- `CommandForegroundService`: `alert` command → launches the activity; 10/hour rate limit defence in depth.
- Manifest: added `VIBRATE`, `DISABLE_KEYGUARD` permissions and the activity (showOnLockScreen/turnScreenOn/excludeFromRecents).
- Console: red "🚨 Sound alert" button on the dashboard, live status listener (`sending → ringing → seen`), disables while ringing, offline warning.
- Build ✅ **15.02 MB**, installed, launched. Screenshot `screenshots/m4-alert.png` (full-screen alert rendered).
- **Verified two paths:** (1) console press → top activity became `FullScreenAlertActivity` within ~3 s, siren/vibration active; (2) tap "I'M SAFE" → command `status=seen` + `ackAt` set with no error code; (3) 60 s auto-timeout → `status=seen` + `errorCode=AUTO_TIMEOUT`. Console shows "seen ✓". `rules-test.mjs` still owner 200 / stranger 401 PASS.
- **M4 complete.** Next: M5 (release — BOOT_COMPLETED restart, OEM battery guide, signed release APK, INSTALL.md, keystore backup) — only after your go-ahead.

### Step 21 — 2026-11-20 · M3 VERIFIED ✅ (on-demand camera → RTDB → gallery)
- **Emulator cameras confirmed** (`dumpsys media.camera`: front + back, `/dev/video0`). No physical webcam attached to the PC (`Win32_PnPEntity` camera query empty). The `emulated` camera works for the whole pipeline; a real webcam can be used later with `-camera-back webcam0` / `-camera-front webcam0`.
- Android: `PhotoCapture.kt` (CameraX 1.3.4, 1080 px JPEG ≤120 KB + 320 px thumb, base64), `CommandForegroundService.kt` (camera-type FGS, RTDB child listener for commands, 3/day device cap, TTL check, honest `status`/`errorCode`), `GuardianMessagingService.kt` (FCM = wake-up nudge only; RTDB remains source of truth), `FirebaseTokenStore.kt`.
- Console: `/dashboard/media` gallery — request button, 3/day counter, thumbnails + lightbox, 7-day filter; linked from `/dashboard`.
- Build ✅ **15.02 MB**, installed, launched. 
- **Four real bugs found and fixed by testing:**
  1. FGS type `camera` requires `CAMERA` permission at start → crash on API 35. Fixed: permission flow + UI "Grant camera permission" button; service only starts when granted.
  2. Rules lacked `doneAt` write child → status update denied. Added + republished.
  3. `orderByChild("ts")` query needed `.indexOn` → replaced with client-side count over `media` children (no index needed).
  4. `context.display` throws `UnsupportedOperationException` in a Service → fixed target rotation to `ROTATION_0`.
- **Verified:** photo command → `status=done`, 17,586-byte JPEG base64 in `media`, gallery shows image within ~15 s. 4th command → `failed QUOTA_EXCEEDED` (device-side cap). Console button disabled at 3/3. `rules-test.mjs` still owner 200 / stranger 401 PASS.
- **M3 complete.** Next: M4 (alert: full-screen + siren + vibration + `seen`) — only after your go-ahead.

### Step 20 — 2026-11-20 · M2 VERIFIED ✅ (location + map + trail)
- Android: `LocationForegroundService.kt` — foreground FGS type `location`, `START_STICKY`, partial wake lock, ongoing notification ("Location sharing is on / Tap to stop"), FusedLocationProviderClient with adaptive cadence (2 min moving / 10 min idle / 20 s live / 10 min low battery), 50 m displacement filter, 15-min heartbeat, `onDisconnect → offline`, 7-day trail pruning every 50 writes. Motion is speed-based (≥1.4 m/s); Activity Recognition deferred.
- `MainActivity.kt` gained a **sharing toggle** with runtime permission requests; state persisted in `GuardianPrefs`, restored on restart.
- Build ✅ **14.59 MB** APK, installed + launched. Screenshots: `m2-sharing.png` (off), `m2-live.png` (on), `m2-online.png` (online·idle), `m2-final.png` (online·live).
- Console: Leaflet + OpenStreetMap map (`components/DeviceMap.tsx`), live marker + accuracy circle + 7-day trail polyline + stale tint, presence strip (online/mode/battery/net/last-seen), cadence selector, 30-min live-mode toggle. Typecheck clean.
- **Two real bugs found and fixed by live testing:**
  1. `lateinit callback` used before init in the service → crash on first start. Initialized `LocationCallback` in `onCreate`.
  2. Rules let the device *write* presence but not *read* its own node (read ACL only covered console users) → UI showed "offline" and live mode never applied. Extended `.read` to include `devices/$d/meta/ownerUid == auth.uid`.
  3. Console could not write `policy` (cadence/live mode) — rule only allowed the device uid. Extended `.write` for `policy` and `commands` to also allow users listed in `users/{uid}/devices/{d}`; tightened `commands/{c}/status|errorCode|ackAt` to device-only; `media` now device-only.
- Rules republished twice (both verified by surviving F5). `rules-test.mjs` still: **owner 200 / stranger 401 → PASS**.
- Live verification: console toggled live mode → phone `presence.mode = "live"`, injected Dhaka fix `(23.814, 90.416)` landed in `location/current`, trail grew to 4 points, console map redrew with no lag.
- **M2 complete.** Next: M3 (camera → RTDB base64 → gallery) — only after your go-ahead.

### Step 19 — 2026-11-19 · M1 VERIFIED ✅ (pairing end-to-end)
- Registered a **Web app** (`Guardian Console`) to obtain the public Firebase web config for the console's client-side email auth. Config lives in `console\lib\firebase.ts` (public by design).
- **Bug found and fixed:** the first `google-services.json` was downloaded before the RTDB existed, so it had **no `firebase_url`**. Logcat proved the symptom: `Database connection was forcefully killed … Database lives in a different region. Please change your database URL to https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app`. Re-downloaded the config from the console after RTDB creation → `project_info.firebase_url` now correct; rebuilt and the warning disappeared.
- Android M1 code: `DeviceRepository.kt` (anonymous sign-in, device UUID persisted, meta registration with the device's anon uid as `ownerUid`, 6-digit pairing code, pairing listener) + rewritten `MainActivity.kt` (pairing-code screen → paired state). Firebase BoM 33.7.0, Auth, RTDB, coroutines-play-services; Google services plugin 4.4.2.
- Build ✅ `app-debug.apk` **11.48 MB**, `versionName=0.1.0-m1-debug`, installed + launched on `emulator-5554`. Screenshot `screenshots\m1-pair.png`: first showed code **742 018** + "Waiting for the console…"; after pairing showed **"Paired with console"** + device ID `b202d5df-6ce4-4ab3-b0e1-2c5c9802f17c`. No fatal exceptions.
- Next.js console scaffold: Next 15.1.4 + React 19 + Firebase 11 + Tailwind 3.4 + TypeScript. `npm install` → 185 packages; `npm run typecheck` clean; `npm run dev -- --hostname 127.0.0.1 --port 3000` → HTTP 200.
- **Live pairing verified in the browser:** signed in as `workspacerakibs@gmail.com`, empty state shown, entered `742018`, clicked Pair → console listed `Guardian device / Google sdk_gphone64_x86_64 / sharing on` and the phone flipped to "Paired" (real-time RTDB listener).
- `console\scripts\rules-test.mjs` — mints RS256 custom tokens with the Admin key (no extra deps, never prints the key), exchanges them for ID tokens via Identity Toolkit, then reads `devices/{id}/location/current` as owner and as a stranger. Result: **owner 200, stranger 401 Permission denied → PASS ✅**.
- M1 complete. Next: M2 (location foreground service + map + trail).

### Step 18 — 2026-11-19 · Credentials and console user created
- Console user: **`workspacerakibs@gmail.com`** (uid `NppGHLhry6TgtzBQmomnE1h9MAh2`), password generated locally (18 random bytes → 24-char string) and handed to the user once. **User should change it after first login.**
- Service account key generated from *Project settings → Service accounts → Generate new private key*, saved to **`console/service-account.json`** (2397 B). Verified fields only: `type=service_account`, `project_id=guardian-home-78c07`, `client_email=firebase-adminsdk-fbsvc@guardian-home-78c07.iam.gserviceaccount.com`, private key present (1704 chars). **Contents never printed.**
- Deleted the browser-download copy from `.playwright-mcp/` so only one copy exists.
- `.gitignore` extended with `.playwright-mcp/` and `console/service-account.json`.
- Storage verdict confirmed by repeat navigation: every Storage URL redirects to the "requires a billing account (Blaze)" page. No bucket exists; nothing was enabled. PLAN §1 now carries **D13** (photos → RTDB base64).

### Step 17 — 2026-11-19 · Firebase console driven end-to-end (mostly)
- Project `guardian-home` provisioned (**`guardian-home-78c07`**); Analytics **off**, Gemini in Firebase **off**, Developer Programme marketing **off**.
- Registered **both** Android packages:
  - `com.guardian.app` → appId `1:413673922366:android:cd0f458b41a9cc24c1166f`
  - `com.guardian.app.debug` → appId `1:413673922366:android:3635d4f2f303cc87c1166f`
- Downloaded `google-services.json`; **verified it contains both package entries**, copied to `app\google-services.json` (1154 B).
- Auth: **Email/Password** ✅ and **Anonymous** ✅ enabled.
- RTDB created in **Singapore (`asia-southeast1`)**, locked mode. URL: `https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app`
- Rules pasted (44 lines) and published; content survives a hard reload (proof it hit the server, not just the editor buffer).
- **Storage is blocked:** console says *"Storage requires a billing account (Blaze)"*. Billing is a hard constraint, so the plan pivots (D13): photos → RTDB base64 ≤120 KB, 3/day, 7-day prune. PLAN.md §1/§2/§3/§4/§7/§10/§11/§12/§14/§15 updated.
- Console-user creation and the Admin SDK key deliberately **not** done yet — both need the user's explicit go-ahead.
- Automation notes: SPA refs regenerate constantly; clicks intercepted by overlays (`fb-overlay-root`, Gemini popup); RTDB/Storage rules use **CodeMirror 6** (`.cm-content`), so rules must be typed via keyboard into the editor, not assigned to a textarea; `setTimeout` is unavailable inside the code-mode sandbox → use `browser_wait_for`.

### Step 16 — 2026-11-19 · M0 VERIFIED ✅
- **First build failed** — `Unresolved reference 'BuildConfig'` (MainActivity.kt:102, :104).
  Cause: AGP 8.0+ disables BuildConfig generation by default. Fix: `buildFeatures { buildConfig = true }` in `app/build.gradle.kts`.
- **Rebuild succeeded**: `app\build\outputs\apk\debug\app-debug.apk`, **9.02 MB**.
- `adb install -r` → `Success`. Launch → `topResumedActivity=com.guardian.app.debug/com.guardian.app.MainActivity`.
- Package facts: `versionName=0.1.0-m0-debug`, `minSdk=26`, `targetSdk=35`, `firstInstallTime=2026-11-19 12:47:54`.
- Emulator: `sys.boot_completed=1`, Android **15**, model `sdk_gphone64_x86_64`, ABI x86_64.
- Screenshot captured → `screenshots\m0-home.png` (142 KB). Confirms: all three permissions "not granted", device card (Android 15 · API 35 · x86_64), build card (0.1.0-m0-debug / com.guardian.app.debug / debug). No `FATAL EXCEPTION` in logcat.
- Transient hiccup: the first `screencap` attempt failed with `adb device offline` because the emulator was still settling; retried and it worked.
- **M0 is complete.** Next: M1 (needs `google-services.json` from `firebase\SETUP.md`).

### Step 15 — 2026-11-19 · SDK complete, AVD created, first build started
- `install-sdk.ps1` finished: `platform-35: True`, `build-tools-35: True`, `sysimg: True` — the whole SDK requirement is satisfied.
- Created AVD **`guardian_api35`** (Pixel 6 profile, `system-images;android-35;google_apis;x86_64`, auto-selected ABI x86_64).
- Launched the emulator detached from the shell (`-no-snapshot-load -no-boot-anim -gpu auto -camera-back emulated -camera-front emulated`) and started `:app:assembleDebug` in parallel — the emulator boot and the ~300 MB first-build dependency download overlap on purpose.
- Verification pending: boot flag, APK output, install, screenshot.

### Step 14 — 2026-11-19 · Firebase assets prepared (M1 unblocked without waiting)
- Wrote `firebase/database.rules.json` — owner-scoped rules (nobody but the owner can read a device; device may only mutate its own command status).
- Wrote `firebase/storage.rules` — photo writes require auth + image content type + <5 MB; **reads are denied entirely** because the console serves 15-minute signed URLs minted server-side.
- Wrote `firebase/SETUP.md` — click-by-click: project creation, both Android package names (`com.guardian.app` **and** `com.guardian.app.debug`), Auth modes, RTDB region `asia-southeast1`, Storage, service-account key, and what to send back (never the password or the key).
- Reason for doing it now: the SDK download is bandwidth-bound and this work is not.

### Step 13 — 2026-11-19 · `platforms;android-35` landed
- Verified on disk: `Sdk\platforms\android-35\android.jar` **exists**.
- Still pending in the same sdkmanager run: `build-tools;35.0.0` (~60 MB) and the system image (~1.4 GB downloaded, extraction not finished).
- Consequence: **the APK build must wait** — AGP needs build-tools 35 to run `aapt2`/`d8`, and letting Gradle auto-install it now would race with the running sdkmanager and risk a corrupted package.

### Step 12 — 2026-11-19 · M0 skeleton written
- Created the full Gradle/Compose project (see §5).
- Pinned versions and **verified each artifact with an HTTP HEAD against the real repos** before writing them into `build.gradle.kts`:
  AGP 8.7.3 ✓ · kotlin-gradle-plugin 2.0.21 ✓ · kotlin compose plugin 2.0.21 ✓ · compose-bom 2024.12.01 ✓ · activity-compose 1.9.3 ✓ · core-ktx 1.15.0 ✓ · lifecycle-runtime-ktx 2.8.7 ✓
- Result: files on disk, compile not attempted yet (SDK platform missing).

### Step 11 — 2026-11-19 · Gradle wrapper generated
- Ran Gradle 8.9 from the cached distribution inside a temp folder with a stub `settings.gradle.kts` (Gradle 8.9 refuses to run `wrapper` in a folder with no build), then copied `gradlew`, `gradlew.bat` and `gradle/wrapper/*` into the project.
- `distributionUrl = gradle-8.9-bin.zip` → same URL as the cached copy, so **no distribution download** on first build.
- First attempt failed: `Directory ... does not contain a Gradle build` → fixed by adding the stub settings file.

### Step 10 — 2026-11-19 · SDK packages installing (running)
- Command: `sdkmanager "platforms;android-35" "build-tools;35.0.0" "platform-tools" "system-images;android-35;google_apis;x86_64"`
- Licenses auto-accepted by piping `y` × 200.
- Observed: `Downloading x86_64-35_r09.zip` (~1.4 GB) at ~11 % when this entry was written.
- Nothing verified yet — completion check: `platforms/android-35/android.jar`, `build-tools/35.0.0/aapt2.exe`, `system-images/android-35/google_apis/x86_64/system.img`.

### Step 9 — 2026-11-19 · `cmdline-tools` installed
- Downloaded `commandlinetools-win-13114758_latest.zip` (136.4 MB in 62.5 s) → extracted to `Sdk\cmdline-tools\latest`.
- `sdkmanager --version` works but prints: *"This version only understands SDK XML versions up to 3, but an SDK XML file of version 4 was encountered"* — harmless for our use (package list parsed fine, 347 system images visible). It happens because Android Studio wrote a newer XML version than these tools read.

### Step 8 — 2026-11-19 · Emulator feasibility proven
- `emulator -accel-check` → **AEHD 2.2 installed and usable** (no Hyper-V/WHPX required).
- `-list-avds` → empty; `system-images/` → missing. So the emulator can run, it just has nothing to boot.

### Step 7 — 2026-11-19 · Toolchain audit
- Found JDK 21, Android Studio SDK, Node 22, Gradle caches.
- Found **no** `adb` on PATH (used the SDK path directly), **no** `gradle` on PATH, **no** Flutter, **no** connected device, **no** AVD.

### Step 6 — 2026-11-19 · Scope trimmed to personal-use MVP
- User cut: safe zones, transparency log, two-way check-in, offline watchdog, alert escalation tiers, DLQ + uptime monitoring.
- Effect: build estimate 7 days → **4.5 days**; also removed the `ACCESS_BACKGROUND_LOCATION` requirement (that came with safe zones).

### Step 5 — 2026-11-19 · Redesign pass (v2.0 → v3.0)
- Console switched from plain HTML to **Next.js** (user request).
- Location: user said 15 s is unnecessary → replaced with adaptive cadence; document clarified that **realtime UI ≠ high-frequency GPS** (the console listens, so it stays instant at 2-min cadence).
- Added then removed in Step 6: pillars, command bus depth, SLOs, ADRs.

### Step 4 — 2026-11-19 · Plan consolidated into one file
- `ARCHITECTURE.md` merged into `PLAN.md`, then deleted. `PLAN.md` became v4.0 with a governance line and a table of contents.

### Step 3 — 2026-11-19 · Permissions clarified (user question)
- Confirmed for the user: **nothing dangerous is granted at install**; location/camera/notification are runtime dialogs shown on first launch; granted once → survives reboots and updates; re-asked only after uninstall/reinstall, manual revoke, or Android's months-long "unused app" auto-revoke.
- Added as `PLAN.md` §5 (including the "does it ask again" table).

### Step 2 — 2026-11-19 · Plan approved (v1.0)
- Five decisions confirmed by the user: own/family phone with consent · one APK two modes + browser dashboard · Firebase · on-demand single photo · full-screen + siren + vibration.

### Step 1 — 2026-11-19 · Discovery
- Workspace `Z:\android_apk` was **empty**.
- Wrote the first `PLAN.md` (product + architecture + phases) before touching any code.

---

## 5. Files created

```
Z:\android_apk\
├─ PLAN.md                       spec, single source of truth (v4.0)
├─ apktracker.md                 ← this log
├─ .gitignore                    excludes build/, local.properties, keystore, google-services.json
├─ settings.gradle.kts           repositories + :app module
├─ build.gradle.kts              plugin versions (AGP 8.7.3, Kotlin 2.0.21)
├─ gradle.properties             AndroidX, JVM args, caching
├─ local.properties              sdk.dir (machine-specific, git-ignored)
├─ gradlew / gradlew.bat         wrapper scripts
├─ gradle\wrapper\
│  ├─ gradle-wrapper.jar         generated locally, no download
│  └─ gradle-wrapper.properties  gradle-8.9-bin.zip (already cached)
└─ app\
   ├─ build.gradle.kts           minSdk 26, compile/targetSdk 35, Compose, debug suffix .debug
   ├─ proguard-rules.pro         placeholder + note
   └─ src\main\
      ├─ AndroidManifest.xml     all §5 permissions + FGS types, camera/GPS marked non-required
      ├─ java\com\guardian\app\MainActivity.kt   Compose M0 screen: live permission state, device + build info
      └─ res\
         ├─ values\strings.xml · themes.xml · colors.xml
         ├─ drawable\ic_launcher_foreground.xml
         └─ mipmap-anydpi-v26\ic_launcher.xml · ic_launcher_round.xml
```

New in Step 13/14 — Firebase assets (M1 preparation, nothing deployed yet):

```
Z:\android_apk\firebase\
├─ database.rules.json   owner-scoped RTDB rules
├─ storage.rules         photo writes only, reads denied (signed URLs instead)
└─ SETUP.md              click-by-click Firebase console checklist
```

Waiting for you: nothing for M1 — both credentials are in place.

M1 additions:

```
Z:\android_apk\
├─ app\src\main\java\com\guardian\app\
│  ├─ DeviceRepository.kt   anon sign-in, device UUID, meta, 6-digit pairing
│  └─ MainActivity.kt       M1 pairing screen + paired state
├─ console\
│  ├─ package.json · tsconfig.json · next.config.mjs · postcss.config.mjs · tailwind.config.ts
│  ├─ lib\firebase.ts       public web config, Auth + RTDB singletons
│  ├─ app\globals.css · layout.tsx · page.tsx
│  ├─ app\login\page.tsx    email/password sign-in
│  ├─ app\dashboard\page.tsx pairing form, device list, empty state, sign-out
│  └─ scripts\rules-test.mjs  stranger-read security test (PASS)
```

Screenshots produced by verification runs:

```
Z:\android_apk\screenshots\
├─ m0-home.png            142 KB — M0 screen on emulator-5554 (Android 15)
└─ m1-pair.png            110 KB — M1: pairing code (before) / "Paired with console" (after)
```

Helper scripts live **outside** the project in `C:\Users\UseR\AppData\Local\Temp\opencode\` — full inventory with purpose in **§6.8**. They are intentionally not part of the repo; delete freely, the log records what each did.

---

## 6. Dependencies, downloads and machine changes

### 6.1 Files downloaded

| File | Size | Where it went | Status |
|---|---|---|---|
| `commandlinetools-win-13114758_latest.zip` | 136.4 MB | `Sdk\cmdline-tools\latest` | ✅ installed |
| `x86_64-35_r09.zip` (system image) | ~1.4 GB | `Sdk\system-images\android-35\google_apis\x86_64` | ⏳ downloading (13 % at logging time) |
| `gradle-8.9-bin.zip` | 0 MB (already cached) | `~\.gradle\wrapper\dists` | ✅ reused, not downloaded |
| `gradle-wrapper.jar` | 43 KB | project `gradle\wrapper\` | ✅ generated locally, not downloaded |
| AGP / Kotlin / Compose / AndroidX artifacts | ~250–350 MB estimated | `~\.gradle\caches\modules-2` | ⏳ will download on the first build |

### 6.2 Android SDK components

| Component | Version | Path | Status | Purpose |
|---|---|---|---|---|
| `cmdline-tools` | 19.0 (build 13114758) | `Sdk\cmdline-tools\latest` | ✅ installed | provides `sdkmanager`, `avdmanager` |
| `platform-tools` | present from Studio | `Sdk\platform-tools` | ✅ present | `adb` for install/logcat/dumpsys |
| `platforms;android-35` | rev 2 | `Sdk\platforms\android-35` | ⏳ installing | `compileSdk = 35` |
| `build-tools;35.0.0` | 35.0.0 | `Sdk\build-tools\35.0.0` | ⏳ installing | `aapt2`, `d8`, `zipalign`, `apksigner` |
| `system-images;android-35;google_apis;x86_64` | r09 | `Sdk\system-images\...` | ⏳ downloading | emulator OS (has GMS → FCM testable) |
| `emulator` | present from Studio | `Sdk\emulator` | ✅ present | AVD runtime, AEHD 2.2 acceleration |
| `platforms;android-36.1` | 1 | `Sdk\platforms\android-36.1` | ✅ present but **unused** | needs AGP 8.10+; preview QPR |
| `build-tools;36.1.0`, `37.0.0` | — | `Sdk\build-tools\...` | ✅ present but unused | newer than our compileSdk |
| SDK licences | — | `Sdk\licenses` | ✅ accepted | accepted by piping `y` × 200 into `sdkmanager` |

### 6.3 Build plugins and toolchain (pinned in `build.gradle.kts`)

| Coordinate | Version | Registry | Why this one |
|---|---|---|---|
| `com.android.tools.build:gradle` | **8.7.3** | `google()` | newest AGP that pairs with the cached Gradle 8.9 and supports compileSdk 35 |
| `org.jetbrains.kotlin:kotlin-gradle-plugin` | **2.0.21** | `mavenCentral()` | stable Kotlin 2.0 line |
| `org.jetbrains.kotlin.plugin.compose` | **2.0.21** | `gradlePluginPortal()` | Compose compiler, required since Kotlin 2.0 |
| Gradle | **8.9** | `services.gradle.org` (cached) | matches AGP 8.7.x |
| JDK | **21.0.10.7** (Adoptium) | pre-installed | runs Gradle; bytecode target set to **17** |
| `compileSdk` / `targetSdk` / `minSdk` | **35 / 35 / 26** | — | see decision D8 |

Every one of these was verified with an HTTP `HEAD` against the real repository **before** being written into the build files (all returned 200).

### 6.4 App dependencies actually on the APK classpath

| Coordinate | Version | Purpose |
|---|---|---|
| `androidx.compose:compose-bom` | 2024.12.01 | platform BOM — pins all Compose versions |
| `androidx.compose.ui:ui` | via BOM | Compose runtime/UI |
| `androidx.compose.ui:ui-graphics` | via BOM | `Color`, `CircleShape` drawing |
| `androidx.compose.ui:ui-tooling-preview` | via BOM | `@Preview` support |
| `androidx.compose.material3:material3` | via BOM | `MaterialTheme`, `Card`, `Text`, `Surface` |
| `androidx.core:core-ktx` | 1.15.0 | `ContextCompat.checkSelfPermission` |
| `androidx.lifecycle:lifecycle-runtime-ktx` | 2.8.7 | activity/lifecycle scope |
| `androidx.activity:activity-compose` | 1.9.3 | `setContent { }` |
| `androidx.compose.ui:ui-tooling` | via BOM, **debugImplementation** | preview tooling, not shipped in release |

8 direct declarations total. Nothing else is in the app yet — deliberately.

### 6.5 Planned but **not** installed yet (do not assume these exist)

| Milestone | Dependency |
|---|---|
| M1 | Firebase BOM + `firebase-auth`, `firebase-database`, `firebase-storage`, `firebase-messaging`, `google-services` Gradle plugin |
| M2 | `com.google.android.gms:play-services-location` (Fused provider) |
| M3 | CameraX (`camera-core`, `camera-camera2`, `camera-lifecycle`, `camera-view`) |
| M2–M3 | `androidx.room:room-runtime` + KSP compiler (offline outbox), `androidx.work:work-runtime-ktx` |
| M1 | `kotlinx-coroutines-play-services` (await() on Play Services Tasks) |
| M1 (console) | `next`, `react`, `typescript`, `tailwindcss`, `react-leaflet`, `leaflet`, `firebase` (JS SDK), `firebase-admin` |

### 6.6 Changes made to the machine (outside the project folder)

| Change | Detail |
|---|---|
| Permanent env vars | **none** — `JAVA_HOME` was set per script invocation only |
| `PATH` edits | **none** — `adb`, `gradle`, `emulator` are always called by full path |
| Global npm installs | **none** |
| New SDK content | ~1.7 GB under `%LOCALAPPDATA%\Android\Sdk` |
| Gradle distribution | none added (8.9 reused) |
| Licence files | `Sdk\licenses` updated by `sdkmanager` |
| Temp helper scripts | 9 `.ps1` files in `%TEMP%\opencode\` — disposable, not in the repo |
| Emulator AVD data | not created yet (will land in `%USERPROFILE%\.android\avd`) |

### 6.7 Registries contacted

`dl.google.com/dl/android/maven2` (google()) · `repo1.maven.org` (mavenCentral) · `plugins.gradle.org` (plugin portal) · `dl.google.com/android/repository` (SDK zips) · `services.gradle.org` (Gradle dist) · `firebase.google.com` (reachability check only).

### 6.8 Helper scripts (disposable, referenced by §9)

| Script | Purpose |
|---|---|
| `envcheck.ps1` | SDK/JDK/accel/disk audit (§2) |
| `dl-cmdline.ps1` | downloads the command-line tools zip |
| `setup-cmdtools.ps1` | extracts it to `Sdk\cmdline-tools\latest` |
| `list-pkgs.ps1` | verifies `sdkmanager --list` parses despite the XML-v4 warning |
| `list-sysimg.ps1` | enumerates available system images |
| `install-sdk.ps1` | installs platform 35, build-tools 35, system image |
| `gen-wrapper2.ps1` | generates the Gradle wrapper from the cached distribution |
| `create-avd.ps1` | creates AVD `guardian_api35` (Pixel 6) |
| `build-install.ps1` | `assembleDebug` → `adb install` → launch |

---

## 7. Gotchas & workarounds (so we don't repeat them)

| Gotcha | Detail | Workaround used |
|---|---|---|
| Bash shim lacks coreutils | `ls`, `rm`, `head` not found; `$` variables get eaten in inline PowerShell | Write `.ps1` files and run with `-File`, or use `node -e` for 1-liners |
| Inline PowerShell quoting | `"--- section ---"` strings and `$(...)` inside single-quoted bash args get mangled | Never inline complex PS; always use script files |
| No `sdkmanager` | Android Studio's SDK folder had no `cmdline-tools` | Downloaded CLI tools separately |
| sdkmanager XML v4 warning | Studio wrote newer XML than CLI tools understand | Ignored — `--list` parses correctly |
| Only `platforms/android-36.1` | API 36 needs AGP 8.10+; 36.1 is a preview | Ship on API 35 (`D8`) |
| Gradle 8.9 `wrapper` needs a build | Fails in an empty dir | Stub `settings.gradle.kts` in the temp dir first |
| `adb` not on PATH | — | Always call `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe` |
| `$ErrorActionPreference='Stop'` + native stderr | `gradle.bat`/`sdkmanager.bat` writing to stderr throws `NativeCommandError` | Redirect output to a log file with `cmd /c "... > log 2>&1"` and check `$LASTEXITCODE` |
| Adaptive icon only in `-anydpi-v26` | No pre-26 fallback exists | Safe because `minSdk = 26` |
| **`BuildConfig` unresolved** | AGP 8.0+ turns BuildConfig generation **off** by default | `buildFeatures { buildConfig = true }` |
| `adb device offline` right after boot | Emulator still settling when the first command arrives | Retry after a few seconds / `adb wait-for-device` |
| Debug variant renames the package | `applicationIdSuffix = ".debug"` → `com.guardian.app.debug` | Launch component is `com.guardian.app.debug/com.guardian.app.MainActivity` |
| **`google-services.json` without `firebase_url`** | Config downloaded before RTDB exists omits the DB URL; SDK falls back to `us-central1` and the server kills the connection | Download the config **again after** creating RTDB; verify `project_info.firebase_url` contains `asia-southeast1` |
| Firebase console SPA intercept clicks | Overlays/Gemini popups often swallow the first click; refs regenerate after each action | Re-snapshot after every click; use `browser_evaluate` DOM click when a button is below the fold |
| RTDB/Storage rules editors | CodeMirror 6 (`.cm-content`), no textarea | Focus editor, Ctrl+A, type via keyboard; verify content survives F5 |
| Storage requires Blaze | New projects cannot provision a Cloud Storage bucket on Spark | D13: photos → RTDB base64; never tap "Upgrade" |
| Siren code must sync while online | The phone caches `policy/sirenPin` in `GuardianPrefs`; a code saved in the console while the phone is offline only reaches it after reconnect (cached default `0000` stays active meanwhile) | Save the code while phone is online (presence online), wait ~10 s, check via "Last SMS" (`*_WRONG_CODE` = stale code) |
| "Offline" for SMS ≠ airplane mode | SMS needs the cellular radio; turning off Wi-Fi + mobile data keeps SMS, airplane mode does not | Disable Wi-Fi + mobile data only when testing the SMS trigger |
| RCS does not fire `SMS_RECEIVED` | Google Messages RCS/chat messages are not delivered to manifest SMS receivers | Send a plain SMS (stock SMS app / iPhone) from another phone; sending to yourself may also not deliver |
| MIUI/HyperOS restricted settings | Android 13+ sideloaded apps need App info → ⋮ → "Allow restricted settings" before SMS can be granted; the toggle must then be switched on separately, and the app opened once after force-stop/reboot before manifest receivers fire | Do the three-dot allow first, then grant SMS, then open the app once; "Ring on incoming call" is the fallback trigger |

---

## 8. Verification matrix

| Claim | Status | How it was / will be verified |
|---|---|---|
| Emulator can accelerate on this PC | ✅ proven | `emulator -accel-check` → AEHD 2.2 usable |
| Library versions exist | ✅ proven | HTTP HEAD 200 on all 7 artifacts |
| Gradle wrapper works | ✅ proven | `wrapper` task BUILD SUCCESSFUL in 17 s |
| Project compiles | ✅ **proven** | `assembleDebug` → BUILD SUCCESSFUL, `app-debug.apk` 9.02 MB |
| APK installs on emulator | ✅ **proven** | `adb install -r` → `Success`; `dumpsys package` → `versionName=0.1.0-m0-debug`, `firstInstallTime=2026-11-19 12:47:54` |
| M0 screen renders | ✅ **proven** | screenshot `m0-home.png`; no FATAL EXCEPTION |
| Firebase config matches DB region | ✅ **proven** | re-downloaded config contains `firebase_url` with `asia-southeast1`; wrong-region warning gone from logcat |
| Anonymous sign-in + device registration | ✅ **proven** | logcat: `FirebaseAuth: Notifying auth state listeners about user (…)`; console lists the device meta |
| Pairing (6-digit, single use) | ✅ **proven** | code `742018` claimed by console; phone shows "Paired with console", console shows device |
| Security rules isolate devices | ✅ **proven** | `rules-test.mjs`: owner 200, stranger 401 `Permission denied` |
| Console login + empty state | ✅ **proven** | browser: `/login` → `/dashboard`, "No devices yet" before pairing |
| Location/camera/alert work | ❌ pending | M2 / M3 / M4 |
| Real-device behaviour (battery drain, OEM camera block, Doze) | ❌ pending | real phone before M5 sign-off |

---

## 9. Resume / next commands

```powershell
# 1. finish SDK packages (if the background job was interrupted)
powershell -File "C:\Users\UseR\AppData\Local\Temp\opencode\install-sdk.ps1"

# 2. create the emulator (Pixel 6, API 35, Google APIs)
powershell -File "C:\Users\UseR\AppData\Local\Temp\opencode\create-avd.ps1"

# 3. boot it (leave running)
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd guardian_api35 -no-boot-anim

# 4. build + install + launch
powershell -File "C:\Users\UseR\AppData\Local\Temp\opencode\build-install.ps1"

# manual equivalents
cd Z:\android_apk
.\gradlew.bat :app:assembleDebug --console=plain
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r app\build\outputs\apk\debug\app-debug.apk
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" shell am start -n com.guardian.app.debug/com.guardian.app.MainActivity
```

---

## 10. Open items

| # | Item | Owner | Needed by |
|---|---|---|---|
| 1 | ~~Finish SDK package install, create AVD, boot emulator~~ | agent | ✅ M0 done |
| 2 | ~~First successful `assembleDebug`~~ | agent | ✅ M0 done |
| 3 | ~~APK installed + M0 screen verified~~ | agent | ✅ M0 sign-off done |
| 4 | ~~Firebase project + `google-services.json`~~ | agent (user logged in) | ✅ M1 done |
| 5 | Phone with USB debugging for the real-device pass | **user** | before M5 |
| 6 | Decide console URL (local only vs LAN host binding) | user | M2 (currently `127.0.0.1`) |
| 7 | UI language for app/notification copy (English vs Bangla + English) | user | M2 |
| 8 | Sharing-notification wording | user | M2 |

---

## 11. Change log for this file

| Date | Editor | Change |
|---|---|---|
| 2026-11-19 | agent | File created; session 1 recorded (steps 1–12, decisions D1–D12, gotchas, resume commands) |
| 2026-11-19 | agent | §6 expanded into a full dependency inventory: downloaded files with sizes, SDK components, build plugins, app-level artifacts with versions and purpose, planned-but-not-installed list, machine-level changes, registries, helper script index |
| 2026-11-19 | agent | Steps 13–14: `platforms;android-35` verified on disk; Firebase rules + `SETUP.md` written; §5 tree updated |
| 2026-11-19 | agent | Step 16: **M0 verified** — build fix (`buildConfig = true`), 9.02 MB APK, installed + launched on emulator-5554, screenshot evidence, §8 matrix flipped to proven, 2 new gotchas recorded |
| 2026-11-19 | agent | Steps 17–18: Firebase console driven via Playwright — both Android apps + web app, Auth, RTDB (`asia-southeast1`) + published rules, service account, console user; D13 storage→RTDB pivot in PLAN |
| 2026-11-19 | agent | Step 19: **M1 verified** — regional-URL fix, Android pairing screen, Next.js console login/pairing/device list, rules test PASS; §1/§5/§8/§10 updated |
| 2026-11-20 | agent | Step 20: **M2 verified** — location FGS, sharing toggle, Leaflet map/trail/presence, live mode; 3 bugs fixed (callback init, device self-read ACL, console policy write ACL); rules republished; screenshots m2-*.png |
| 2026-11-20 | agent | Step 21: **M3 verified** — CameraX capture → RTDB base64 → gallery, 3/day cap both sides; 4 bugs fixed (camera FGS permission, doneAt rule, index query, Service display); rules republished |
| 2026-11-20 | agent | Step 22: **M4 verified** — full-screen alert + siren + vibration + seen/ackAt + 60 s auto-timeout, console alert button/status; screenshot m4-alert.png |
| 2026-11-20 | agent | Step 23: **M5 code complete** — Retry bug fix, alert escape paths + write-cancellation fix, BootReceiver + OEM guide, signed 8.61 MB release APK, INSTALL.md; boot restart verified on emulator; real-phone sign-off pending |
| 2026-12-21 | agent | Steps 36-37: **MVP pivot - offline siren + offline location, v1.2.0/13**; behind-the-code siren (PIN keypad, SMS RING/STOP), RTDB disk persistence + `at` capture timestamps; fixed stale keypad instance, stale FCM nudge, post-unpair location leak; verified on emulator, APK ready for real Xiaomi |
| 2026-12-21 | agent | Step 38: **v1.2.1/14** - SMS diagnostics (`devices/{id}/debug/lastSms` + on-phone "Last SMS"), code-free `RING`, opt-in incoming-call trigger (`CallTriggerReceiver`), `debug` rule deployed; verified offline on emulator; found cached siren code only updates while phone online; `guardian-1.2.1.apk` ready |
| 2026-12-28 | agent | Step 39: **v1.2.2/15** - SMS removed from one-tap "Enable Guardian"; separate "Offline siren trigger" card with guided Restricted-settings dialog + `debug/triggers` status shown on dashboard; verified on emulator (Enable grants only Location/Camera/Notifications; SMS setup/deny/guide/open-App-info/grant flow); `guardian-1.2.2.apk` ready |
| 2026-12-28 | agent | Step 40: **v1.2.3/16** - removed incoming-call siren trigger per user (`CallTriggerReceiver.kt`, `READ_PHONE_STATE`, `ringOnCall`, UI switch, "Phone" permission line, dashboard `call` trigger); SMS is the only offline trigger; verified on emulator; `guardian-1.2.3.apk` ready |
| 2026-12-28 | agent | Step 41: **PENDING batch, no version bump** - presence heartbeat from command service (online even with sharing off, reconnect refresh); dashboard blocks Sound alert offline; Notes cover app + 7-tap hidden Owner panel + neutral notifications/Notes PIN lock; reverse siren (hold Notes FAB 2.5 s / panel button -> `phoneAlert` -> PC Web Audio alarm + Stop + stale/auto-stop logic), rules deployed; verified on emulator, `guardian-1.2.3.apk` unchanged / does not include changes |
| 2026-12-29 | agent | Step 42: **4 taps** (was 7) + **v1.3.0/17** built (`guardian-1.3.0.apk`) and emulator-verified; map confirmed to render only with `location/current`; real-phone (Xiaomi 23053RN02I, `72eb7e16-...`) map missing with sharing=true, presence online, no crash and no `location` for 2.5 min - root cause not found without on-device diagnostics |
| 2026-12-29 | agent | Step 43: **v1.3.1/18** built (`guardian-1.3.1.apk`, 9,124,225 bytes, sha256 `973B538B...`) - Stop sharing now shows all permission rows "disconnected", presence mode "off"/sharing false, dashboard hides map and shows "Location sharing is disconnected on the phone"; `LocationForegroundService` writes `debug/location` diagnostics, catches FGS/request errors, requests an initial fix, adds platform GPS fallback + service-alive stamp (panel shows "stopped by phone" + Restart button); dashboard shows location diagnostics + last app error; verified enable/stop/kill/restart on emulator, emulator unpaired (console mapping empty, pairing form ready for real phone) |
| 2026-12-29 | agent | Step 44: **Console UI redesign** (frontend only, no APK change) - new design system (ink/mist/signal tokens, Instrument Serif + Manrope + JetBrains Mono, inline SVG icons, dark Esri map), dashboard split into useDashboard hook + presentational DashboardView (masthead vitals rail, 01 Location, 02 Cadence tiles, 03 Alert & siren, 04 Diagnostics, sticky mobile alert bar), login + photos restyled; fixed Tailwind rgba-opacity build error, Leaflet-over-header stacking bug, mobile wrapping/truncation nits; verified with Playwright at 1440/768/390 (real phone read-only + temp preview states, 0 console errors, tsc exit 0, npm run build OK) |
| 2026-12-29 | agent | Step 45: **GitHub push** - git init in `Z:\android_apk` (main), new README.md, .gitignore additions; commit `b69c9e0` with 118 files pushed to `Rakibulislam-emon/gurdian_apk`; secrets (jks, keystore.properties, google-services.json, service-account.json, APKs) excluded and verified not in index |
| 2026-12-29 | agent | Step 46: **Multi-device console** (frontend only, no APK/rules change) - membership entries `{addedAt,label}` with legacy `true` fallback; `lib/devices.ts`, `DeviceSwitcher.tsx` rail (2+ phones only), inline masthead rename, "Add phone" reuse of claim flow with auto-select, per-phone unpair fallback, `?device=` sync across dashboard + Photos, per-phone telemetry reset (`boundDevice`), global `phoneAlert` listener across linked phones with source-named banner + correct-device ack + handled set; added `app/icon.svg`; verified single-phone at 1440/768/390 and two-phone flows with a temporary test device (pair via UI, switch, rename, cross-device alarm, stale alert, Photos sync, unpair fallback), 0 console errors, tsc + `npm run build` OK; test device cleaned up |
