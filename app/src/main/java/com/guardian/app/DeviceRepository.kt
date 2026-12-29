package com.guardian.app

import android.content.Context
import android.content.Intent
import android.os.Build
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.ServerValue
import com.google.firebase.database.ValueEventListener
import com.google.firebase.database.database
import kotlinx.coroutines.tasks.await
import kotlin.coroutines.resume
import java.util.UUID

/** Local, private state that survives restarts but not reinstall. */
object GuardianPrefs {
    private const val FILE = "guardian"
    private const val DEVICE_ID = "deviceId"
    private const val PAIRED = "paired"
    private const val SHARING = "sharing"
    private const val SIREN_PIN = "sirenPin"
    private const val LAST_SMS_AT = "lastSmsAt"
    private const val LAST_SMS = "lastSms"
    private const val LOCATION_SERVICE_AT = "locationServiceAt"
    private const val FIX_COUNT = "fixCount"

    private fun prefs(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun deviceId(c: Context): String {
        val existing = prefs(c).getString(DEVICE_ID, null)
        if (existing != null) return existing
        val fresh = UUID.randomUUID().toString()
        prefs(c).edit().putString(DEVICE_ID, fresh).apply()
        return fresh
    }

    fun isPaired(c: Context): Boolean = prefs(c).getBoolean(PAIRED, false)

    fun setPaired(c: Context, paired: Boolean) {
        prefs(c).edit().putBoolean(PAIRED, paired).apply()
    }

    fun isSharing(c: Context): Boolean = prefs(c).getBoolean(SHARING, false)

    fun setSharing(c: Context, sharing: Boolean) {
        prefs(c).edit().putBoolean(SHARING, sharing).apply()
    }

    // Siren unlock code. Cached locally so the keypad works with no internet;
    // written by the console via devices/{id}/policy/sirenPin.
    fun sirenPin(c: Context): String =
        prefs(c).getString(SIREN_PIN, null)?.takeIf { it.length == 4 && it.all(Char::isDigit) } ?: "0000"

    fun setSirenPin(c: Context, pin: String) {
        val clean = pin.trim()
        if (clean.length == 4 && clean.all(Char::isDigit)) {
            prefs(c).edit().putString(SIREN_PIN, clean).apply()
        }
    }

    // Last SMS the trigger receiver saw. Shown on the phone so the owner can
    // tell "SMS never arrived" from "SMS arrived but the code was wrong"
    // without adb or logcat.
    fun lastSmsAt(c: Context): Long = prefs(c).getLong(LAST_SMS_AT, 0L)

    fun lastSmsSummary(c: Context): String? {
        if (lastSmsAt(c) == 0L) return null
        return prefs(c).getString(LAST_SMS, null)
    }

    fun setLastSms(c: Context, at: Long, summary: String) {
        prefs(c).edit().putLong(LAST_SMS_AT, at).putString(LAST_SMS, summary).apply()
    }

    fun clearLastSms(c: Context) {
        prefs(c).edit().remove(LAST_SMS_AT).remove(LAST_SMS).apply()
    }

    // Last proof that LocationForegroundService was alive. A value older than
    // ~20 min (heartbeat is 15 min) means the phone killed the service, so the
    // owner panel can say so instead of claiming "running".
    fun setLocationServiceSeen(c: Context, at: Long = System.currentTimeMillis()) {
        prefs(c).edit().putLong(LOCATION_SERVICE_AT, at).apply()
    }

    fun locationServiceSeenAt(c: Context): Long = prefs(c).getLong(LOCATION_SERVICE_AT, 0L)

    /** Total location fixes this install has sent (diagnostics only). */
    fun bumpFixCount(c: Context): Int {
        val next = prefs(c).getInt(FIX_COUNT, 0) + 1
        prefs(c).edit().putInt(FIX_COUNT, next).apply()
        return next
    }
}

/**
 * All device-side Firebase writes live here. No secrets in the APK —
 * the Firebase config is public by design, and rules decide who may write.
 */
class DeviceRepository(private val context: Context) {
    private val auth = Firebase.auth
    private val db = Firebase.database

    val deviceId: String = GuardianPrefs.deviceId(context)

    /** Anonymous sign-in gives the device a stable identity without any user credentials. */
    suspend fun ensureSignedIn(): String {
        auth.currentUser?.let { return it.uid }
        return auth.signInAnonymously().await().user?.uid
            ?: error("Anonymous sign-in returned no user")
    }

    /**
     * Creates the device's own meta node. `ownerUid` is the device's anonymous
     * uid: it is the identity allowed by the rules to write presence/location.
     * Console read access is granted separately via users/{uid}/devices/{id}.
     */
    suspend fun registerDevice(ownerUid: String) {
        val ref = db.reference.child("devices").child(deviceId).child("meta")
        // A denied read means "no meta yet" (rules only allow reading once we own it),
        // so treat any failure as a first run rather than surfacing "Permission denied".
        val firstRun = runCatching { !ref.child("createdAt").get().await().exists() }
            .getOrDefault(true)
        // updateChildren, not setValue: keep keys owned by others (lastCrash,
        // sharing) and only stamp createdAt once.
        val meta = mutableMapOf<String, Any>(
            "name" to "Notes phone",
            "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "sdkInt" to Build.VERSION.SDK_INT,
            "appVersion" to BuildConfig.VERSION_NAME,
            "versionCode" to BuildConfig.VERSION_CODE,
            "ownerUid" to ownerUid
        )
        if (firstRun) {
            meta["sharing"] = true
            meta["createdAt"] = ServerValue.TIMESTAMP
        }
        ref.updateChildren(meta).await()
    }

    /** 6-digit pairing code, valid for 10 minutes, single-use. */
    suspend fun createPairingCode(): String {
        val code = (100000..999999).random().toString()
        val payload = mapOf(
            "deviceId" to deviceId,
            "ownerUid" to (auth.currentUser?.uid ?: error("Not signed in")),
            "createdAt" to ServerValue.TIMESTAMP,
            "expiresAt" to System.currentTimeMillis() + TEN_MINUTES,
            "used" to false
        )
        db.reference.child("pairing").child(code).setValue(payload).await()
        return code
    }

    fun observePairing(code: String, onPaired: () -> Unit): ValueEventListener {
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                if (snapshot.child("used").getValue(Boolean::class.java) == true) onPaired()
            }
            override fun onCancelled(error: DatabaseError) { /* surfaced by console, not device */ }
        }
        db.reference.child("pairing").child(code).addValueEventListener(listener)
        return listener
    }

    fun removePairingListener(code: String, listener: ValueEventListener) {
        db.reference.child("pairing").child(code).removeEventListener(listener)
    }

    suspend fun setSharing(enabled: Boolean) {
        // Claim ownership in the same write. Without this, a stop-sharing tap that
        // happens before registerDevice creates an ownerless meta node, and the
        // rules then refuse the device its own meta ("Permission denied").
        val payload = mutableMapOf<String, Any>("sharing" to enabled)
        auth.currentUser?.uid?.let { payload["ownerUid"] = it }
        db.reference.child("devices").child(deviceId).child("meta")
            .updateChildren(payload).await()
    }

    /**
     * Reports a UI error to a place the PC can read even when device registration
     * failed. The device may write its own `users/{uid}` node, and any pairing
     * node is writable by an authenticated client, so diagnostics work pre-registration.
     */
    suspend fun reportError(message: String) {
        val node = mapOf(
            "message" to message.take(500),
            "ts" to ServerValue.TIMESTAMP,
            "version" to BuildConfig.VERSION_NAME,
            "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "sdkInt" to Build.VERSION.SDK_INT,
            "deviceId" to deviceId
        )
        val uid = auth.currentUser?.uid
        // Device-owned mirror: always readable on the console even if the
        // users/{uid} branch is not visible to the owner account.
        runCatching {
            db.reference.child("devices").child(deviceId).child("debug").child("lastError")
                .updateChildren(node).await()
        }
        if (uid != null && runCatching {
            db.reference.child("users").child(uid).child("lastError").updateChildren(node).await()
        }.isSuccess) return
        runCatching {
            db.reference.child("pairing").child("diag_$deviceId").updateChildren(node).await()
        }
    }

    /**
     * Reverse siren: asks the dashboard on the PC to ring. Only sent while
     * this phone has a live Firebase connection, so an offline attempt fails
     * immediately instead of queueing and firing later on reconnect.
     */
    suspend fun sendPhoneAlert(): Boolean {
        val connected = runCatching { awaitConnected() }.getOrDefault(false)
        if (!connected) return false
        return runCatching {
            ensureSignedIn()
            db.reference.child("devices").child(deviceId).child("phoneAlert")
                .setValue(
                    mapOf(
                        "at" to System.currentTimeMillis(),
                        "status" to "pending",
                        "kind" to "alarm"
                    )
                )
            true
        }.getOrDefault(false)
    }

    private suspend fun awaitConnected(): Boolean = kotlinx.coroutines.suspendCancellableCoroutine { cont ->
        val ref = db.reference.child(".info").child("connected")
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                ref.removeEventListener(this)
                if (cont.isActive) cont.resume(snapshot.getValue(Boolean::class.java) == true)
            }

            override fun onCancelled(error: DatabaseError) {
                ref.removeEventListener(this)
                if (cont.isActive) cont.resume(false)
            }
        }
        ref.addValueEventListener(listener)
        cont.invokeOnCancellation { ref.removeEventListener(listener) }
    }

    /**
     * Publishes whether the offline SMS siren trigger is usable right now so
     * the console can show "SMS ✓/✗" before the phone goes offline.
     * Queued by RTDB disk persistence and flushed on reconnect.
     */
    suspend fun reportTriggers(sms: Boolean) {
        runCatching {
            ensureSignedIn()
            db.reference.child("devices").child(deviceId).child("debug").child("triggers")
                .setValue(
                    mapOf(
                        "sms" to sms,
                        "at" to System.currentTimeMillis()
                    )
                )
        }
    }

    /**
     * Console-initiated unpair. The device keeps its identity (deviceId and
     * anonymous uid) so it can still own its node, but everything shared with
     * the console is cleared so a re-pair starts from an empty dashboard.
     */
    suspend fun resetForUnpair() {
        val ref = db.reference.child("devices").child(deviceId)
        val uid = auth.currentUser?.uid
        val meta = mutableMapOf<String, Any>("sharing" to false)
        if (uid != null) meta["ownerUid"] = uid
        runCatching { ref.child("meta").updateChildren(meta).await() }
        runCatching { ref.child("presence").child("online").setValue(false).await() }
        runCatching { ref.child("pairedAt").removeValue().await() }
        runCatching { ref.child("location").removeValue().await() }
        runCatching { ref.child("media").removeValue().await() }
        runCatching { ref.child("policy").removeValue().await() }
    }

    /**
     * True only once the console has actually redeemed a pairing code. The
     * device's cached "paired" flag can outlive the console's record (old
     * installs, wiped console state), which left the phone stuck on "linked"
     * with no way to pair again.
     */
    suspend fun isConsolePaired(): Boolean = runCatching {
        db.reference.child("devices").child(deviceId).child("pairedAt").get().await().exists()
    }.getOrDefault(false)

    fun observeUnpairCommand(onUnpair: (String) -> Unit): ValueEventListener {
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                val pending = snapshot.children.firstOrNull { child ->
                    child.child("type").getValue(String::class.java) == "unpair" &&
                        (child.child("status").getValue(String::class.java) ?: "pending") == "pending"
                } ?: return
                pending.key?.let(onUnpair)
            }
            override fun onCancelled(error: DatabaseError) { /* ignore */ }
        }
        db.reference.child("devices").child(deviceId).child("commands")
            .addValueEventListener(listener)
        return listener
    }

    /** Marks a command finished so it is not handled again on the next launch. */
    fun markCommandDone(commandId: String) {
        db.reference.child("devices").child(deviceId).child("commands").child(commandId)
            .updateChildren(mapOf("status" to "done")).addOnFailureListener { }
    }

    fun removeCommandListener(listener: ValueEventListener) {
        db.reference.child("devices").child(deviceId).child("commands")
            .removeEventListener(listener)
    }

    /** True while this phone's Firebase connection is alive (no cached guess). */
    fun observeConnection(onChange: (Boolean) -> Unit): ValueEventListener {
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                onChange(snapshot.getValue(Boolean::class.java) == true)
            }
            override fun onCancelled(error: DatabaseError) { onChange(false) }
        }
        db.reference.child(".info").child("connected").addValueEventListener(listener)
        return listener
    }

    fun removeConnectionListener(listener: ValueEventListener) {
        db.reference.child(".info").child("connected").removeEventListener(listener)
    }

    /** Presence is written by the service; the UI only observes it. */
    fun observePresence(onChange: (online: Boolean, mode: String?) -> Unit): ValueEventListener {
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                val online = snapshot.child("online").getValue(Boolean::class.java) == true
                val mode = snapshot.child("mode").getValue(String::class.java)
                onChange(online, mode)
            }
            override fun onCancelled(error: DatabaseError) { /* ignore */ }
        }
        db.reference.child("devices").child(deviceId).child("presence")
            .addValueEventListener(listener)
        return listener
    }

    fun removePresenceListener(listener: ValueEventListener) {
        db.reference.child("devices").child(deviceId).child("presence")
            .removeEventListener(listener)
    }

    private companion object {
        const val TEN_MINUTES = 10 * 60 * 1000L
    }
}

/**
 * Leaves pairing mode on the device. Shared by the UI (which is open when the
 * console unpairs) and the command service (which is running when it isn't).
 */
object SelfUnpair {
    suspend fun run(context: Context) {
        // Stop the siren and the location service FIRST, so no in-flight fix
        // or presence write can land after the wipe below.
        runCatching { AlertLauncher.stop(context) }
        runCatching { LocationForegroundService.stop(context) }
        kotlinx.coroutines.delay(1_000)
        runCatching { DeviceRepository(context).resetForUnpair() }
        GuardianPrefs.setPaired(context, false)
        GuardianPrefs.setSharing(context, false)
        GuardianPrefs.setSirenPin(context, "0000")
        GuardianPrefs.clearLastSms(context)
        runCatching { context.stopService(Intent(context, CommandForegroundService::class.java)) }
    }
}

/**
 * Tells a running UI that pairing ended. Needed because the service and the
 * screen both react to the console's command, and the screen may otherwise keep
 * showing "linked" until the activity is recreated.
 */
object UnpairSignal {
    private val listeners = mutableSetOf<() -> Unit>()

    @Synchronized fun register(listener: () -> Unit) { listeners.add(listener) }
    @Synchronized fun unregister(listener: () -> Unit) { listeners.remove(listener) }

    fun fire() {
        val copy = synchronized(this) { listeners.toList() }
        copy.forEach { runCatching { it() } }
    }
}
