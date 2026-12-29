package com.guardian.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

/**
 * Every notification the app shows while working in the background lives here,
 * on one low-importance channel with deliberately plain copy — the cover app is
 * Notes, so nothing mentions tracking, pairing, cameras or permissions.
 */
object NotesNotifications {
    const val CHANNEL_ID = "guardian_commands"
    const val NOTIFICATION_ID = 1002
    const val LOCATION_NOTIFICATION_ID = 1001

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID, "Background sync", NotificationManager.IMPORTANCE_LOW
        ).apply { description = "Shown while Notes sync is active" }
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        AlertNotification.ensureChannel(context)
    }

    fun build(context: Context, text: String = "Reminders and sync are running"): Notification {
        val pending = PendingIntent.getActivity(
            context, 0,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_edit)
            .setContentTitle("Notes sync active")
            .setContentText(text)
            .setContentIntent(pending)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }
}
