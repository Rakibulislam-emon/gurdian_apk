package com.guardian.app

import android.content.Context
import com.google.firebase.Firebase
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.DatabaseReference
import com.google.firebase.database.MutableData
import com.google.firebase.database.ServerValue
import com.google.firebase.database.Transaction
import com.google.firebase.database.database

/**
 * Small shared writers for the device's own node in Firebase.
 *
 * Commands are plain objects under `devices/{id}/commands/{commandId}`:
 * `{ type, payload, status, createdAt, expiresAt }` written by the console and
 * `status` / `doneAt` / `errorCode` written back by whichever short session
 * handled them (photo session, one-shot location, alert, unpair).
 *
 * Diagnostics are small, non-sensitive status fields under
 * `devices/{id}/debug/{section}` so a phone can be inspected from the console
 * without adb.
 */
object DeviceOps {

    fun deviceRef(context: Context): DatabaseReference =
        Firebase.database.reference.child("devices").child(GuardianPrefs.deviceId(context))

    fun setCommandStatus(
        context: Context,
        commandId: String,
        status: String,
        errorCode: String? = null
    ) {
        val updates = mutableMapOf<String, Any>(
            "status" to status,
            "doneAt" to ServerValue.TIMESTAMP
        )
        if (errorCode != null) updates["errorCode"] = errorCode
        runCatching {
            deviceRef(context).child("commands").child(commandId).updateChildren(updates)
        }
    }

    fun debug(context: Context, section: String, vararg pairs: Pair<String, Any?>) {
        runCatching {
            val payload = pairs.toMap().toMutableMap()
            payload["at"] = ServerValue.TIMESTAMP
            payload["version"] = BuildConfig.VERSION_NAME
            deviceRef(context).child("debug").child(section).updateChildren(payload)
        }
    }

    /** Turns Live mode off immediately (used when sharing is stopped on the phone). */
    fun clearLiveUntil(context: Context) {
        runCatching { deviceRef(context).child("policy").child("liveUntil").setValue(0L) }
    }

    /**
     * Clears `policy.liveUntil` once the window is already in the past. A
     * transaction so a fresh Live-mode toggle written at the same moment is
     * never wiped.
     */
    fun clearExpiredLiveUntil(context: Context) {
        runCatching {
            val ref = deviceRef(context).child("policy").child("liveUntil")
            ref.runTransaction(object : Transaction.Handler {
                override fun doTransaction(current: MutableData): Transaction.Result {
                    val value = current.getValue(Long::class.java) ?: 0L
                    if (value in 1..System.currentTimeMillis()) current.value = 0L
                    return Transaction.success(current)
                }

                override fun onComplete(
                    error: DatabaseError?,
                    committed: Boolean,
                    snapshot: DataSnapshot?
                ) { /* best effort */ }
            })
        }
    }
}
