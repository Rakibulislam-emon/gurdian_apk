# Guardian — installation & usage

Personal-use app. **Sideload only** (not on the Play Store). Built with consent in mind:
there is no hidden mode — location sharing always shows a notification, and alerts
always show a full-screen screen you can dismiss.

---

## 1. What you need

* An Android phone with **Android 8.0 (API 26) or newer**.
* The console on a computer: `console\` folder, Node 22+, and `npm install`.
* The Firebase project is already set up; you don't create anything.

---

## 2. Install the APK

1. Copy `guardian-release.apk` to the phone (USB, email to yourself, etc.).
2. On the phone: **Settings → Security → Install unknown apps** → allow your
   file manager / browser to install APKs.
3. Open the APK and install.
4. Android may show **"_play protect says this app may be harmful_"** because the
   app is not signed by Google and requests location/camera. This is expected for
   a sideloaded personal app. Choose **Install anyway** (more details → Install
   anyway). Only install an APK you built yourself.

---

## 3. First run — pair with the console

1. Start the console on your computer:

   ```
   cd console
   npm install        # once
   npm run dev
   ```

2. Open <http://localhost:3000> and sign in with the console email/password.
3. Open Guardian on the phone. A **6-digit code** appears.
4. Enter that code in the console → **Pair**.
5. The phone shows **"Paired with console"**. Done.

The code expires after 10 minutes and can be used once. Reinstall clears it.

---

## 4. Give the permissions (one tap: "Enable Guardian")

| Permission | Why |
|---|---|
| **Location** (fine) | Live map + 7-day trail |
| **Notifications** (Android 13+) | Shows the always-on sharing notification and alerts |
| **Camera** | On-demand photos from the console |

Deny handling: the app keeps working, just shows a red badge. You can grant later
in **Settings → Apps → Guardian → Permissions**.

---

## 5. Battery & background — important on many phones

Xiaomi, Samsung, Realme, OPPO, vivo and others kill background services aggressively.
Open **Guardian → Battery & background guide** in the app for your brand's exact
steps. In general:

* Set battery usage to **Unrestricted / Don't optimize**.
* Enable **Autostart** if the setting exists.
* Lock Guardian in **Recents** so it isn't cleared.

Without this, location updates may stop when the screen is off.

---

## 6. Using the console

* **Dashboard** — live map, accuracy circle, presence strip (battery, network, mode),
  7-day trail toggle, cadence selector, **Live mode (30 min)**, and the
  **🚨 Sound alert** button.
* **Photos** — choose **back camera** or **front camera**, then *Take photo* (max 10/day); gallery keeps 7 days.
* **Alert** — press once; the phone shows a full-screen alert with a siren and
  vibration. The console shows `ringing → seen`. Stop it on the phone with
  **I'M SAFE — STOP**, the volume keys, Back, or it auto-stops after 60 s.

---

## 7. Privacy & data

* Firebase config inside the app is **public by design** — no secret is in the APK.
* The Admin SDK credential lives only on the computer (`console\service-account.json`,
  git-ignored). **Never share or upload it.**
* Only the console owner can read a device's location. Security rules are tested
  (owner = allowed, stranger = denied).
* Photos are JPEG ≤120 KB stored base64 in Realtime Database, kept 7 days.
* Trail is kept 7 days. No Google Analytics, no ads, no third-party trackers.

---

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| Console shows device offline | Open Guardian once; check battery exemption + autostart |
| No location after install | Grant Location permission; wait one cadence (up to 10 min idle) |
| Photo fails with `DEVICE_LOCKED` | Unlock the phone and retry; some brands block camera while locked |
| Siren won't stop | Tap **I'M SAFE — STOP**, press volume, press Back, or wait 60 s |
| "Wrong region" / no data | Ensure `app\google-services.json` has `firebase_url` with `asia-southeast1` |

---

## 9. Back up your signing key

`guardian.jks` signs your APK. **If you lose it, you cannot install an update over
the existing app** — you would have to uninstall first and lose local pairing state.
Back up `guardian.jks` and `keystore.properties` somewhere safe and private. Both are
git-ignored. The password is in `keystore.properties`; treat it like a password.

---

*Version 1.0.0 · built for personal use · no billing, no Play Store.*
