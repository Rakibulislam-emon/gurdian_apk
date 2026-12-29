package com.guardian.app

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * The loud siren. Kept outside the activity so the alarm really keeps ringing:
 * leaving the PIN screen (Home, recents swipe) must not silence it. Only the
 * correct code on the keypad — or an explicit STOP — calls [stop].
 */
object Siren {
    private val handler = Handler(Looper.getMainLooper())
    private var tone: ToneGenerator? = null
    private var vibrator: Vibrator? = null
    private var running = false

    private val beep = object : Runnable {
        override fun run() {
            if (!running) return
            runCatching { tone?.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 800) }
            handler.postDelayed(this, 1400L)
        }
    }

    val isRunning: Boolean get() = running

    fun start(context: Context) {
        if (running) return
        running = true
        // Make the alarm audible even if the phone was left on low volume.
        runCatching {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.setStreamVolume(
                AudioManager.STREAM_ALARM,
                am.getStreamMaxVolume(AudioManager.STREAM_ALARM),
                0
            )
        }
        runCatching { tone = ToneGenerator(AudioManager.STREAM_ALARM, 100) }
        vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        val pattern = longArrayOf(0, 800, 400, 800, 400, 800, 1200)
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
            } else {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(pattern, 0)
            }
        }
        handler.removeCallbacks(beep)
        handler.post(beep)
    }

    fun stop() {
        if (!running && tone == null) return
        running = false
        handler.removeCallbacks(beep)
        runCatching { tone?.release() }
        tone = null
        runCatching { vibrator?.cancel() }
        vibrator = null
    }
}
