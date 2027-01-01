package com.guardian.app

import android.Manifest
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.database.ChildEventListener
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.ServerValue
import com.google.firebase.database.ValueEventListener
import com.google.firebase.database.database
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import java.util.UUID

/**
 * Listens for commands from the console.
 *
 * Runs as a `specialUse` foreground service: it never holds the camera,
 * microphone or location, so Android shows no privacy indicator while the
 * phone is idle. The camera type is added only for the seconds a requested
 * photo is actually being taken (and reverted immediately afterwards), and
 * "Get location now" takes one short fix without leaving any location
 * request behind. Live mode is the only path that runs the location service,
 * and only for its short, explicit time window.
 */
class CommandForegroundService : LifecycleService() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var commandListener: ChildEventListener? = null
    private var policyListener: ValueEventListener? = null
    private var connectionListener: ValueEventListener? = null
    private var heartbeat: kotlinx.coroutines.Job? = null
    private val handled = mutableSetOf<String>()
    private var startedForeground = false
    private var cameraPromoted = false
    private var liveUntil = 0L
    private val locationMutex = Mutex()

    override fun onCreate() {
        super.onCreate()
        NotesNotifications.ensureChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        if (startedForeground) {
            ensureSignedInAndListen()
            return START_STICKY
        }
        // Android 15+ forbids starting dataSync / camera / location FGS types
        // from BOOT_COMPLETED; specialUse is allowed. If the system refuses
        // anyway, stop quietly instead of taking the process down.
        if (!startAsForeground()) {
            stopSelf()
            return START_NOT_STICKY
        }
        ensureSignedInAndListen()
        return START_STICKY
    }

    /**
     * Only type this listener ever runs with while idle:
     *  - Android 14+ : specialUse (no privacy indicator, no 6 h dataSync cap)
     *  - Android 10–13: dataSync (specialUse does not exist there)
     *  - Android 8–9 : manifest types, not passed explicitly
     */
    private fun baseForegroundType(): Int = when {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE ->
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ->
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        else -> 0
    }

    private fun buildNotification(): Notification {
        val pending = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return androidx.core.app.NotificationCompat.Builder(this, NotesNotifications.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_edit)
            .setContentTitle("Notes sync active")
            .setContentText("Reminders and sync are running")
            .setContentIntent(pending)
            .setOngoing(true)
            .setPriority(androidx.core.app.NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun startForegroundWith(type: Int) {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && type != 0) {
            startForeground(NOTIFICATION_ID, notification, type)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun startAsForeground(): Boolean {
        val wanted = baseForegroundType()
        return try {
            startForegroundWith(wanted)
            startedForeground = true
            true
        } catch (e: Exception) {
            Log.w("GuardianCmd", "startForeground refused: ${e.message}")
            promptToOpen()
            false
        }
    }

    /** Tells the user to open the app once, when the OS blocks a background start. */
    private fun promptToOpen() {
        val pending = PendingIntent.getActivity(
            this, 1,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = androidx.core.app.NotificationCompat.Builder(this, NotesNotifications.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_edit)
            .setContentTitle("Open Notes to resume sync")
            .setContentText("Tap to restore background sync after the restart")
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        runCatching {
            getSystemService(android.app.NotificationManager::class.java)
                .notify(NOTIFICATION_ID + 5, notification)
        }
    }

    private fun ensureSignedInAndListen() {
        scope.launch {
            try {
                if (Firebase.auth.currentUser == null) Firebase.auth.signInAnonymously().await()
                watchPolicy()
                listenForCommands()
                applyLivePolicy()
            } catch (e: Exception) {
                stopSelf()
            }
        }
    }

    /**
     * Caches the siren code locally (the keypad must work with no internet) and
     * follows the console's Live mode window (`policy.liveUntil`).
     */
    private fun watchPolicy() {
        if (policyListener != null) return
        val ref = Firebase.database.reference
            .child("devices").child(GuardianPrefs.deviceId(this)).child("policy")
        runCatching { ref.keepSynced(true) }
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                snapshot.child("sirenPin").getValue(String::class.java)
                    ?.let { GuardianPrefs.setSirenPin(this@CommandForegroundService, it) }
                liveUntil = snapshot.child("liveUntil").getValue(Long::class.java) ?: 0L
                applyLivePolicy()
            }
            override fun onCancelled(error: DatabaseError) { /* keep the cached code */ }
        }
        policyListener = listener
        ref.addValueEventListener(listener)
    }

    /**
     * Live mode is the only thing that starts the location service. It runs
     * for the console-written window and stops as soon as that window ends,
     * the console turns it off, or sharing is switched off on the phone.
     */
    private fun applyLivePolicy() {
        val now = System.currentTimeMillis()
        val wanted = GuardianPrefs.isSharing(this) && liveUntil > now
        if (wanted) {
            if (!LocationForegroundService.isLiveRunning) {
                try {
                    LocationForegroundService.startLive(this, liveUntil)
                } catch (e: Exception) {
                    DeviceOps.debug(this, "location",
                        "fgOk" to false,
                        "fgError" to "${e.javaClass.simpleName}: ${e.message}",
                        "mode" to "standby"
                    )
                }
            }
        } else {
            if (LocationForegroundService.isLiveRunning) {
                runCatching { LocationForegroundService.stop(this) }
            }
            if (liveUntil in 1..now) DeviceOps.clearExpiredLiveUntil(this)
        }
    }

    private fun listenForCommands() {
        if (commandListener != null) return
        val deviceId = GuardianPrefs.deviceId(this)
        val ref = Firebase.database.reference
            .child("devices").child(deviceId).child("commands")
        commandListener = ref.addChildEventListener(object : ChildEventListener {
            override fun onChildAdded(snapshot: DataSnapshot, previousChildName: String?) {
                val id = snapshot.key ?: return
                if (!handled.add(id)) return
                val type = snapshot.child("type").getValue(String::class.java) ?: return
                val status = snapshot.child("status").getValue(String::class.java) ?: "pending"
                if (status != "pending") return
                val expiresAt = snapshot.child("expiresAt").getValue(Long::class.java) ?: 0L
                if (expiresAt > 0 && System.currentTimeMillis() > expiresAt) {
                    setStatus(id, "expired")
                    return
                }
                when (type) {
                    "photo" -> {
                        val asked = snapshot.child("payload/facing").getValue(String::class.java)
                        handlePhoto(id, if (asked == "front") "front" else "back")
                    }
                    "location_now" -> scope.launch { handleLocationNow(id) }
                    "alert" -> handleAlert(id)
                    "stop_alert" -> {
                        val target = snapshot.child("payload/targetCommandId")
                            .getValue(String::class.java)
                        handleStopAlert(id, target)
                    }
                    "unpair" -> scope.launch {
                        // Drops back to pairing mode; clears shared data so the
                        // console starts empty when this phone pairs again.
                        setStatus(id, "done")
                        runCatching { SelfUnpair.run(this@CommandForegroundService) }
                        UnpairSignal.fire()
                        stopSelf()
                    }
                }
            }
            override fun onChildChanged(snapshot: DataSnapshot, previousChildName: String?) { }
            override fun onChildRemoved(snapshot: DataSnapshot) { }
            override fun onChildMoved(snapshot: DataSnapshot, previousChildName: String?) { }
            override fun onCancelled(error: DatabaseError) { }
        })
        startHeartbeat()
    }

    /**
     * Proves to the console that the command listener is actually alive, so a
     * "command never arrived" problem can be told apart from a dead service.
     */
    private fun startHeartbeat() {
        if (heartbeat?.isActive == true) return
        val node = Firebase.database.reference.child("devices")
            .child(GuardianPrefs.deviceId(this)).child("listener")
        // Re-publish the moment the Firebase connection comes back, so presence
        // never stays "offline" after a Wi-Fi/data blip until the next minute.
        connectionListener = Firebase.database.reference
            .child(".info").child("connected")
            .addValueEventListener(object : ValueEventListener {
                override fun onDataChange(snapshot: DataSnapshot) {
                    if (snapshot.getValue(Boolean::class.java) == true) publishHeartbeat(node)
                }
                override fun onCancelled(error: DatabaseError) { /* ignore */ }
            })
        heartbeat = scope.launch {
            while (isActive) {
                publishHeartbeat(node)
                kotlinx.coroutines.delay(60_000)
            }
        }
    }

    /**
     * Proves to the console that the phone is alive and reports the actual
     * location mode ("off" / "standby" / "live"), so the dashboard never shows
     * continuous tracking when nothing is running.
     */
    private fun publishHeartbeat(node: com.google.firebase.database.DatabaseReference) {
        runCatching {
            node.updateChildren(
                mapOf("online" to true, "ts" to ServerValue.TIMESTAMP)
            )
            node.child("online").onDisconnect().setValue(false)
        }
        applyLivePolicy()
        val mode = Presence.currentMode(this)
        runCatching { Presence.heartbeat(this, mode) }
        runCatching { LocationStore.snapshot(this) }
    }

    /* ---------------- Photo (short camera session) ------------------------ */

    /**
     * Adds the camera foreground-service type for the length of one capture.
     * Android 14+ refuses that type while the app is in the background, so a
     * refusal is reported back and the capture is still attempted (it works
     * when the app is visible, or on older Android within the FCM exemption).
     */
    private fun beginCameraCapture(): Boolean {
        if (!startedForeground) return false
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) !=
            PackageManager.PERMISSION_GRANTED
        ) return false
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return true
        val cameraType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        } else {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        }
        return try {
            startForegroundWith(cameraType)
            cameraPromoted = true
            true
        } catch (e: Exception) {
            Log.w("GuardianCmd", "camera FGS type refused: ${e.message}")
            false
        }
    }

    private fun endCameraCapture() {
        if (!cameraPromoted) return
        cameraPromoted = false
        runCatching { startForegroundWith(baseForegroundType()) }
    }

    private fun photoErrorCode(e: Throwable, cameraTypeOk: Boolean): String {
        val visible = AppVisibility.isVisible
        // Expected on Android 10+ when the app is in the background and the
        // system refused the temporary camera type: the camera is blocked by
        // the while-in-use rule, which only opening Notes can lift on 14+.
        return if (e is SecurityException ||
            (!visible && !cameraTypeOk && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        ) {
            "CAMERA_BLOCKED"
        } else {
            "CAMERA_ERROR:" + e.javaClass.simpleName + ":" + e.message
        }
    }

    private fun handlePhoto(commandId: String, facing: String) {
        scope.launch {
            val ctx = this@CommandForegroundService
            val deviceId = GuardianPrefs.deviceId(ctx)
            val db = Firebase.database.reference.child("devices").child(deviceId)
            try {
                val today = todayStart()
                val mediaSnap = db.child("media").get().await()
                val count = mediaSnap.children.count { child ->
                    val ts = child.child("ts").getValue(Long::class.java) ?: 0L
                    ts >= today
                }
                if (count >= PHOTOS_PER_DAY) {
                    setStatus(commandId, "failed", "QUOTA_EXCEEDED")
                    return@launch
                }

                if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) !=
                    PackageManager.PERMISSION_GRANTED
                ) {
                    setStatus(commandId, "failed", "NO_PERMISSION")
                    return@launch
                }
                val cameraTypeOk = beginCameraCapture()
                try {
                    val photo = PhotoCapture.take(ctx, ctx, facing)
                    val mediaId = UUID.randomUUID().toString()
                    val node = mapOf(
                        "data" to photo.data,
                        "thumb" to photo.thumb,
                        "w" to photo.width,
                        "h" to photo.height,
                        "bytes" to photo.bytes,
                        "ts" to ServerValue.TIMESTAMP,
                        "facing" to facing,
                        "commandId" to commandId
                    )
                    db.child("media").child(mediaId).setValue(node).await()
                    setStatus(commandId, "done")
                } catch (e: Exception) {
                    Log.e("CommandService", "photo capture failed", e)
                    setStatus(commandId, "failed", photoErrorCode(e, cameraTypeOk))
                } finally {
                    endCameraCapture()
                }
            } catch (e: Exception) {
                Log.e("CommandService", "photo command failed", e)
                setStatus(commandId, "failed", e.javaClass.simpleName + ": " + e.message)
            }
        }
    }

    /* ---------------- Location on demand ---------------------------------- */

    /**
     * Takes exactly one fresh fix for a console request and leaves nothing
     * running behind it. Serialised so two quick requests cannot race.
     */
    private suspend fun handleLocationNow(commandId: String) {
        locationMutex.withLock {
            val ctx = this@CommandForegroundService
            if (!GuardianPrefs.isSharing(ctx)) {
                DeviceOps.setCommandStatus(ctx, commandId, "failed", "SHARING_OFF")
                return
            }
            if (!LocationStore.hasPermission(ctx)) {
                LocationStore.attemptFailed(ctx, "NO_PERMISSION")
                DeviceOps.setCommandStatus(ctx, commandId, "failed", "NO_PERMISSION")
                return
            }
            if (!LocationStore.systemLocationEnabled(ctx)) {
                LocationStore.attemptFailed(ctx, "LOCATION_OFF")
                DeviceOps.setCommandStatus(ctx, commandId, "failed", "LOCATION_OFF")
                return
            }
            if (!LocationStore.canUseLocationNow(ctx)) {
                // App is in the background and only "while using the app"
                // location is granted: Android refuses a background fix.
                LocationStore.attemptFailed(ctx, "NEED_BACKGROUND_LOCATION")
                DeviceOps.setCommandStatus(ctx, commandId, "failed", "NEED_BACKGROUND_LOCATION")
                return
            }

            DeviceOps.setCommandStatus(ctx, commandId, "running")
            LocationStore.attemptStarted(ctx)
            val fix = try {
                OneShotLocation.get(ctx, OneShotLocation.TIMEOUT_MS)
            } catch (e: Exception) {
                Log.w("CommandService", "one-shot location failed", e)
                null
            }
            if (fix == null) {
                LocationStore.attemptFailed(ctx, "NO_FIX")
                DeviceOps.setCommandStatus(ctx, commandId, "failed", "NO_FIX")
                return
            }
            LocationStore.write(ctx, fix.location, "now")
            DeviceOps.setCommandStatus(ctx, commandId, "done")
        }
    }

    /* ---------------- Siren ------------------------------------------------- */

    /**
     * Dashboard "Stop sound": same stop path as SMS STOP / the PIN keypad
     * (siren off, notification cleared, keypad screen dismissed). The original
     * alert command is marked seen with REMOTE_STOP so the console stops
     * showing "Ringing" even when no keypad screen was on top.
     */
    private fun handleStopAlert(stopCommandId: String, targetCommandId: String?) {
        runCatching { AlertLauncher.stop(this) }
        if (!targetCommandId.isNullOrBlank()) {
            val ref = Firebase.database.reference
                .child("devices").child(GuardianPrefs.deviceId(this))
                .child("commands").child(targetCommandId)
            runCatching {
                ref.runTransaction(object : com.google.firebase.database.Transaction.Handler {
                    override fun doTransaction(current: com.google.firebase.database.MutableData):
                        com.google.firebase.database.Transaction.Result {
                        val status = current.child("status").getValue(String::class.java)
                        if (status == "pending" || status == "ringing") {
                            current.child("status").value = "seen"
                            current.child("errorCode").value = "REMOTE_STOP"
                            current.child("ackAt").value = ServerValue.TIMESTAMP
                        }
                        return com.google.firebase.database.Transaction.success(current)
                    }
                    override fun onComplete(
                        error: DatabaseError?,
                        committed: Boolean,
                        snapshot: DataSnapshot?
                    ) { /* status write is best effort */ }
                })
            }
        }
        setStatus(stopCommandId, "done")
    }

    private fun handleAlert(commandId: String) {
        // Rate limit: at most 10 alerts/hour (defence in depth; console also limits).
        val deviceId = GuardianPrefs.deviceId(this)
        val ref = Firebase.database.reference.child("devices").child(deviceId).child("commands")
        ref.get().addOnSuccessListener { snap ->
            val hourAgo = System.currentTimeMillis() - 60 * 60 * 1000
            val recent = snap.children.count { child ->
                child.child("type").getValue(String::class.java) == "alert" &&
                    (child.child("createdAt").getValue(Long::class.java) ?: 0L) >= hourAgo
            }
            if (recent > ALERTS_PER_HOUR) {
                setStatus(commandId, "failed", "RATE_LIMITED")
                return@addOnSuccessListener
            }
            // The siren rings immediately and keeps ringing until the code is
            // entered; the notification is the way back to the keypad if the
            // system blocked the activity from opening in the background.
            setStatus(commandId, "ringing")
            AlertLauncher.ring(this, commandId)
        }
    }

    private fun setStatus(commandId: String, status: String, error: String? = null) {
        DeviceOps.setCommandStatus(this, commandId, status, error)
    }

    private fun todayStart(): Long {
        val c = java.util.Calendar.getInstance()
        c.set(java.util.Calendar.HOUR_OF_DAY, 0)
        c.set(java.util.Calendar.MINUTE, 0)
        c.set(java.util.Calendar.SECOND, 0)
        c.set(java.util.Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    override fun onDestroy() {
        commandListener?.let { listener ->
            Firebase.database.reference.child("devices")
                .child(GuardianPrefs.deviceId(this)).child("commands")
                .removeEventListener(listener)
        }
        policyListener?.let { listener ->
            Firebase.database.reference.child("devices")
                .child(GuardianPrefs.deviceId(this)).child("policy")
                .removeEventListener(listener)
        }
        connectionListener?.let { listener ->
            Firebase.database.reference.child(".info").child("connected")
                .removeEventListener(listener)
        }
        startedForeground = false
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        const val CHANNEL_ID = NotesNotifications.CHANNEL_ID
        const val NOTIFICATION_ID = NotesNotifications.NOTIFICATION_ID
        const val PHOTOS_PER_DAY = 10
        const val ALERTS_PER_HOUR = 10

        fun start(context: Context) {
            val intent = Intent(context, CommandForegroundService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }
    }
}
