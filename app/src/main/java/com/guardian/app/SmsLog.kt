package com.guardian.app

import android.content.Context
import android.text.format.DateFormat
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase

/**
 * Records every SMS the offline trigger sees.
 *
 * The summary is stored locally (shown on the phone) and written to
 * `devices/{id}/debug/lastSms` (shown in the console). The body is redacted so
 * the siren code never leaves the phone, and with RTDB disk persistence on the
 * Firebase write is queued while offline and flushed on reconnect.
 */
object SmsLog {

    fun record(context: Context, sender: String?, body: String, result: String) {
        val at = System.currentTimeMillis()
        val redacted = redact(body)
        val clock = runCatching { DateFormat.format("HH:mm", at).toString() }.getOrDefault("")
        val summary = if (clock.isEmpty()) "$result · $redacted" else "$result · $redacted · $clock"

        runCatching { GuardianPrefs.setLastSms(context, at, summary) }

        runCatching {
            val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return
            val deviceId = GuardianPrefs.deviceId(context)
            FirebaseDatabase.getInstance()
                .getReference("devices/$deviceId/debug/lastSms")
                .setValue(
                    mapOf(
                        "at" to at,
                        "sender" to (sender ?: ""),
                        "body" to redacted,
                        "result" to result,
                        "uid" to uid
                    )
                )
        }
    }

    /** "RING 0069" -> "RING ####": the code is never stored or uploaded. */
    private fun redact(body: String): String = body.replace(Regex("\\d"), "#").take(40)
}
