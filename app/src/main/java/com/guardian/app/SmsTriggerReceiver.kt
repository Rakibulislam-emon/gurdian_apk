package com.guardian.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/**
 * Offline siren trigger. Works with no internet at all — only a cell signal:
 *
 *   RING          -> starts the siren (no code needed)
 *   RING 0069     -> same, with the code (both forms accepted)
 *   STOP 0069     -> stops the siren (code required)
 *
 * A wrong code never stops the siren, so the person holding the phone cannot
 * cancel it by texting. Every received SMS is recorded by [SmsLog] (body
 * redacted) so a missing trigger can be diagnosed from the phone or console.
 */
class SmsTriggerReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val messages = runCatching { Telephony.Sms.Intents.getMessagesFromIntent(intent) }
            .getOrNull()
            ?: run {
                SmsLog.record(context, null, "", "NO_MESSAGES")
                return
            }

        val sender = runCatching { messages.firstOrNull()?.originatingAddress }.getOrNull()
        val body = messages.joinToString("") { it.messageBody ?: "" }.trim()

        if (body.isEmpty()) {
            SmsLog.record(context, sender, "", "NO_BODY")
            return
        }

        if (!GuardianPrefs.isPaired(context)) {
            SmsLog.record(context, sender, body, "NOT_PAIRED")
            return
        }

        val pin = GuardianPrefs.sirenPin(context)
        val ringWithCode = RING_WITH_CODE.matchEntire(body)
        val ringPlain = RING_PLAIN.matchEntire(body)
        val stopWithCode = STOP_WITH_CODE.matchEntire(body)

        when {
            ringWithCode != null && ringWithCode.groupValues[1] == pin -> {
                AlertLauncher.ring(context)
                SmsLog.record(context, sender, body, "RING_OK")
            }

            ringPlain != null -> {
                AlertLauncher.ring(context)
                SmsLog.record(context, sender, body, "RING_OK")
            }

            ringWithCode != null ->
                SmsLog.record(context, sender, body, "RING_WRONG_CODE")

            stopWithCode != null && stopWithCode.groupValues[1] == pin -> {
                AlertLauncher.stop(context)
                SmsLog.record(context, sender, body, "STOP_OK")
            }

            stopWithCode != null ->
                SmsLog.record(context, sender, body, "STOP_WRONG_CODE")

            else ->
                SmsLog.record(context, sender, body, "NO_MATCH")
        }
    }

    private companion object {
        // RING 0069 / GUARDIAN RING 0069
        val RING_WITH_CODE = Regex("^(?:GUARDIAN\\s+)?RING\\s+(\\d{4})$", RegexOption.IGNORE_CASE)

        // RING / GUARDIAN RING — no code, one word from any phone
        val RING_PLAIN = Regex("^(?:GUARDIAN\\s+)?RING$", RegexOption.IGNORE_CASE)

        // STOP 0069 — the code is always required to stop
        val STOP_WITH_CODE = Regex("^(?:GUARDIAN\\s+)?STOP\\s+(\\d{4})$", RegexOption.IGNORE_CASE)
    }
}
