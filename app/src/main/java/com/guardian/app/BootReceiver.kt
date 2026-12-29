package com.guardian.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Restores Guardian after a device reboot. Only starts the command listener
 * that the user already had switched on — no silent activation of anything.
 *
 * Location is on demand now, so nothing location-related starts at boot. The
 * listener uses the specialUse foreground type, which Android 15 also allows
 * from BOOT_COMPLETED (dataSync / camera / location types do not).
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != "android.intent.action.LOCKED_BOOT_COMPLETED"
        ) return
        if (!GuardianPrefs.isPaired(context)) return

        try { CommandForegroundService.start(context) } catch (_: Exception) { }
    }
}
