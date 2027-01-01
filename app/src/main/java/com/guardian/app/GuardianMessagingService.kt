package com.guardian.app

import com.google.firebase.Firebase
import com.google.firebase.database.database
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * FCM is a wake-up nudge only. The actual command state lives in RTDB, which
 * is the single source of truth — a delayed/lost push never causes a late action.
 */
class GuardianMessagingService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        val type = message.data["type"]
        val commandId = message.data["commandId"]
        // Ring straight away for alerts: this path is allowed without a
        // foreground service, so it also works when Android blocks the
        // background service start. Ringing is idempotent.
        if (type == "alert") ringIfStillValid(commandId)
        if (type == "stop_alert") stopIfStillValid(commandId)
        runCatching { CommandForegroundService.start(this) }
    }

    /**
     * Dashboard stop: same latency rule as ringing — only honour the push
     * while that stop command is still pending and unexpired, so a late push
     * can never silence a newer alert. Stopping is always safe; the service
     * that also starts above records the final state in RTDB.
     */
    private fun stopIfStillValid(commandId: String?) {
        if (commandId == null) {
            AlertLauncher.stop(this)
            return
        }
        val deviceId = GuardianPrefs.deviceId(this)
        Firebase.database.reference
            .child("devices").child(deviceId).child("commands").child(commandId)
            .get()
            .addOnCompleteListener { task ->
                val snap = if (task.isSuccessful) task.result else null
                if (snap == null) {
                    AlertLauncher.stop(this@GuardianMessagingService)
                    return@addOnCompleteListener
                }
                val status = snap.child("status").getValue(String::class.java)
                val expiresAt = snap.child("expiresAt").getValue(Long::class.java) ?: 0L
                val expired = expiresAt > 0 && System.currentTimeMillis() > expiresAt
                if (status == "pending" && !expired) {
                    AlertLauncher.stop(this@GuardianMessagingService)
                }
            }
    }

    /**
     * A push can arrive late (TTL 120 s) or twice. Ring only when the alert
     * command is still pending and has not expired, so a stale push can never
     * set the siren off after the code was entered or the alert timed out.
     */
    private fun ringIfStillValid(commandId: String?) {
        if (commandId == null) {
            AlertLauncher.ring(this, null)
            return
        }
        val deviceId = GuardianPrefs.deviceId(this)
        Firebase.database.reference
            .child("devices").child(deviceId).child("commands").child(commandId)
            .get()
            .addOnCompleteListener { task ->
                val snap = if (task.isSuccessful) task.result else null
                if (snap == null) {
                    // Command state unreadable: ring rather than risk missing a
                    // real alert. The siren still needs the code to stop.
                    AlertLauncher.ring(this@GuardianMessagingService, commandId)
                    return@addOnCompleteListener
                }
                val status = snap.child("status").getValue(String::class.java)
                val expiresAt = snap.child("expiresAt").getValue(Long::class.java) ?: 0L
                val expired = expiresAt > 0 && System.currentTimeMillis() > expiresAt
                if (status == "pending" && !expired) {
                    AlertLauncher.ring(this@GuardianMessagingService, commandId)
                }
            }
    }

    override fun onNewToken(token: String) {
        // Devices sign in anonymously; the token is stored with the device for
        // the console to use when nudging the phone.
        val deviceId = GuardianPrefs.deviceId(this)
        FirebaseTokenStore.save(this, deviceId, token)
    }
}
