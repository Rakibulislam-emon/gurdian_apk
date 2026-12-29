package com.guardian.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.PowerManager
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.google.android.gms.location.LocationServices
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.DatabaseReference
import com.google.firebase.database.ServerValue
import com.google.firebase.database.ValueEventListener

/**
 * One place that stores location points, tracks total fix count and reports the
 * phone's location capabilities to the console.
 *
 * A fix is written to `location/current` and appended to the 7-day
 * `location/trail`. The shape is unchanged from earlier versions so existing
 * consoles keep reading it; `src` only says whether the point came from a
 * one-shot request ("now") or a live session ("live").
 */
object LocationStore {

    const val SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000L
    private const val PRUNE_EVERY = 50
    private var writesSincePrune = 0

    fun granted(context: Context, permission: String): Boolean =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    fun hasPermission(context: Context): Boolean =
        granted(context, Manifest.permission.ACCESS_FINE_LOCATION) ||
            granted(context, Manifest.permission.ACCESS_COARSE_LOCATION)

    /** "Allow all the time" is only a separate grant on Android 10 (API 29) and newer. */
    fun hasBackgroundLocation(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return hasPermission(context)
        return granted(context, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
    }

    /**
     * A one-shot fix needs either a visible app screen (while-in-use permission
     * is enough then) or the "Allow all the time" location permission.
     */
    fun canUseLocationNow(context: Context): Boolean =
        hasPermission(context) && (AppVisibility.isVisible || hasBackgroundLocation(context))

    fun systemLocationEnabled(context: Context): Boolean {
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return runCatching { LocationManagerCompat.isLocationEnabled(lm) }.getOrDefault(false)
    }

    fun write(context: Context, location: Location, src: String) {
        val deviceRef = DeviceOps.deviceRef(context)
        val now = System.currentTimeMillis()
        val fix = mapOf(
            "lat" to location.latitude,
            "lng" to location.longitude,
            "acc" to location.accuracy.toDouble(),
            "speed" to location.speed.toDouble(),
            "provider" to location.provider,
            "src" to src,
            // `ts` is resolved by the server when the write arrives; `at` is the
            // real capture time, so offline points keep their true timestamp.
            "at" to now,
            "ts" to ServerValue.TIMESTAMP
        )
        deviceRef.child("location").child("current").setValue(fix)
        val key = now.toString().padStart(17, '0')
        deviceRef.child("location").child("trail").child(key).setValue(fix)

        val total = GuardianPrefs.bumpFixCount(context)
        DeviceOps.debug(
            context, "location",
            "fixAt" to now,
            "fixCount" to total,
            "fixProvider" to location.provider,
            "fixAcc" to location.accuracy.toDouble(),
            "fixSrc" to src,
            "lastAttemptAt" to now,
            "lastAttemptOk" to true,
            "lastAttemptCode" to "",
            "lastAttemptSrc" to src,
            "lastError" to null,
            "lastErrorAt" to null,
            "locationEnabled" to systemLocationEnabled(context)
        )
        // Keeps presence.lastSeen fresh and picks the right mode (live / standby / off).
        runCatching { Presence.heartbeat(context, Presence.currentMode(context)) }

        if (++writesSincePrune >= PRUNE_EVERY) {
            writesSincePrune = 0
            pruneTrail(deviceRef)
        }
    }

    /** A "Get location now" request started: visible in diagnostics while it runs. */
    fun attemptStarted(context: Context) {
        DeviceOps.debug(
            context, "location",
            "lastAttemptAt" to System.currentTimeMillis(),
            "lastAttemptOk" to false,
            "lastAttemptCode" to "running",
            "lastAttemptSrc" to null
        )
    }

    /** A "Get location now" request ended without a fix; never touches fix fields. */
    fun attemptFailed(context: Context, code: String) {
        DeviceOps.debug(
            context, "location",
            "lastAttemptAt" to System.currentTimeMillis(),
            "lastAttemptOk" to false,
            "lastAttemptCode" to code,
            "lastAttemptSrc" to null
        )
    }

    private fun pruneTrail(deviceRef: DatabaseReference) {
        val cutoff = System.currentTimeMillis() - SEVEN_DAYS
        deviceRef.child("location").child("trail")
            .addListenerForSingleValueEvent(object : ValueEventListener {
                override fun onDataChange(snapshot: DataSnapshot) {
                    for (child in snapshot.children) {
                        val at = child.child("at").getValue(Long::class.java)
                        val ts = child.child("ts").getValue(Long::class.java) ?: continue
                        if ((at ?: ts) < cutoff) child.ref.setValue(null)
                    }
                }

                override fun onCancelled(error: DatabaseError) { /* ignore */ }
            })
    }

    /** Publishes what the phone can currently do to `debug/location` (cheap, no GPS request). */
    fun snapshot(context: Context) {
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val fusedOk = runCatching {
            LocationServices.getFusedLocationProviderClient(context)
            true
        }.getOrDefault(false)
        DeviceOps.debug(
            context, "location",
            "fine" to granted(context, Manifest.permission.ACCESS_FINE_LOCATION),
            "coarse" to granted(context, Manifest.permission.ACCESS_COARSE_LOCATION),
            "bgLocation" to hasBackgroundLocation(context),
            "alive" to LocationForegroundService.isLiveRunning,
            "locationEnabled" to systemLocationEnabled(context),
            "gpsEnabled" to runCatching { lm?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true }.getOrDefault(false),
            "networkEnabled" to runCatching { lm?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true }.getOrDefault(false),
            "ignoringBatteryOpt" to runCatching { pm?.isIgnoringBatteryOptimizations(context.packageName) == true }.getOrDefault(false),
            "fusedOk" to fusedOk,
            "platformFallback" to false,
            "sdk" to Build.VERSION.SDK_INT,
            "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "appVisible" to AppVisibility.isVisible
        )
    }
}
