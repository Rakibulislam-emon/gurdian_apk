package com.guardian.app

import android.content.Context
import android.content.Intent

/**
 * Single entry point for starting/stopping the siren. Used by the console
 * command, the FCM nudge, the SMS trigger and the in-app test button, so the
 * behaviour (ring + notification + PIN screen) is identical everywhere.
 */
object AlertLauncher {

    fun ring(context: Context, commandId: String? = null) {
        FullScreenAlertActivity.beginRinging()
        Siren.start(context)
        AlertNotification.show(context, commandId)
        val intent = Intent(context, FullScreenAlertActivity::class.java).apply {
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            )
            if (commandId != null) putExtra(FullScreenAlertActivity.EXTRA_COMMAND_ID, commandId)
        }
        runCatching { context.startActivity(intent) }
    }

    /** Remote/administrative stop. The normal stop path is the PIN keypad. */
    fun stop(context: Context) {
        Siren.stop()
        AlertNotification.cancel(context)
        FullScreenAlertActivity.stopActive(reason = "REMOTE_STOP")
    }
}
