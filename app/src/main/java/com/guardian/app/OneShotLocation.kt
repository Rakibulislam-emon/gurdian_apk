package com.guardian.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/**
 * A single fresh location fix, used only for "Get location now" requests.
 *
 * No foreground location service and no periodic updates are left behind: the
 * listeners exist for the seconds it takes to get one point and are removed
 * immediately afterwards, so Android's location privacy indicator is visible
 * only while the fix is actually being taken.
 *
 * The caller must make sure the app may access location in the background right
 * now ([LocationStore.canUseLocationNow]): a visible screen or the "Allow all
 * the time" permission.
 */
object OneShotLocation {

    data class Fix(val location: Location, val source: String)

    const val TIMEOUT_MS = 40_000L
    private const val GOOD_ACCURACY_M = 60f

    @SuppressLint("MissingPermission")
    suspend fun get(context: Context, timeoutMs: Long = TIMEOUT_MS): Fix? {
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
        if (!LocationManagerCompat.isLocationEnabled(lm)) return null
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wake = runCatching {
            pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "guardian:oneshot")?.apply {
                setReferenceCounted(false)
                acquire(timeoutMs + 5_000L)
            }
        }.getOrNull()
        try {
            return suspendCancellableCoroutine { cont ->
                Waiter(context, lm, cont).start(timeoutMs)
            }
        } finally {
            runCatching { if (wake?.isHeld == true) wake.release() }
        }
    }

    /**
     * Races the fused one-shot request and location updates against the
     * platform providers and finishes with the first good fix (or the most
     * accurate one seen when the timeout hits).
     */
    private class Waiter(
        private val context: Context,
        private val lm: LocationManager,
        private val cont: kotlinx.coroutines.CancellableContinuation<Fix?>
    ) {
        private val main = Handler(Looper.getMainLooper())
        private val startedAtMs = SystemClock.elapsedRealtime()
        private var finished = false
        private var best: Fix? = null
        private var token: CancellationTokenSource? = null
        private var platformRegistered = false
        private val fused = runCatching { LocationServices.getFusedLocationProviderClient(context) }.getOrNull()

        private val fusedCallback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                result.locations.lastOrNull()?.let { offer(it, "fused") }
            }
        }

        private val platformListener = object : android.location.LocationListener {
            override fun onLocationChanged(location: Location) {
                offer(location, "platform")
            }
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
            @Deprecated("Deprecated in Java")
            override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) {}
        }

        fun start(timeoutMs: Long) {
            main.postDelayed({ finish(best) }, timeoutMs)
            cont.invokeOnCancellation {
                finished = true
                cleanup()
            }

            val client = fused
            if (client != null) {
                runCatching {
                    token = CancellationTokenSource()
                    val request = CurrentLocationRequest.Builder()
                        .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
                        .setMaxUpdateAgeMillis(0L)
                        .build()
                    client.getCurrentLocation(request, token!!.token)
                        .addOnSuccessListener { loc -> loc?.let { offer(it, "fused") } }
                        .addOnFailureListener { /* the update request below still runs */ }
                    main.postDelayed({ runCatching { token?.cancel() } }, 36_000L)
                }
                runCatching {
                    val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 1_000L)
                        .setMinUpdateIntervalMillis(0L)
                        .setMinUpdateDistanceMeters(0f)
                        .setWaitForAccurateLocation(false)
                        .setMaxUpdates(40)
                        .build()
                    client.requestLocationUpdates(request, fusedCallback, Looper.getMainLooper())
                }
            }

            // Platform providers as well: works when Play Services is missing, or
            // when the fused provider is slow to start.
            runCatching {
                val fine = ContextCompat.checkSelfPermission(
                    context, Manifest.permission.ACCESS_FINE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                val coarse = ContextCompat.checkSelfPermission(
                    context, Manifest.permission.ACCESS_COARSE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                val providers = buildList {
                    if (fine && lm.allProviders.contains(LocationManager.GPS_PROVIDER)) {
                        add(LocationManager.GPS_PROVIDER)
                    }
                    if ((fine || coarse) && lm.allProviders.contains(LocationManager.NETWORK_PROVIDER)) {
                        add(LocationManager.NETWORK_PROVIDER)
                    }
                }
                for (provider in providers) {
                    lm.requestLocationUpdates(provider, 1_000L, 0f, platformListener, Looper.getMainLooper())
                    platformRegistered = true
                }
            }

            if (fused == null && !platformRegistered) finish(null)
        }

        private fun offer(location: Location, source: String) {
            if (finished) return
            // Skip points that were already cached before this request started.
            if (location.elapsedRealtimeNanos > 0L) {
                val ageMs = (SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos) / 1_000_000L
                val elapsed = SystemClock.elapsedRealtime() - startedAtMs
                if (ageMs > elapsed + 2_000L) return
            }
            if (location.latitude == 0.0 && location.longitude == 0.0) return
            val fix = Fix(location, source)
            if (best == null || location.accuracy < best!!.location.accuracy) best = fix
            if (location.accuracy <= GOOD_ACCURACY_M) finish(fix)
        }

        private fun finish(fix: Fix?) {
            if (finished) return
            finished = true
            cleanup()
            if (cont.isActive) cont.resume(fix)
        }

        private fun cleanup() {
            runCatching { fused?.removeLocationUpdates(fusedCallback) }
            runCatching { token?.cancel() }
            if (platformRegistered) runCatching { lm.removeUpdates(platformListener) }
            platformRegistered = false
            main.removeCallbacksAndMessages(null)
        }
    }
}
