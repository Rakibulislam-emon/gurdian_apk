# Guardian v1.2.0 — Complete Problem Report (for an external AI)

**Date:** 2026-12-21
**Workspace:** `Z:\android_apk`
**App:** `com.guardian.app` — Kotlin / Jetpack Compose, minSdk 26, target/compileSdk 35
**APK:** `Z:\android_apk\releases\guardian-1.2.0.apk` (9,058,473 bytes, versionCode 13, versionName 1.2.0)
**Console:** Next.js 15 at `http://127.0.0.1:3000` (dev server currently running)
**Firebase project:** `guardian-home-78c07`
**RTDB:** `https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app`

> This report is self-contained. Secrets are NOT included. Paths to secret files are listed in §9.

> **UPDATE 2026-12-21 — v1.2.1 (versionCode 14) fixes P3/P5 and adds diagnostics** — see §11 at the end for what changed and the current verification checklist.

---

## 1. What the product is supposed to do (current MVP)

The camera work is parked. The MVP is:

1. **Siren** — the console sets a 4-digit code. When the siren rings, the person holding the phone must type that code on a full-screen keypad to stop it. Otherwise it keeps ringing. It must work with no internet.
2. **Location** — record fixes on the phone and upload them later when the connection returns. (User says this is probably fine; lower priority.)
3. **Offline siren triggers** — SMS `RING <code>` / `STOP <code>` and an in-app “Test siren” button.
4. **Console** — login, single-device pairing, map/trail, alert button, siren code setting, photos (parked), unpair.

---

## 2. Current live state (verified via Firebase Admin REST)

### 2.1 Console account
- Email: `workspacerakibs@gmail.com`
- Firebase uid: `NppGHLhry6TgtzBQmomnE1h9MAh2`
- **Login credentials were verified working** on 2026-12-21 via `accounts:signInWithPassword` (HTTP 200, correct uid).
- Console mapping: `users/NppGHLhry6TgtzBQmomnE1h9MAh2/devices = { "90e62c17-6c84-4d11-b055-20684350f3f7": true }`

### 2.2 Real phone (Xiaomi 23053RN02I, Android 15 / HyperOS, sdk 35)
**Current device id: `90e62c17-6c84-4d11-b055-20684350f3f7`**

- App version: **1.2.0 / 13**
- Anonymous Firebase uid: `Cr9TbcPDtsS8SLodWNvwcjZbgDQ2`
- `meta.sharing = true`
- `pairedAt = 1797864351043` (paired to the console)
- **`policy` = absent/null** → no siren code was ever saved for this device → phone uses default **`0000`**
- `presence = { battery: 70, charging: false, net: "wifi", online: true, mode: "idle", lastSeen: 1797866283249 }`
- `listener = { online: true, ts: 1797866454451 }`
- `location` = absent
- The app is installed, paired, online, and its command listener is alive.

**Important:** the phone was reinstalled / app data cleared at some point. It now has a **new device id and a new anonymous uid**. The old id `5fad6967-a290-4abd-99cc-cb35737f7855` is still in RTDB but is no longer in the console mapping. Anything saved for the old id (including a siren code) does not apply to the new id.

### 2.3 Other/orphan device nodes (not in console mapping)
- `5fad6967-a290-4abd-99cc-cb35737f7855` — same Xiaomi, v1.2.0/13, `ownerUid 6I10uBO0xZUD2T5ztUf30q8luoI3`, `sharing=true`, `policy` absent, `presence.online=false`. Orphan from the previous install.
- `2038cc19-09cd-40a7-bfb6-09adb0a3296d` — emulator, v1.2.0/13, `sharing=false`, unpaired.
- `d4aaf95b-05ab-4551-87bd-bcc3d44acdf9` — older emulator install, v1.1.6/12, orphan.

### 2.4 Emulator
- `emulator-5554`, AVD `guardian_api35`, v1.2.0/13 installed, currently **unpaired**.
- All v1.2.0 tests in §6 were run on this emulator.

---

## 3. Problems (priority order)

### P1 — Siren code `0069` does not stop the siren on the real phone
**Symptom:** User taps “Test siren”, enters `0069`; the siren keeps ringing.

**Verified cause:**
- The real phone’s current device node (`90e62c17…`) has **no `policy` node**, so `GuardianPrefs.sirenPin()` returns the default **`0000`**.
- `0069` was only ever saved for the emulator (and possibly the old device id before the reinstall), never for the current real device.
- The console siren card correctly shows “Current code: **0000** (default - set your own)” when policy is empty.

**Immediate fix for the user:**
1. Enter **`0000`** on the keypad — it will stop the siren.
2. If the siren is stuck: Settings → Apps → Guardian → **Force stop** (emergency).
3. To use `0069`: log in to the console → select the current phone → “Siren code (4 digits)” → `0069` → **Save code** → wait ~5–10 s → Test siren → `0069`.

**Design weakness to fix:**
- Default `0000` is guessable; the phone gives no indication of which code is active.
- The code can only be changed from the console. If console login fails, the user is stuck with `0000`.
- Possible improvement: display the effective code in the console (already does) and show a non-revealing hint on the phone (e.g., “Code set: yes/no”), or an owner-authenticated way to set the code without the dashboard. Do **not** allow the keypad/holder to change the code freely — that would let the person holding the phone stop the siren.

---

### P2 — Dashboard login reportedly fails, but credentials are valid
**Symptom:** User says they cannot log in to the dashboard with the old Gmail/password.

**Verified:**
- `accounts:signInWithPassword` with `workspacerakibs@gmail.com` + the known password returned **HTTP 200** and the correct uid on 2026-12-21.
- The console dev server is running (`http://127.0.0.1:3000` returned 200).

**Likely causes:**
- User opened the console on the **phone** browser. `127.0.0.1` on the phone is the phone itself, not the PC.
- User typed their **personal Gmail** instead of `workspacerakibs@gmail.com`.
- Wrong/old password, browser autofill, or the console dev server was not running at that moment.
- The console is a local Next.js app; it is not hosted on the internet.

**If it still fails:**
- Read the exact error shown under the login form (the page prints `err.message` from Firebase).
- Reset the password with the existing script:
  ```
  cd Z:\android_apk\console
  node scripts/reset-password.mjs
  ```
  It prints a new random password once and verifies it. **Do not run this without the owner’s confirmation** (credential change).

---

### P3 — Offline SMS siren still does not work after granting the restricted permission
**Symptom:** User allowed the “Restricted settings” permission via the three-dot menu, granted SMS, but the offline SMS trigger still does not ring the phone.

**Current facts:**
- The app is online and its command listener is alive (`presence.online=true`, `listener.online=true`).
- The real device’s `policy` is **empty**, so the cached code is **`0000`**.
- The SMS receiver requires **`RING <4 digits>`** exactly; `RING` alone is **not** accepted in v1.2.0.
- `SmsTriggerReceiver` ignores everything unless `GuardianPrefs.isPaired(context)` is true.
- The SMS permission state on the phone has **not** been independently verified (no adb to the Xiaomi).
- The user may be sending `RING 0069` (wrong code) instead of `RING 0000`.
- The user may be sending from the same phone, via RCS/chat, or from a filtered/spam sender.

**Most likely causes, in order:**
1. **Wrong code** — the phone is on `0000`, not `0069`. Send `RING 0000`.
2. **SMS runtime permission still off** — “Allow restricted settings” only unlocks the toggle; the SMS toggle must still be turned on. Check the Guardian app’s **Permissions** card: “SMS siren command” must say **granted**. If not: Settings → Apps → Guardian → Permissions → SMS → Allow.
3. **RCS instead of SMS** — Google Messages RCS messages do not produce `SMS_RECEIVED`. Send a normal SMS (disable RCS / use the stock SMS app / send from an iPhone).
4. **Self-SMS** — sending from the Guardian phone to its own number may not deliver `SMS_RECEIVED`. Use another phone.
5. **App force-stopped** — after a force-stop, manifest receivers do not receive broadcasts until the app is opened again. Open Guardian once, then press Home, then send the SMS.
6. **MIUI/HyperOS background restrictions** — set Autostart ON, Battery saver → No restrictions, and allow “Display pop-up windows while running in background”.
7. **SMS body mismatch** — exact form is `RING 0000` / `STOP 0000` (single spaces, optional `GUARDIAN ` prefix, case-insensitive). `RING0000` or `RING` alone does not match in v1.2.0.
8. **Spam filtering** — MIUI may classify the sender as spam; use a saved contact.

**Diagnostic gap:** There is currently no on-device/Firebase record proving whether the SMS broadcast reached the app, or why it was ignored (not paired / wrong code / regex mismatch). Recommended: add a debug node write in `SmsTriggerReceiver` (e.g., `devices/{id}/debug/lastSms = { at, action, matched, reason }`) and show it in the app/console. This is the fastest way to separate “SMS never arrived” from “SMS arrived but code/parse failed”.

---

### P4 — “Offline sending” restriction after installing the APK (ambiguous)
**Symptom:** User reports a restriction after installing the APK, described as “offline sending”.

**Two possible meanings:**
1. **Android/HyperOS “Restricted settings”** dialog when granting a sensitive permission (SMS). The user has now allowed restricted settings via the three-dot menu. Steps:
   - Settings → Apps → Manage apps → Guardian → **⋮** → **Allow restricted settings** → confirm.
   - Then grant the permission (SMS) again.
   - If the ⋮ option is missing: trigger the permission dialog first; temporarily disable Play Protect scanning; or uninstall/reinstall via the **Files** app.
2. **APK transfer/install restriction** — Play Protect “unsafe app blocked”, “unknown sources” blocked for the file manager/browser, or Gmail blocking `.apk` attachments. Fix: “More details → Install anyway”, allow “Install unknown apps” for the sending app, or use USB/Drive/Telegram instead of Gmail.

**Need from the user:** the exact message text or a screenshot. Without it, only generic fixes can be given.

---

### P5 — Offline siren UX is too complicated (user request)
**Symptom:** User finds `RING 0069` / `STOP 0069` too much to remember, especially with the code confusion.

**Proposed v1.2.1 change (not built yet):**
- Accept **`RING`** with no code (and still accept `RING <code>`).
- Keep **`STOP <code>`** requiring the code, so the person holding the phone cannot stop the siren by texting `STOP` from their own phone.
- Optionally accept `1` / `0` as aliases.
- Add a **debug log** for received SMS (see P3).
- Update the console offline hint to show `RING` (no code) and `STOP <code>`.

**Alternative trigger considered:** incoming-call trigger (ring when a chosen number calls). It needs `READ_PHONE_STATE` (and caller ID needs `READ_CALL_LOG`, which is restricted/hard on Android 13+). MIUI adds friction. SMS is more reliable and already implemented, so simplifying SMS is the recommended path.

**Security trade-off:** code-free `RING` means anyone who knows the phone number can trigger the siren. That is acceptable if the number is private; `STOP` still needs the code.

---

### P6 — Background full-screen alert is blocked by Android (known limitation)
**Symptom:** When the console sends an alert while the app is in the background, the siren rings and a notification appears, but the keypad does not always open automatically.

**Cause:** Android 15 blocks background activity starts (`BAL_BLOCK`). The current design posts an ongoing high-importance notification with a full-screen intent; the user taps it to open the keypad. On MIUI/HyperOS, full-screen intents may also require “Display pop-up windows while running in background”.

**Status:** Working as designed on the emulator (notification path verified). On the real phone, the user must tap the notification if the keypad does not appear. This is a platform limitation, not a code bug.

---

### P7 — Orphan/duplicate device nodes after reinstall
**Symptom:** Multiple device nodes for the same physical phone (`5fad6967…` old, `90e62c17…` new), plus old emulator nodes. Only `90e62c17…` is in the console mapping.

**Impact:** Confusion when inspecting Firebase; old nodes keep `meta`, `presence`, `commands`, etc. The console only shows the mapped device. A saved siren code on an old node does not affect the new install.

**Fix:** Clean up orphan nodes (optional), and/or make the app reuse a stable device id across reinstalls (e.g., store it in a backup-eligible location, or derive it from a stable value). Be careful: reusing ids across a “start fresh” unpair may resurrect old data. For now, cleanup + documentation is enough.

---

### P8 — Location on the real phone not yet verified
**Status:** Offline location replay was verified on the emulator:
- Network off, two `geo fix` points captured; trail stayed at 8 points.
- On reconnect, trail became 12 points; queued points kept `at` (capture time) and got `ts` (upload time), with 55 s / 35 s lag.
- The console displays replayed points using `at ?? ts`.

**Real phone:** `location` is absent for the new device; `sharing=true` but the location service may not have run/written yet. User says location is probably fine and wants to check later. Not a current blocker.

---

### P9 — Real-device observability is limited
- No adb access to the Xiaomi.
- The app self-reports crashes (`meta/lastCrash`) and UI errors (`users/{uid}/lastError`), but the current `lastError` is old (v1.1.2, “Permission denied”).
- There is no log of SMS reception, permission state, or siren keypad attempts. Adding debug nodes (P3) would make remote diagnosis much easier.

---

## 4. What is already verified working (emulator, v1.2.0)

- In-app **Test siren** with Wi-Fi + data off:
  - keypad opens, ongoing notification “Siren is ringing”;
  - wrong code `1234` shows “Wrong code — the siren keeps ringing”; siren + notification continue;
  - Volume Up/Down and Back do nothing;
  - correct `0069` stops the siren, clears the notification, returns to `MainActivity`.
- **Offline SMS** (network fully off):
  - `RING 1111` ignored; `RING 0069` rings + posts notification;
  - background activity launch is blocked by Android 15, so tapping the notification opens the keypad;
  - wrong code keeps ringing; `0069` stops;
  - `STOP 1111` ignored; `STOP 0069` stops.
- **Console → background phone “Sound alert”**:
  - FCM + RTDB handled; notification posted; command `ringing`;
  - tap notification → keypad; wrong code keeps ringing; `0069` → `seen` + `errorCode=PIN_OK`;
  - re-sending `/api/notify` for an already-seen command produces **no** siren/notification (stale-push guard).
- **Offline location** replay (see P8).
- **Unpair**:
  - console returns to pairing form; phone immediately shows a fresh pairing code;
  - `location` and `policy` are absent after unpair; `pairedAt` null; `meta.sharing=false`;
  - console left with zero devices; emulator left unpaired.
- **Real phone install**: v1.2.0/13 installed, paired, online, listener alive (confirmed via Firebase).

---

## 5. Key code locations and behavior

### Android (`Z:\android_apk\app\src\main\java\com\guardian\app\`)
- `Siren.kt` — global siren object (`start`/`stop`), max alarm volume, `ToneGenerator` loop, vibration, idempotent `start`.
- `AlertLauncher.kt` — single entry point: `ring(context, commandId)` sets `FullScreenAlertActivity.beginRinging()`, starts siren, posts notification, starts activity; `stop(context)` stops siren/notification/activity.
- `AlertNotification.kt` — ongoing high-importance “Siren is ringing” notification with full-screen intent; `cancel(context)`.
- `FullScreenAlertActivity.kt` — 4-digit PIN keypad; wrong code keeps ringing; correct code → `seen` + `ackAt` + `errorCode=PIN_OK`; Back/volume consumed; `singleTop`; `onDestroy` does not stop the siren; a global `isRinging` flag makes stale instances self-finish.
- `SmsTriggerReceiver.kt` — `SMS_RECEIVED` receiver:
  ```kotlin
  if (!GuardianPrefs.isPaired(context)) return
  val pin = GuardianPrefs.sirenPin(context)
  val RING = Regex("^(?:GUARDIAN\\s+)?RING\\s+(\\d{4})$", RegexOption.IGNORE_CASE)
  val STOP = Regex("^(?:GUARDIAN\\s+)?STOP\\s+(\\d{4})$", RegexOption.IGNORE_CASE)
  ```
  Wrong code is ignored; no reply/log is written.
- `DeviceRepository.kt` — `GuardianPrefs.sirenPin()` returns stored 4-digit code or **`0000`**; `setSirenPin()`; `SelfUnpair.run()` stops the siren/location service, waits 1 s, wipes data, resets prefs and pin.
- `CommandForegroundService.kt` — listens to `commands`; `handleAlert` sets `ringing` then `AlertLauncher.ring`; caches `policy/sirenPin`; heartbeat `listener`; unpair handler.
- `GuardianMessagingService.kt` — FCM nudge; rings only if the alert command is still `pending` and not expired (stale-push guard).
- `LocationForegroundService.kt` — writes `location/current` + `location/trail` with `at` (capture) and `ts` (server); `keepSynced(true)` on policy; prunes by `at ?? ts`.
- `GuardianApp.kt` — `Firebase.database.setPersistenceEnabled(true)` before DB use.
- `MainActivity.kt` — permissions list includes `RECEIVE_SMS`; “SMS siren command” permission line; “Test siren (code stops it)” button.
- `AndroidManifest.xml` — `RECEIVE_SMS`; `SmsTriggerReceiver` exported with `android:permission="android.permission.BROADCAST_SMS"`; `FullScreenAlertActivity` `singleTop`, `showOnLockScreen`, `turnScreenOn`.

### Console (`Z:\android_apk\console\`)
- `app/dashboard/page.tsx` — single-device dashboard; siren code card (`policy.sirenPin`), `savePin()`, offline SMS hint, alert button, cadence/live, unpair.
- `components/DeviceMap.tsx` — `TrailPoint` with `at?: number`.
- `app/api/notify/route.ts` — FCM nudge with a single token covering `firebase.database`, `userinfo.email`, `firebase.messaging`.
- `scripts/` — admin REST helpers (`dump-state.mjs`, `device-summary.mjs`, `check-trail.mjs`, `reset-password.mjs`, `deploy-rules.mjs`, etc.).
- Console login: `app/login/page.tsx` uses Firebase `signInWithEmailAndPassword`; errors are shown verbatim.

---

## 6. Build and test environment

- OS: Windows 11; project on `Z:`.
- JDK: `C:\Program Files\Eclipse Adoptium\jdk-21.0.10.7-hotspot`.
- Build:
  ```powershell
  cd Z:\android_apk
  $env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-21.0.10.7-hotspot"
  cmd /c "gradlew.bat --stop"
  cmd /c "gradlew.bat :app:assembleRelease --console=plain"
  ```
- If `mergeDexRelease` is file-locked: `gradlew --stop`, delete `app\build\intermediates\dex\release`, rebuild.
- Signing: `guardian.jks`, alias `guardian`, passwords in `keystore.properties`; certificate SHA-256 `29c42b53c5f88ec9c6f85121651885a2bd0ba5c23c03bacc109036d6918084c8`. **Do not change the signing key** (updates must install over the old app).
- Emulator: `emulator-5554`, AVD `guardian_api35`.
- adb: `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`.
- Console:
  ```powershell
  cd Z:\android_apk\console
  npm run dev        # http://127.0.0.1:3000
  npx tsc --noEmit   # typecheck
  ```
- Emulator SMS: `adb emu sms send <number> "<text>"`.
- Emulator geo fix: `adb emu geo fix <longitude> <latitude>`.

---

## 7. Firebase data model (relevant)

- `devices/{deviceId}/meta` — `ownerUid`, `model`, `appVersion`, `versionCode`, `sharing`, `fcmToken`, `lastCrash`, `createdAt`.
- `devices/{deviceId}/pairedAt` — server timestamp marker; source of truth for “linked”.
- `devices/{deviceId}/presence` — `online`, `lastSeen`, `battery`, `net`, `mode`.
- `devices/{deviceId}/listener` — `online`, `ts` (command listener heartbeat).
- `devices/{deviceId}/policy` — `intervalMs`, `distanceM`, `liveUntil`, `sirenPin`, `updatedAt`.
- `devices/{deviceId}/location/current` — latest fix (`lat`, `lng`, `acc`, `speed`, `provider`, `at`, `ts`).
- `devices/{deviceId}/location/trail/{at}` — fixes; `at` = capture time, `ts` = server time.
- `devices/{deviceId}/commands/{uuid}` — `type` (`alert`, `photo`, `location_now`, `unpair`), `status` (`pending`/`ringing`/`seen`/`done`/`failed`/`expired`), `payload`, `createdAt`, `expiresAt`, `ackAt`, `doneAt`, `errorCode`.
- `devices/{deviceId}/media/{uuid}` — base64 photo + thumb + metadata.
- `users/{consoleUid}/devices/{deviceId}: true` — console bookmark (single device).
- `pairing/{code}` — `{ deviceId, expiresAt, used }`.
- `users/{anonUid}/lastError` — self-reported UI/Firebase errors.

Rules source: `Z:\android_apk\firebase\database.rules.json`; deploy with `console/scripts/deploy-rules.mjs`. The `devices/$d` root has no `.write`; `meta`, `pairedAt`, `presence`, `listener`, `policy`, `location`, `commands`, `media` have specific rules.

---

## 8. What to fix next (recommended order for an external AI)

1. **Resolve the immediate siren test** — tell the user the phone code is `0000` (policy empty), not `0069`. Verify `RING 0000` stops/rings. Then save `0069` in the console for the **current** device (`90e62c17…`) and verify `policy.sirenPin` appears.
2. **Make SMS diagnosis visible** — add `devices/{id}/debug/lastSms` writes in `SmsTriggerReceiver` with `{ at, action, matched, reason, paired }` (do not store the raw code). Build v1.2.1. This separates “SMS not delivered” from “wrong code/parse”.
3. **Simplify the offline trigger** — accept `RING` without a code (keep `STOP <code>` code-protected). Update the console hint.
4. **Verify SMS permission** — on the phone, the Permissions card must show “SMS siren command: granted”. If not, re-grant; if the restricted-setting dialog returns, use App info → ⋮ → Allow restricted settings.
5. **Fix dashboard access** — confirm the user is on the PC, using `workspacerakibs@gmail.com`; if not, reset the password with `reset-password.mjs` after owner confirmation.
6. **Document the reinstall/new-device-id effect** — after clearing app data/reinstalling, the device id and anonymous uid change; the console must pair the new id and the siren code must be re-saved. Optionally clean orphan nodes.
7. **Real-phone checklist** — Autostart ON, Battery → No restrictions, background pop-ups allowed, SMS permission granted, app opened once after force-stop/reboot, send SMS from another phone as plain SMS (not RCS).
8. **Location** — verify later; emulator replay already works.

---

## 9. Secrets and sensitive files (paths only — values intentionally omitted)

- Firebase service account: `Z:\android_apk\console\service-account.json` (git-ignored; used by `scripts/*.mjs` and `/api/notify`).
- Android signing: `Z:\android_apk\guardian.jks`, `Z:\android_apk\keystore.properties`.
- Firebase Android config: `Z:\android_apk\app\google-services.json`.
- Console Firebase web config: `Z:\android_apk\console\lib\firebase.ts` (or equivalent).
- Console account password: known to the owner; reset via `console/scripts/reset-password.mjs`.
- Do not print or share these values in the report/chat.

---

## 10. Open questions for the user (to finish diagnosis)

1. What is the **exact** text of the “restriction” dialog, and at which step does it appear (install, SMS permission, sending APK)?
2. Does the Guardian app’s **Permissions** card show “SMS siren command — granted”?
3. Is the SMS being sent from **another phone** as a **plain SMS** (not RCS/chat)? What is the exact message body?
4. Does `RING 0000` (not `0069`) ring the phone?
5. Does the dashboard login work on the **PC** at `http://127.0.0.1:3000` with `workspacerakibs@gmail.com`? If not, what exact error?
6. Was the app force-stopped or the phone rebooted after granting SMS? (Open Guardian once after either.)

---

## 11. Update — v1.2.1 / versionCode 14 (built and tested on emulator 2026-12-21)

**Artifact:** `Z:\android_apk\releases\guardian-1.2.1.apk` (9,058,491 bytes; same `guardian.jks`, SHA-256 `29c42b53…84c8`; installs over v1.2.0/13).

### What changed
1. **SMS diagnostics (P3)** — `SmsLog.kt`: every SMS the trigger receiver sees is stored on the phone (`GuardianPrefs.lastSms`, shown in the paired card as **"Last SMS: RESULT · redacted body · HH:mm"**) and written to `devices/{id}/debug/lastSms` = `{ at, sender, body (digits → #), result, uid }` (queued offline by RTDB persistence, flushed on reconnect; console shows it in the siren card as "Last SMS seen by the phone (syncs after reconnect)"). Result codes: `NO_BODY`, `NOT_PAIRED`, `RING_OK`, `RING_WRONG_CODE`, `STOP_OK`, `STOP_WRONG_CODE`, `NO_MATCH`, `RING_OK_CALL`.
   - On the phone: **"Last SMS: none yet"** means the SMS never reached the app (permission/RCS/MIUI/force-stop issue).
   - `*_WRONG_CODE` means the SMS arrived but the phone's cached code differs from the one texted (save the code in the console while the phone is **online**, wait ~10 s).
2. **Code-free trigger (P5)** — `SmsTriggerReceiver`: `RING` (no code) or `RING <pin>` or `GUARDIAN RING` starts the siren; `STOP <pin>` still requires the correct code (the holder cannot stop it by texting).
3. **Incoming-call trigger (fallback, no SMS permission needed)** — `CallTriggerReceiver` + `READ_PHONE_STATE` (+ manifest receiver for `android.intent.action.PHONE_STATE`): opt-in **"Ring on incoming call"** switch in the app; any incoming call rings the siren while paired (caller number not inspected). Recorded as `RING_OK_CALL`.
4. `MainActivity`: "Last SMS" line (3 s refresh), call-trigger switch (requests `READ_PHONE_STATE`), "Phone (call trigger)" permission line, updated offline hints. `GuardianPrefs`: `ringOnCall`, `lastSmsAt`/`lastSms`. `SelfUnpair` resets both.
5. Firebase rules: `devices/$d/debug` writable by the owner (`meta/ownerUid == auth.uid`), deployed (PUT 200).
6. Console `app/dashboard/page.tsx`: subscribes to `devices/{id}/debug/lastSms`, shows the last SMS result in the siren card; offline banner/help now say `RING` (or `RING <pin>`) starts, `STOP <pin>` stops; `npx tsc --noEmit` exit 0.
7. `console/scripts/pair-device.mjs` now also writes `pairedAt`; new helpers `set-node.mjs`, `get-debug.mjs`, `unpair-device.mjs`.

### Verified on emulator (offline = Wi-Fi + mobile data disabled, `Active default network: none`)
- SMS `RING` from background → "Siren is ringing" notification; `STOP 1111` ignored; `STOP 0069` stops, notification cleared, no stale keypad.
- In-app "Test siren": `1111` → "Wrong code — the siren keeps ringing."; `0069` → stops, returns to `MainActivity`.
- Incoming-call trigger (toggle on): `adb emu gsm call …` → siren notification; `STOP 0069` stopped it.
- "Last SMS" on phone showed `STOP_OK · STOP #### · 21:32`; `debug/lastSms` synced after reconnect.
- **Key finding:** `policy/sirenPin` set while the phone was already offline did **not** reach the cached pin (phone kept `0000`); `STOP 0069` was logged as `STOP_WRONG_CODE`. After reconnect the pin synced and `STOP 0069` worked. So: **save the siren code while the phone is online**.
- Unpair verified again (emulator shows new pairing code, `pairedAt` null, `policy`/`location` absent); console mapping currently contains only the real phone `90e62c17-6c84-4d11-b055-20684350f3f7`.

### Still open / next steps for the real Xiaomi
1. Install `guardian-1.2.1.apk` over v1.2.0 (same key) and open Guardian once.
2. While phone is online: dashboard → Siren code `0069` → **Save code** → wait ~10 s → phone "Presence" online.
3. Turn off **Wi-Fi and mobile data only** (not airplane mode — SMS needs the cellular radio).
4. From another phone send a **plain SMS** (not RCS/chat) `RING` to the Xiaomi → siren should ring.
5. Stop with keypad `0069` or SMS `STOP 0069`.
6. If it does not ring: open Guardian on the phone → check the **"Last SMS"** line (and the console's "Last SMS seen by the phone" after reconnect):
   - `none yet` → SMS never reached the app: check "SMS siren command = granted" on the Permissions card, send from another phone as plain SMS, avoid RCS/self-send, open the app once after any force-stop/reboot, MIUI Autostart ON / No restrictions / background pop-ups allowed. Then try the **"Ring on incoming call"** switch and call the phone (needs Phone permission; works offline).
   - `RING_WRONG_CODE` / `STOP_WRONG_CODE` → phone cached a different code; set the code while online and wait for sync.
   - `NO_MATCH` → the message text did not match `RING` / `RING <4 digits>` / `STOP <4 digits>` (single spaces, optional `GUARDIAN ` prefix).
7. P2 (dashboard login) remains environment-related: credentials verified valid; console is local to the PC at `http://127.0.0.1:3000`.
