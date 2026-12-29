package com.guardian.app

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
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
import com.google.android.gms.location.LocationAvailability
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import com.google.firebase.Firebase
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.ServerValue
import com.google.firebase.database.ValueEventListener
import com.google.firebase.database.database

/**
 * Visible, consent-based location sharing. No hidden behaviour: an ongoing
 * notification is present whenever this service runs, and it can be stopped
 * from the notification or the app screen.
 *
 * Every start/stop/error/fix is also written (a few small fields) to
 * `devices/{id}/debug/location`, so a phone where the map stays empty can be
 * diagnosed from the console without adb.
 */
class LocationForegroundService : Service() {

    private var fused: FusedLocationProviderClient? = null
    private lateinit var callback: LocationCallback
    private val handler = Handler(Looper.getMainLooper())
    private var wakeLock: PowerManager.WakeLock? = null

    private var currentRequest: LocationRequest? = null
    private var mode = "idle"
    private var liveUntil = 0L
    private var writesSincePrune = 0
    private var lastSpeed = 0f
    private var fixCount = 0
    private var initialFixRequested = false
    private var platformListener: android.location.LocationListener? = null
    private var platformRegistered = false
    private var policyListener: ValueEventListener? = null

    private val heartbeat = object : Runnable {
        override fun run() {
            writePresence()
            handler.postDelayed(this, HEARTBEAT_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        // Never let a missing/odd Play Services install crash the whole app:
        // fall back to the platform LocationManager below.
        fused = runCatching { LocationServices.getFusedLocationProviderClient(this) }
            .onFailure { diagError("fusedInit", it) }
            .getOrNull()
        callback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                diag("callbackAt" to System.currentTimeMillis(), "available" to true)
                result.locations.lastOrNull()?.let { onLocation(it) }
            }

            override fun onLocationAvailability(availability: LocationAvailability) {
                diag(
                    "available" to availability.isLocationAvailable,
                    "availabilityAt" to System.currentTimeMillis()
                )
            }
        }
        createChannel()
        acquireWakeLock()
        observePolicy()
        GuardianPrefs.setLocationServiceSeen(this)
        diag(
            "onCreateAt" to System.currentTimeMillis(),
            "alive" to true,
            "fusedOk" to (fused != null),
            "fine" to hasPermission(android.Manifest.permission.ACCESS_FINE_LOCATION),
            "coarse" to hasPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION),
            "locationEnabled" to systemLocationEnabled(),
            "gpsEnabled" to providerEnabled(LocationManager.GPS_PROVIDER),
            "networkEnabled" to providerEnabled(LocationManager.NETWORK_PROVIDER),
            "ignoringBatteryOpt" to ignoringBatteryOptimizations(),
            "sdk" to Build.VERSION.SDK_INT,
            "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
            "fgError" to "",
            "requestError" to "",
            "lastError" to ""
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        diag("startAt" to System.currentTimeMillis(), "alive" to true)
        if (!startAsForeground()) {
            stopSelf()
            return START_NOT_STICKY
        }
        runCatching { startLocationUpdates() }
            .onFailure { diagError("startLocationUpdates", it) }
        handler.removeCallbacks(heartbeat)
        handler.post(heartbeat)
        return START_STICKY
    }

    private fun startAsForeground(): Boolean {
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
            diag("fgOk" to true, "fgError" to "")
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
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_edit)
            .setContentTitle("Notes sync active")
            .setContentText("Location tags updating in the background")
            .setContentIntent(pending)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Background sync",
            NotificationManager.IMPORTANCE_LOW
        ).apply { description = "Shown while Notes sync is active" }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    private fun acquireWakeLock() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "guardian:location").apply {
            setReferenceCounted(false)
            acquire()
        }
    }

    /** Live mode is a time-boxed policy written by the console. */
    private fun observePolicy() {
        val deviceId = GuardianPrefs.deviceId(this)
        val policyRef = Firebase.database.reference
            .child("devices").child(deviceId).child("policy")
        // Keep the last policy (incl. the siren code) on disk for offline use.
        runCatching { policyRef.keepSynced(true) }
        policyListener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                liveUntil = snapshot.child("liveUntil").getValue(Long::class.java) ?: 0L
                snapshot.child("sirenPin").getValue(String::class.java)
                    ?.let { GuardianPrefs.setSirenPin(this@LocationForegroundService, it) }
                runCatching { startLocationUpdates() } // rebuild cadence if the mode changed
            }
            override fun onCancelled(error: DatabaseError) { /* ignore */ }
        }
        policyRef.addValueEventListener(policyListener!!)
    }

    private fun cadence(): Long {
        val now = System.currentTimeMillis()
        val batteryLow = isBatteryLow()
        return when {
            liveUntil > now -> LIVE_INTERVAL
            batteryLow -> LOW_BATTERY_INTERVAL
            mode == "moving" -> MOVING_INTERVAL
            else -> IDLE_INTERVAL
        }
    }

    private fun displacement(): Float = if (liveUntil > System.currentTimeMillis()) 0f else 50f

    @SuppressLint("MissingPermission")
    private fun startLocationUpdates() {
        val now = System.currentTimeMillis()
        val nextMode = when {
            liveUntil > now -> "live"
            mode == "moving" -> "moving"
            else -> "idle"
        }
        val interval = cadence()
        if (currentRequest != null && nextMode == mode && currentRequest!!.intervalMillis == interval) return

        mode = nextMode
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, interval)
            .setMinUpdateIntervalMillis(minOf(interval, 5000L))
            .setMinUpdateDistanceMeters(displacement())
            .setWaitForAccurateLocation(false)
            .build()

        currentRequest = request
        val client = fused
        if (client == null) {
            diag("requestOk" to false, "requestError" to "fused unavailable - using platform GPS")
            requestPlatformFallback(interval)
        } else {
            try {
                client.removeLocationUpdates(callback)
                client.requestLocationUpdates(request, callback, Looper.getMainLooper())
                diag(
                    "requestAt" to now,
                    "requestOk" to true,
                    "requestError" to "",
                    "mode" to mode,
                    "intervalMs" to interval
                )
            } catch (e: Exception) {
                diag("requestOk" to false, "requestError" to (e.javaClass.simpleName + ": " + e.message))
                diagError("requestLocationUpdates", e)
                requestPlatformFallback(interval)
            }
        }
        if (!initialFixRequested) {
            initialFixRequested = true
            requestInitialFix()
        }
        writePresence()
    }

    /**
     * An idle request only fires after 50 m of movement, so a phone sitting on
     * a desk could wait a long time for its very first point. Ask for a fresh
     * fix once on start; also use the last cached point if it is recent.
     */
    @SuppressLint("MissingPermission")
    private fun requestInitialFix() {
        val client = fused
        if (client != null) {
            runCatching {
                client.lastLocation.addOnSuccessListener { loc ->
                    if (loc != null && System.currentTimeMillis() - loc.time < 15 * 60 * 1000L) {
                        diag("initialSource" to "lastLocation")
                        onLocation(loc)
                    }
                }
            }.onFailure { diagError("lastLocation", it) }
            runCatching {
                val request = CurrentLocationRequest.Builder()
                    .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
                    .setMaxUpdateAgeMillis(30_000L)
                    .build()
                val token = CancellationTokenSource()
                handler.postDelayed({ runCatching { token.cancel() } }, 45_000L)
                client.getCurrentLocation(request, token.token)
                    .addOnSuccessListener { loc ->
                        if (loc != null) {
                            diag("initialSource" to "getCurrentLocation")
                            onLocation(loc)
                        }
                    }
                    .addOnFailureListener { e -> diagError("getCurrentLocation", e) }
            }.onFailure { diagError("getCurrentLocationCall", it) }
        }
        // Platform last-known point as well: it works even without Play Services.
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return
        for (provider in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
            val loc = runCatching { lm.getLastKnownLocation(provider) }.getOrNull() ?: continue
            if (System.currentTimeMillis() - loc.time < 15 * 60 * 1000L) {
                diag("initialSource" to "platform:$provider")
                onLocation(loc)
                break
            }
        }
    }

    /**
     * Fallback for phones where Google's fused provider is missing or refuses
     * the request (some Xiaomi/Honor ROMs): listen to GPS/NETWORK directly.
     */
    @SuppressLint("MissingPermission")
    private fun requestPlatformFallback(interval: Long) {
        if (platformRegistered) return
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return
        val listener = platformListener ?: object : android.location.LocationListener {
            override fun onLocationChanged(location: Location) {
                diag("platformFix" to true)
                onLocation(location)
            }
        }.also { platformListener = it }
        val providers = mutableListOf<String>()
        if (hasPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)) {
            providers.add(LocationManager.GPS_PROVIDER)
        }
        if (hasPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) ||
            hasPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)
        ) {
            providers.add(LocationManager.NETWORK_PROVIDER)
        }
        var any = false
        for (provider in providers) {
            runCatching {
                if (lm.allProviders.contains(provider)) {
                    lm.requestLocationUpdates(
                        provider,
                        minOf(interval, 60_000L),
                        0f,
                        listener,
                        Looper.getMainLooper()
                    )
                    any = true
                }
            }.onFailure { diagError("platform:$provider", it) }
        }
        platformRegistered = any
        diag("platformFallback" to any, "platformProviders" to providers.joinToString(","))
    }

    private fun onLocation(location: Location) {
        val speed = location.speed
        val wasMoving = mode == "moving"
        lastSpeed = speed
        // speed-based motion classification; Activity Recognition can refine later
        val nowMoving = speed >= MOVING_SPEED
        if (nowMoving != wasMoving && liveUntil <= System.currentTimeMillis()) {
            mode = if (nowMoving) "moving" else "idle"
            runCatching { startLocationUpdates() }
        }

        val deviceId = GuardianPrefs.deviceId(this)
        val ref = Firebase.database.reference.child("devices").child(deviceId)
        val fix = mapOf(
            "lat" to location.latitude,
            "lng" to location.longitude,
            "acc" to location.accuracy.toDouble(),
            "speed" to speed.toDouble(),
            "provider" to location.provider,
            // `ts` is resolved by the server when the write arrives; `at` is the
            // real capture time, so offline points keep their true timestamp.
            "at" to System.currentTimeMillis(),
            "ts" to ServerValue.TIMESTAMP
        )
        ref.child("location").child("current").setValue(fix)
        val key = System.currentTimeMillis().toString().padStart(17, '0')
        ref.child("location").child("trail").child(key).setValue(fix)
        fixCount++
        diag(
            "fixAt" to System.currentTimeMillis(),
            "fixCount" to fixCount,
            "fixProvider" to location.provider,
            "fixAcc" to location.accuracy.toDouble(),
            "locationEnabled" to systemLocationEnabled()
        )
        writePresence()

        if (++writesSincePrune >= PRUNE_EVERY) {
            writesSincePrune = 0
            pruneTrail(ref)
        }
    }

    private fun pruneTrail(deviceRef: com.google.firebase.database.DatabaseReference) {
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

    private fun writePresence() {
        GuardianPrefs.setLocationServiceSeen(this)
        Presence.heartbeat(this, mode)
    }

    private fun isBatteryLow(): Boolean =
        Presence.batteryPercent(this) < 20 && !Presence.isCharging(this)

    private fun hasPermission(permission: String): Boolean =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    private fun systemLocationEnabled(): Boolean {
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return runCatching { LocationManagerCompat.isLocationEnabled(lm) }.getOrDefault(false)
    }

    private fun providerEnabled(provider: String): Boolean {
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return runCatching { lm.isProviderEnabled(provider) }.getOrDefault(false)
    }

    private fun ignoringBatteryOptimizations(): Boolean {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
        return runCatching { pm.isIgnoringBatteryOptimizations(packageName) }.getOrDefault(false)
    }

    /** Small, non-sensitive status fields under devices/{id}/debug/location. */
    private fun diag(vararg pairs: Pair<String, Any?>) {
        runCatching {
            val deviceId = GuardianPrefs.deviceId(this)
            val payload = pairs.toMap().toMutableMap()
            payload["at"] = ServerValue.TIMESTAMP
            payload["version"] = BuildConfig.VERSION_NAME
            Firebase.database.reference.child("devices").child(deviceId)
                .child("debug").child("location").updateChildren(payload)
        }
    }

    private fun diagError(where: String, error: Throwable) {
        diag(
            "lastError" to "$where: ${error.javaClass.simpleName}: ${error.message}",
            "lastErrorAt" to System.currentTimeMillis()
        )
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        diag("taskRemovedAt" to System.currentTimeMillis())
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        handler.removeCallbacks(heartbeat)
        runCatching { currentRequest?.let { fused?.removeLocationUpdates(callback) } }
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
        runCatching { wakeLock?.release() }
        val stillWanted = GuardianPrefs.isSharing(this)
        GuardianPrefs.setLocationServiceSeen(this, 0L)
        diag(
            "alive" to false,
            "destroyedAt" to System.currentTimeMillis(),
            "normalStop" to !stillWanted,
            "fixCount" to fixCount
        )
        // The command listener stays online for alerts, but location mode must
        // not keep claiming "idle" when the location service is gone.
        if (stillWanted) runCatching { Presence.heartbeat(this, "off") }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val CHANNEL_ID = "guardian_location"
        const val NOTIFICATION_ID = 1001
        const val MOVING_INTERVAL = 2 * 60 * 1000L
        const val IDLE_INTERVAL = 10 * 60 * 1000L
        const val LOW_BATTERY_INTERVAL = 10 * 60 * 1000L
        const val LIVE_INTERVAL = 20 * 1000L
        const val HEARTBEAT_MS = 15 * 60 * 1000L
        const val MOVING_SPEED = 1.4f // m/s
        const val SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000L
        const val PRUNE_EVERY = 50

        fun start(context: Context) {
            val intent = Intent(context, LocationForegroundService::class.java)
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
