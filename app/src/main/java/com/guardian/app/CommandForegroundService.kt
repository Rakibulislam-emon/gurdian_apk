package com.guardian.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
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
import kotlinx.coroutines.tasks.await
import java.util.UUID

/**
 * Listens for commands from the console. Runs as a camera-type foreground
 * service so on-demand photos also work while the screen is off.
 */
class CommandForegroundService : LifecycleService() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var commandListener: ChildEventListener? = null
    private var pinListener: ValueEventListener? = null
    private var connectionListener: ValueEventListener? = null
    private var heartbeat: kotlinx.coroutines.Job? = null
    private val handled = mutableSetOf<String>()
    private var foregroundType = 0

    override fun onCreate() {
        super.onCreate()
        createChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        // Android 15+ forbids starting a dataSync FGS from BOOT_COMPLETED.
        // If the system refuses, stop quietly instead of taking the process down.
        // Already foreground: re-declaring a type while the app is in the
        // background can be refused and would downgrade a live camera-type
        // service to dataSync. Keep the type we were started with.
        if (foregroundType != 0) {
            ensureSignedInAndListen()
            return START_STICKY
        }
        if (!startAsForeground()) {
            stopSelf()
            return START_NOT_STICKY
        }
        ensureSignedInAndListen()
        return START_STICKY
    }

    private fun startAsForeground(): Boolean {
        val pending = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_edit)
            .setContentTitle("Notes sync active")
            .setContentText("Reminders and sync are running")
            .setContentIntent(pending)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
        // Camera type keeps camera access alive while the app is in the background
        // (dataSync alone is not enough, and Android 15 caps dataSync at 6 h/day).
        // Started from the app's UI it is allowed to continue in the background.
        val cameraGranted = androidx.core.content.ContextCompat.checkSelfPermission(
            this, android.Manifest.permission.CAMERA
        ) == android.content.pm.PackageManager.PERMISSION_GRANTED
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val wanted = if (cameraGranted) ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
                else ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                foregroundType = wanted
                try {
                    startForeground(NOTIFICATION_ID, notification, wanted)
                } catch (first: Exception) {
                    // Background starts (e.g. from an FCM nudge) cannot use the
                    // camera type; dataSync is allowed in that case.
                    if (wanted != ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) {
                        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
                        foregroundType = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                    } else {
                        throw first
                    }
                }
            } else {
                startForeground(NOTIFICATION_ID, notification)
                foregroundType = 1
            }
            true
        } catch (e: Exception) {
            foregroundType = 0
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
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_edit)
            .setContentTitle("Open Notes to resume sync")
            .setContentText("Tap to restore background sync after the restart")
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        runCatching {
            getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID + 5, notification)
        }
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID, "Background sync", NotificationManager.IMPORTANCE_LOW
        ).apply { description = "Shown while Notes sync is active" }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        AlertNotification.ensureChannel(this)
    }

    private fun ensureSignedInAndListen() {
        scope.launch {
            try {
                if (Firebase.auth.currentUser == null) Firebase.auth.signInAnonymously().await()
                watchSirenPin()
                listenForCommands()
            } catch (e: Exception) {
                stopSelf()
            }
        }
    }

    /**
     * Caches the siren code locally. The keypad must work with no internet, so
     * the last value the console wrote is what the phone compares against.
     */
    private fun watchSirenPin() {
        if (pinListener != null) return
        val ref = Firebase.database.reference
            .child("devices").child(GuardianPrefs.deviceId(this)).child("policy").child("sirenPin")
        runCatching { ref.keepSynced(true) }
        pinListener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                snapshot.getValue(String::class.java)?.let { GuardianPrefs.setSirenPin(this@CommandForegroundService, it) }
            }
            override fun onCancelled(error: DatabaseError) { /* keep the cached code */ }
        }
        ref.addValueEventListener(pinListener!!)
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
                    "location_now" -> handleLocationNow(id)
                    "alert" -> handleAlert(id)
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
     * Proves to the console that the phone is alive. Presence is written by
     * the command listener too (not only by the location service), so the
     * phone shows online even when location sharing is off.
     */
    private fun publishHeartbeat(node: com.google.firebase.database.DatabaseReference) {
        runCatching {
            node.updateChildren(
                mapOf("online" to true, "ts" to ServerValue.TIMESTAMP)
            )
            node.child("online").onDisconnect().setValue(false)
        }
        val mode = if (GuardianPrefs.isSharing(this)) null else "off"
        runCatching { Presence.heartbeat(this, mode) }
    }

    private fun handlePhoto(commandId: String, facing: String) {
        scope.launch {
            val deviceId = GuardianPrefs.deviceId(this@CommandForegroundService)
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

                if (androidx.core.content.ContextCompat.checkSelfPermission(
                        this@CommandForegroundService, android.Manifest.permission.CAMERA
                    ) != android.content.pm.PackageManager.PERMISSION_GRANTED
                ) {
                    setStatus(commandId, "failed", "NO_PERMISSION")
                    return@launch
                }
                val photo = PhotoCapture.take(this@CommandForegroundService, this@CommandForegroundService, facing)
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
                android.util.Log.e("CommandService", "photo capture failed", e)
                setStatus(commandId, "failed", e.javaClass.simpleName + ": " + e.message)
            }
        }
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

    private fun handleLocationNow(commandId: String) {
        LocationForegroundService.start(this)
        setStatus(commandId, "done")
    }

    private fun setStatus(commandId: String, status: String, error: String? = null) {
        val deviceId = GuardianPrefs.deviceId(this)
        val ref = Firebase.database.reference
            .child("devices").child(deviceId).child("commands").child(commandId)
        val updates = mutableMapOf<String, Any>("status" to status, "doneAt" to ServerValue.TIMESTAMP)
        if (error != null) updates["errorCode"] = error
        ref.updateChildren(updates)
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
        pinListener?.let { listener ->
            Firebase.database.reference.child("devices")
                .child(GuardianPrefs.deviceId(this)).child("policy").child("sirenPin")
                .removeEventListener(listener)
        }
        connectionListener?.let { listener ->
            Firebase.database.reference.child(".info").child("connected")
                .removeEventListener(listener)
        }
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        const val CHANNEL_ID = "guardian_commands"
        const val NOTIFICATION_ID = 1002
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
