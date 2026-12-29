package com.guardian.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Safety kill switch. Stops the siren even if the PIN screen is unreachable.
 *
 *   adb shell am broadcast -a com.guardian.STOP_ALERT \
 *        -n com.guardian.app/.AlertStopReceiver
 */
class AlertStopReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION) return
        android.util.Log.w("AlertStopReceiver", "STOP_ALERT received")
        AlertLauncher.stop(context)
    }

    companion object {
        const val ACTION = "com.guardian.STOP_ALERT"
    }
}
