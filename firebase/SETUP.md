# Firebase setup — do this once (≈10 minutes)

> You need this for **M1**. Everything else in the build can proceed without it.
> **Do not use a company/student Google account you might lose access to** — the project owner account is the only thing that can recover your data later.
> **Billing is never required.** If Firebase asks you to enable Blaze, you are on the wrong screen — stop and tell me.

---

## Step 1 — Create the project

1. Open <https://console.firebase.google.com>
2. **Add project**
3. Name: `guardian-home` (or anything you like)
4. **Disable** Google Analytics (we don't use it, and it keeps the project simpler)
5. Create project → wait for provisioning

---

## Step 2 — Register the Android apps (two package names)

The debug build has a `.debug` suffix, so Firebase needs **both** package names to produce one working `google-services.json`.

1. Project overview → **Add app** → Android
2. Android package name: `com.guardian.app`
3. App nickname: `Guardian`
4. Debug signing certificate SHA-1: **leave empty** (needed only for Google Sign-In, which we don't use)
5. Register app → **Download `google-services.json`** → keep the file
6. Back on Project overview → **Add app** → Android again
7. Android package name: `com.guardian.app.debug`
8. Register → **Download `google-services.json`** again (this file now contains both apps)

Then place the file here:

```
Z:\android_apk\app\google-services.json
```

> If you download twice, the second file already contains both apps — use the **last** one.

---

## Step 3 — Enable Authentication

1. Build → **Authentication** → Get started
2. **Sign-in method** tab → enable **Email/Password**
   - This is the console login.
3. Enable **Anonymous**
   - This is the phone's identity before pairing.
4. Users tab → **Add user** → your email + a strong password → this is what you'll log into the console with.

---

## Step 4 — Realtime Database

1. Build → **Realtime Database** → Create Database
2. Location: **Singapore (asia-southeast1)** — closest low-latency region to Bangladesh
3. Start in **locked mode**
4. Open the **Rules** tab → paste the entire contents of:

```
Z:\android_apk\firebase\database.rules.json
```

5. **Publish**
6. Copy the database URL shown at the top (`https://<project>-default-rtdb.asia-southeast1.firebasedatabase.app`) and send it to me — it is public information, safe to share.

---

## Step 5 — Storage

1. Build → **Storage** → Get started
2. Start in **production mode**
3. Rules tab → paste the contents of:

```
Z:\android_apk\firebase\storage.rules
```

4. **Publish**

---

## Step 6 — Service account (for the Next.js console)

1. ⚙️ Project settings → **Service accounts** tab
2. **Generate new private key** → Generate key
3. A `.json` file downloads. Save it as:

```
Z:\android_apk\console\service-account.json
```

> ⚠️ **This file is a full-access credential.** It is already listed in `.gitignore`. Never paste its contents into a chat, a screenshot, or WhatsApp. If it leaks, delete the key in the same screen immediately.

---

## Step 7 — Optional but recommended: lock down the project

1. Authentication → **Settings** → enable **Email enumeration protection**
2. Project settings → General → **Data retention**: leave defaults
3. Do **not** enable Cloud Functions or Blaze — not needed for this build

---

## What to send back

| Item | How |
|---|---|
| Confirmation that `google-services.json` is at `Z:\android_apk\app\google-services.json` | just say "done" |
| Realtime Database URL | paste it in chat (public info) |
| Console login email | paste the email only — **never the password** |

Then M1 can start: pairing + first write to the database.

---

## Checklist

- [ ] Project created, Analytics disabled
- [ ] Android app `com.guardian.app` registered
- [ ] Android app `com.guardian.app.debug` registered
- [ ] `google-services.json` placed in `app\`
- [ ] Email/Password enabled + one user created
- [ ] Anonymous enabled
- [ ] Realtime Database created in `asia-southeast1`, rules published
- [ ] Storage created, rules published
- [ ] Service account key saved at `console\service-account.json`
- [ ] Database URL + login email sent to me
