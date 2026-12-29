package com.guardian.app

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import com.google.firebase.Firebase
import com.google.firebase.database.ServerValue
import com.google.firebase.database.database
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

private val LockPaper = Color(0xFFFBFAF7)
private val LockInk = Color(0xFF111827)
private val LockSecondary = Color(0xFF6B7280)
private val LockDivider = Color(0xFFECE7DD)
private val LockMutedDots = Color(0xFFD1D5DB)
private val LockError = Color(0xFFDC2626)

/**
 * Full-screen, impossible-to-miss alarm. It shows above the lock screen and
 * keeps ringing until the 4-digit code (set in the console) is entered.
 *
 * The screen is deliberately plain — it looks like the Notes app's own PIN
 * lock, with no alarm or Guardian branding. Back, Home and the volume keys do
 * not stop it: the siren lives in [Siren], not in this activity, so leaving
 * this screen does not silence the phone.
 */
class FullScreenAlertActivity : ComponentActivity() {

    private val scope: CoroutineScope = MainScope()
    private var commandId: String? = null
    private var deviceId: String? = null
    private var acknowledged = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        // A blocked background launch still leaves an ActivityRecord behind;
        // it is only instantiated when something else brings it to the front.
        // If the code was already entered in the meantime, this stale screen
        // must close itself instead of showing a keypad for a stopped siren.
        if (!isRinging) {
            finish()
            return
        }

        commandId = intent.getStringExtra(EXTRA_COMMAND_ID)
        deviceId = GuardianPrefs.deviceId(this)
        active = this
        instances.add(this)

        // Show over lock screen / keyguard.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = true
        controller.isAppearanceLightNavigationBars = true

        // Best-effort keyguard dismissal; SHOW_WHEN_LOCKED above is what makes
        // the alert visible on a locked device.
        @Suppress("UNUSED_VARIABLE")
        val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager

        // There is no way out except the code.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() { /* ignored on purpose */ }
        })

        // The siren is started by AlertLauncher.ring (the single entry point).
        // This screen only shows the keypad: opening it must never restart a
        // siren that was already stopped by the code.
        markRinging()
        refreshPinFromServer()

        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = LockInk,
                    onPrimary = Color.White,
                    background = LockPaper,
                    onBackground = LockInk,
                    surface = Color.White,
                    onSurface = LockInk
                )
            ) {
                Surface(modifier = Modifier.fillMaxSize(), color = LockPaper) {
                    NotesLockScreen(onSubmit = { code -> submitCode(code) })
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (!isRinging) {
            finish()
            return
        }
        intent.getStringExtra(EXTRA_COMMAND_ID)?.let {
            commandId = it
            markRinging()
        }
    }

    private fun submitCode(code: String): Boolean {
        val expected = GuardianPrefs.sirenPin(this)
        if (code != expected) return false
        acknowledge("PIN_OK")
        return true
    }

    /** Keeps the cached code fresh while the phone still has a connection. */
    private fun refreshPinFromServer() {
        val dev = deviceId ?: return
        scope.launch {
            runCatching {
                val snap = Firebase.database.reference
                    .child("devices").child(dev).child("policy").child("sirenPin")
                    .get().await()
                snap.getValue(String::class.java)?.let { GuardianPrefs.setSirenPin(this@FullScreenAlertActivity, it) }
            }
        }
    }

    private fun markRinging() {
        val id = commandId ?: return
        val dev = deviceId ?: return
        scope.launch {
            runCatching {
                Firebase.database.reference
                    .child("devices").child(dev).child("commands").child(id)
                    .child("status").setValue("ringing").await()
            }
        }
    }

    private fun acknowledge(reason: String) {
        if (acknowledged) return
        acknowledged = true
        isRinging = false
        Siren.stop()
        AlertNotification.cancel(this)
        val id = commandId
        val dev = deviceId
        if (id != null && dev != null) {
            // Fire-and-forget: the write is queued immediately and survives
            // finish()/onDestroy(), which cancels `scope` for the UI only.
            Firebase.database.reference
                .child("devices").child(dev).child("commands").child(id)
                .updateChildren(
                    mapOf(
                        "status" to "seen",
                        "ackAt" to ServerValue.TIMESTAMP,
                        "errorCode" to reason
                    )
                )
        }
        // Close any other keypad screen that was queued behind this one, so
        // the code ends the alert everywhere instead of revealing a stale screen.
        instances.toList().forEach { other ->
            if (other !== this) {
                other.acknowledged = true
                other.finish()
            }
        }
        active = null
        // Unlocked phone: land back on the ordinary Notes home screen after
        // stopping the alarm. Locked phone: just dismiss to the lock screen.
        val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        if (keyguard?.isKeyguardLocked != true) {
            runCatching {
                startActivity(
                    Intent(this, MainActivity::class.java).apply {
                        addFlags(
                            Intent.FLAG_ACTIVITY_NEW_TASK or
                                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                                Intent.FLAG_ACTIVITY_CLEAR_TOP
                        )
                        putExtra(MainActivity.EXTRA_SHOW_NOTES, true)
                    }
                )
            }
        }
        finish()
    }

    private fun dismissSilently() {
        acknowledged = true
        if (active === this) active = null
        finish()
    }

    /** Volume keys must not silence the siren. */
    override fun onKeyDown(keyCode: Int, event: android.view.KeyEvent?): Boolean {
        if (keyCode == android.view.KeyEvent.KEYCODE_VOLUME_UP ||
            keyCode == android.view.KeyEvent.KEYCODE_VOLUME_DOWN ||
            keyCode == android.view.KeyEvent.KEYCODE_BACK
        ) {
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onDestroy() {
        // Deliberately no Siren.stop(): leaving this screen is not an escape.
        instances.remove(this)
        if (active === this) active = null
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_COMMAND_ID = "commandId"
        private val instances = mutableSetOf<FullScreenAlertActivity>()
        private var active: FullScreenAlertActivity? = null

        /** True from AlertLauncher.ring until the right code / remote stop. */
        @Volatile
        private var isRinging = false

        fun beginRinging() {
            isRinging = true
        }

        /** Called by the ADB kill-switch broadcast / SMS STOP. */
        fun stopActive(reason: String) {
            android.util.Log.w("FullScreenAlert", "stopActive called, active=$active")
            isRinging = false
            Siren.stop()
            val current = active
            if (current != null) {
                current.acknowledge(reason)
            } else {
                instances.toList().forEach { it.dismissSilently() }
            }
        }
    }
}

@Composable
private fun NotesLockScreen(onSubmit: (String) -> Boolean) {
    var entered by remember { mutableStateOf("") }
    var error by remember { mutableStateOf(false) }
    val shake = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()

    fun press(digit: Char) {
        if (entered.length >= 4) return
        error = false
        val next = entered + digit
        entered = next
        if (next.length == 4) {
            if (!onSubmit(next)) {
                error = true
                entered = ""
                scope.launch {
                    val steps = listOf(-14f, 12f, -9f, 7f, -4f, 0f)
                    steps.forEach { target ->
                        shake.animateTo(target, tween(durationMillis = 45))
                    }
                }
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(LockPaper)
            .systemBarsPadding()
            .padding(horizontal = 28.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(
            Icons.Filled.Lock,
            contentDescription = null,
            tint = LockInk,
            modifier = Modifier.size(28.dp)
        )
        Spacer(Modifier.height(12.dp))
        Text(
            text = "Notes is locked",
            color = LockInk,
            fontSize = 24.sp,
            fontWeight = FontWeight.SemiBold
        )
        Spacer(Modifier.height(6.dp))
        Text(
            text = "Enter your 4-digit PIN",
            color = LockSecondary,
            fontSize = 14.sp
        )
        Spacer(Modifier.height(26.dp))

        Row(
            horizontalArrangement = Arrangement.spacedBy(18.dp),
            modifier = Modifier.graphicsLayer { translationX = shake.value }
        ) {
            repeat(4) { index ->
                val filled = index < entered.length
                Box(
                    modifier = Modifier
                        .size(14.dp)
                        .background(
                            when {
                                error -> LockError
                                filled -> LockInk
                                else -> LockMutedDots
                            },
                            CircleShape
                        )
                )
            }
        }
        Spacer(Modifier.height(14.dp))
        Text(
            text = if (error) "Wrong PIN — try again" else " ",
            color = LockError,
            fontSize = 14.sp,
            modifier = Modifier.height(20.dp)
        )
        Spacer(Modifier.height(14.dp))

        val rows = listOf("123", "456", "789", " 0⌫")
        rows.forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(22.dp)) {
                row.forEach { ch ->
                    when (ch) {
                        ' ' -> Spacer(Modifier.size(68.dp))
                        '⌫' -> KeypadKey("⌫") {
                            if (entered.isNotEmpty()) {
                                entered = entered.dropLast(1)
                                error = false
                            }
                        }
                        else -> KeypadKey(ch.toString()) { press(ch) }
                    }
                }
            }
            Spacer(Modifier.height(14.dp))
        }
    }
}

@Composable
private fun KeypadKey(label: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(68.dp)
            .clip(CircleShape)
            .background(Color.White)
            .border(1.dp, LockDivider, CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = label,
            color = LockInk,
            fontSize = 24.sp,
            fontWeight = FontWeight.Medium
        )
    }
}
