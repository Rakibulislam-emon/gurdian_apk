package com.guardian.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Restores Guardian after a device reboot. Only starts what the user had
 * already switched on — no silent activation of anything.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != "android.intent.action.LOCKED_BOOT_COMPLETED"
        ) return
        if (!GuardianPrefs.isPaired(context)) return

        try { CommandForegroundService.start(context) } catch (_: Exception) { }
        if (GuardianPrefs.isSharing(context) &&
            context.isGranted(android.Manifest.permission.ACCESS_FINE_LOCATION)
        ) {
            // On Android 12+ background FGS start from BOOT_COMPLETED is allowed
            // for apps with a valid reason; if it is blocked, MainActivity will
            // restart the service the next time the user opens the app.
            try {
                LocationForegroundService.start(context)
            } catch (_: Exception) { }
        }
    }
}

private fun Context.isGranted(permission: String): Boolean =
    androidx.core.content.ContextCompat.checkSelfPermission(this, permission) ==
        android.content.pm.PackageManager.PERMISSION_GRANTED
