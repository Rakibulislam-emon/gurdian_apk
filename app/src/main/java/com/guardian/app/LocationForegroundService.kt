package com.guardian.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import com.google.firebase.Firebase
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.ValueEventListener
import com.google.firebase.database.database

/**
 * Live mode only: a short, time-boxed, visible location session.
 *
 * Started when the console switches Live mode on (`policy.liveUntil` in the
 * future) while sharing is enabled, and stopped the moment that window ends,
 * the console turns Live mode off, or sharing is switched off on the phone.
 *
 * There is no idle tracking any more: when Live mode is off this service is
 * not running and no location request exists, so Android shows no location
 * privacy indicator. One-off "Get location now" requests do not use this
 * service at all (see OneShotLocation).
 */
class LocationForegroundService : Service() {

    private var fused: FusedLocationProviderClient? = null
    private lateinit var callback: LocationCallback
    private val handler = Handler(Looper.getMainLooper())
    private var wakeLock: PowerManager.WakeLock? = null
    private var policyListener: ValueEventListener? = null
    private var currentRequest: LocationRequest? = null
    private var platformListener: android.location.LocationListener? = null
    private var platformRegistered = false
    private var foregroundStarted = false
    private var updatesStarted = false
    private var liveUntil = 0L

    private val stopRunnable = Runnable {
        // Window elapsed: clear the stale timestamp so both sides agree.
        DeviceOps.clearExpiredLiveUntil(this)
        stopSelf()
    }

    override fun onCreate() {
        super.onCreate()
        fused = runCatching { LocationServices.getFusedLocationProviderClient(this) }
            .onFailure { diagError("fusedInit", it) }
            .getOrNull()
        callback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                diag("callbackAt" to System.currentTimeMillis(), "available" to true)
                result.locations.lastOrNull()?.let { onLocation(it) }
            }
        }
        NotesNotifications.ensureChannel(this)
        observePolicy()
        diag(
            "onCreateAt" to System.currentTimeMillis(),
            "alive" to true,
            "mode" to "live",
            "fusedOk" to (fused != null),
            "fine" to hasPermission(Manifest.permission.ACCESS_FINE_LOCATION),
            "coarse" to hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION),
            "bgLocation" to LocationStore.hasBackgroundLocation(this),
            "locationEnabled" to systemLocationEnabled(),
            "fgError" to "",
            "requestError" to "",
            "lastError" to ""
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val fromIntent = intent?.getLongExtra(EXTRA_LIVE_UNTIL, 0L) ?: 0L
        if (fromIntent > liveUntil) liveUntil = fromIntent

        if (!GuardianPrefs.isSharing(this) || liveUntil <= System.currentTimeMillis()) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!startAsForeground()) {
            stopSelf()
            return START_NOT_STICKY
        }
        isLiveRunning = true
        acquireWakeLock()
        runCatching { startLocationUpdates() }
            .onFailure { diagError("startLocationUpdates", it) }
        scheduleStop()
        writePresence()
        LocationStore.snapshot(this)
        return START_NOT_STICKY
    }

    private fun startAsForeground(): Boolean {
        if (foregroundStarted) return true
        val notification = buildNotification()
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            foregroundStarted = true
            diag("fgOk" to true, "fgError" to "", "mode" to "live")
            true
        } catch (e: Exception) {
            diag("fgOk" to false, "fgError" to (e.javaClass.simpleName + ": " + e.message))
            diagError("startForeground", e)
            false
        }
    }

    private fun buildNotification(): Notification {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pending = PendingIntent.getActivity(
            this, 0, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, NotesNotifications.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_edit)
            .setContentTitle("Notes sync active")
            .setContentText("Live location sharing is on")
            .setContentIntent(pending)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "guardian:live").apply {
            setReferenceCounted(false)
            // Never hold longer than a live window; the service also stops itself.
            acquire(MAX_LIVE_MS + 60_000L)
        }
    }

    /** Live mode / siren code are written by the console under policy. */
    private fun observePolicy() {
        if (policyListener != null) return
        val deviceId = GuardianPrefs.deviceId(this)
        val policyRef = Firebase.database.reference
            .child("devices").child(deviceId).child("policy")
        runCatching { policyRef.keepSynced(true) }
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                snapshot.child("sirenPin").getValue(String::class.java)
                    ?.let { GuardianPrefs.setSirenPin(this@LocationForegroundService, it) }
                // Absent node = no policy written yet; keep the window from the
                // start intent instead of treating it as "off".
                if (snapshot.hasChild("liveUntil")) {
                    liveUntil = snapshot.child("liveUntil").getValue(Long::class.java) ?: 0L
                }
                val wanted = GuardianPrefs.isSharing(this@LocationForegroundService) &&
                    liveUntil > System.currentTimeMillis()
                if (!wanted) {
                    if (liveUntil in 1..System.currentTimeMillis()) DeviceOps.clearExpiredLiveUntil(this@LocationForegroundService)
                    stopSelf()
                } else {
                    scheduleStop()
                }
            }

            override fun onCancelled(error: DatabaseError) { /* keep the window we have */ }
        }
        policyListener = listener
        policyRef.addValueEventListener(listener)
    }

    private fun scheduleStop() {
        handler.removeCallbacks(stopRunnable)
        val left = (liveUntil - System.currentTimeMillis()).coerceAtLeast(0L)
        handler.postDelayed(stopRunnable, left + 500L)
    }

    @SuppressLint("MissingPermission")
    private fun startLocationUpdates() {
        if (updatesStarted) return
        updatesStarted = true
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, LIVE_INTERVAL)
            .setMinUpdateIntervalMillis(10_000L)
            .setMinUpdateDistanceMeters(0f)
            .setWaitForAccurateLocation(false)
            .build()
        currentRequest = request
        val client = fused
        if (client == null) {
            diag("requestOk" to false, "requestError" to "fused unavailable - using platform GPS")
            requestPlatformFallback()
        } else {
            try {
                client.requestLocationUpdates(request, callback, Looper.getMainLooper())
                diag(
                    "requestAt" to System.currentTimeMillis(),
                    "requestOk" to true,
                    "requestError" to "",
                    "mode" to "live",
                    "intervalMs" to LIVE_INTERVAL
                )
                requestQuickFirstFix(client)
            } catch (e: Exception) {
                diag("requestOk" to false, "requestError" to (e.javaClass.simpleName + ": " + e.message))
                diagError("requestLocationUpdates", e)
                requestPlatformFallback()
            }
        }
        // A very recent cached point gives the map something right away while
        // the first fresh live fix is on its way.
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        for (provider in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
            val loc = runCatching { lm?.getLastKnownLocation(provider) }.getOrNull() ?: continue
            if (System.currentTimeMillis() - loc.time < 60_000L) {
                onLocation(loc)
                break
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun requestQuickFirstFix(client: FusedLocationProviderClient) {
        runCatching {
            val request = CurrentLocationRequest.Builder()
                .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
                .setMaxUpdateAgeMillis(10_000L)
                .build()
            val token = CancellationTokenSource()
            handler.postDelayed({ runCatching { token.cancel() } }, 30_000L)
            client.getCurrentLocation(request, token.token)
                .addOnSuccessListener { loc -> if (loc != null) onLocation(loc) }
                .addOnFailureListener { e -> diagError("getCurrentLocation", e) }
        }.onFailure { diagError("getCurrentLocationCall", it) }
    }

    /** Fallback for phones where the fused provider is unavailable or refuses. */
    @SuppressLint("MissingPermission")
    private fun requestPlatformFallback() {
        if (platformRegistered) return
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return
        val listener = platformListener ?: object : android.location.LocationListener {
            override fun onLocationChanged(location: Location) {
                diag("platformFix" to true)
                onLocation(location)
            }
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
            @Deprecated("Deprecated in Java")
            override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) {}
        }.also { platformListener = it }
        val fine = hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
        val providers = buildList {
            if (fine) add(LocationManager.GPS_PROVIDER)
            if (fine || coarse) add(LocationManager.NETWORK_PROVIDER)
        }
        var any = false
        for (provider in providers) {
            runCatching {
                if (lm.allProviders.contains(provider)) {
                    lm.requestLocationUpdates(provider, LIVE_INTERVAL, 0f, listener, Looper.getMainLooper())
                    any = true
                }
            }.onFailure { diagError("platform:$provider", it) }
        }
        platformRegistered = any
        diag("platformFallback" to any, "platformProviders" to providers.joinToString(","))
    }

    private fun onLocation(location: Location) {
        LocationStore.write(this, location, "live")
        diag("mode" to "live", "intervalMs" to LIVE_INTERVAL)
    }

    private fun writePresence() {
        GuardianPrefs.setLocationServiceSeen(this)
        Presence.heartbeat(this, Presence.currentMode(this))
    }

    private fun hasPermission(permission: String): Boolean =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    private fun systemLocationEnabled(): Boolean {
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return runCatching { LocationManagerCompat.isLocationEnabled(lm) }.getOrDefault(false)
    }

    private fun diag(vararg pairs: Pair<String, Any?>) {
        DeviceOps.debug(this, "location", *pairs)
    }

    private fun diagError(where: String, error: Throwable) {
        diag(
            "lastError" to "$where: ${error.javaClass.simpleName}: ${error.message}",
            "lastErrorAt" to System.currentTimeMillis()
        )
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        runCatching { currentRequest?.let { fused?.removeLocationUpdates(callback) } }
        runCatching { fused?.removeLocationUpdates(callback) }
        if (platformRegistered) {
            val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            platformListener?.let { l -> runCatching { lm?.removeUpdates(l) } }
            platformRegistered = false
        }
        policyListener?.let {
            Firebase.database.reference.child("devices")
                .child(GuardianPrefs.deviceId(this)).child("policy")
                .removeEventListener(it)
        }
        policyListener = null
        runCatching { wakeLock?.release() }
        wakeLock = null
        val stillWanted = GuardianPrefs.isSharing(this) && liveUntil > System.currentTimeMillis()
        isLiveRunning = false
        GuardianPrefs.setLocationServiceSeen(this, 0L)
        diag(
            "alive" to false,
            "destroyedAt" to System.currentTimeMillis(),
            "normalStop" to !stillWanted,
            "mode" to "live",
            "intervalMs" to LIVE_INTERVAL
        )
        runCatching { LocationStore.snapshot(this) }
        // Presence must stop claiming "live" the moment the service is gone.
        runCatching { Presence.heartbeat(this, Presence.currentMode(this)) }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val NOTIFICATION_ID = 1001
        const val EXTRA_LIVE_UNTIL = "liveUntil"
        const val LIVE_INTERVAL = 20_000L
        const val MAX_LIVE_MS = 45 * 60 * 1000L

        /** True while a Live mode location session is actually running. */
        @Volatile
        var isLiveRunning: Boolean = false
            private set

        fun startLive(context: Context, liveUntil: Long) {
            val intent = Intent(context, LocationForegroundService::class.java)
                .putExtra(EXTRA_LIVE_UNTIL, liveUntil)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, LocationForegroundService::class.java))
        }
    }
}
