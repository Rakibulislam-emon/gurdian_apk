package com.guardian.app

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import com.google.firebase.Firebase
import com.google.firebase.database.ServerValue
import com.google.firebase.database.database

/**
 * Publishes the phone's liveness to devices/{id}/presence.
 *
 * Called by the command listener (always on while paired) as well as the
 * location service, so "online" means the app is connected to Firebase — not
 * that location sharing happens to be on. The RTDB onDisconnect handler flips
 * online=false whenever the phone loses its connection.
 */
object Presence {
    /**
     * What the console should show for location right now:
     *  - "off"     sharing switched off on the phone
     *  - "live"    a temporary Live mode session is running
     *  - "standby" sharing is on, but location is on demand only (idle)
     */
    fun currentMode(context: Context): String = when {
        !GuardianPrefs.isSharing(context) -> "off"
        LocationForegroundService.isLiveRunning -> "live"
        else -> "standby"
    }

    fun heartbeat(context: Context, mode: String? = null) {
        val deviceId = GuardianPrefs.deviceId(context)
        val ref = Firebase.database.reference
            .child("devices").child(deviceId).child("presence")
        val updates = mutableMapOf<String, Any>(
            "online" to true,
            "lastSeen" to ServerValue.TIMESTAMP,
            "battery" to batteryPercent(context),
            "charging" to isCharging(context),
            "net" to networkType(context),
            // Lets the console tell "sharing stopped" apart from "sharing on but
            // waiting for the first fix" (a common first-install state).
            "sharing" to GuardianPrefs.isSharing(context)
        )
        if (mode != null) updates["mode"] = mode
        ref.updateChildren(updates)
        ref.child("online").onDisconnect().setValue(false)
    }

    fun batteryPercent(context: Context): Int {
        val intent = context.registerReceiver(
            null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)
        ) ?: return -1
        val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
        return if (level < 0 || scale <= 0) -1 else (level * 100 / scale)
    }

    fun isCharging(context: Context): Boolean {
        val intent = context.registerReceiver(
            null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)
        ) ?: return false
        return intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1) == BatteryManager.BATTERY_STATUS_CHARGING
    }

    fun networkType(context: Context): String {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
        val network = cm.activeNetwork ?: return "none"
        val caps = cm.getNetworkCapabilities(network) ?: return "unknown"
        return when {
            caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
            else -> "other"
        }
    }
}
