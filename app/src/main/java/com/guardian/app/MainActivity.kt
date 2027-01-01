package com.guardian.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.KeyEvent
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import androidx.core.view.WindowCompat
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val Bg = Color(0xFF0B1220)
private val CardBg = Color(0xFF141C2B)
private val Green = Color(0xFF4ADE80)
private val Amber = Color(0xFFFBBF24)
private val Red = Color(0xFFF87171)
private val Muted = Color(0xFF8B98AB)

class MainActivity : ComponentActivity() {
    // Bumped when the alarm screen sends the user back to the ordinary Notes
    // view after a correct PIN, even if the owner panel was left open.
    private val showNotesRequest = mutableStateOf(0)

    // Triple-click Volume Up on the plain Notes screen sounds the PC dashboard
    // alarm (the same reverse alarm as holding + for 2.5 s). Volume Up is
    // consumed while Notes is visible, so the gesture leaves no volume HUD.
    private var notesVisible = false
    private var tripleVolumeUpHandler: (() -> Unit)? = null
    private var volumeUpTaps = 0
    private var volumeUpWindowStart = 0L

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP && notesVisible) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                val now = android.os.SystemClock.uptimeMillis()
                if (now - volumeUpWindowStart > VOLUME_TRIPLE_WINDOW_MS) {
                    volumeUpWindowStart = now
                    volumeUpTaps = 0
                }
                volumeUpTaps += 1
                if (volumeUpTaps >= 3) {
                    volumeUpTaps = 0
                    volumeUpWindowStart = 0L
                    tripleVolumeUpHandler?.invoke()
                }
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = Green)) {
                val resetRequest by showNotesRequest
                GuardianRoot(
                    resetPanelRequest = resetRequest,
                    onNotesVisibleChange = { notesVisible = it },
                    registerTripleVolumeUp = { handler -> tripleVolumeUpHandler = handler }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(EXTRA_SHOW_NOTES, false)) {
            intent.removeExtra(EXTRA_SHOW_NOTES)
            showNotesRequest.value += 1
        }
    }

    companion object {
        const val EXTRA_SHOW_NOTES = "showNotesHome"
        private const val VOLUME_TRIPLE_WINDOW_MS = 1_500L
    }
}

/**
 * Two faces of the same app:
 *  - NotesApp: the ordinary notes cover anyone sees when opening the app.
 *  - OwnerPanel: the real controls, reachable only by tapping the "Notes"
 *    title four times.
 *
 * All background work (pairing, service restore, presence, SMS reporting)
 * runs regardless of which face is visible, so pairing/hidden state does not
 * depend on leaving the owner panel open.
 */
@Composable
private fun GuardianRoot(
    resetPanelRequest: Int = 0,
    onNotesVisibleChange: (Boolean) -> Unit = {},
    registerTripleVolumeUp: (((() -> Unit)?) -> Unit) = {}
) {
    val context = LocalContext.current
    val repo = remember { DeviceRepository(context) }
    val view = LocalView.current

    var showPanel by remember { mutableStateOf(false) }

    // The alarm keypad always hands the phone back to the plain Notes home,
    // never to the owner panel that may have been open before the alarm rang.
    LaunchedEffect(resetPanelRequest) {
        if (resetPanelRequest > 0) showPanel = false
    }

    // Hardware Volume Up (3×) is only honoured on the plain Notes face.
    DisposableEffect(showPanel) {
        onNotesVisibleChange(!showPanel)
        onDispose { onNotesVisibleChange(false) }
    }
    var code by remember { mutableStateOf<String?>(null) }
    var paired by remember { mutableStateOf(GuardianPrefs.isPaired(context)) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(true) }
    val deviceId = remember { repo.deviceId }
    val scope = rememberCoroutineScope()

    // Report UI errors to Firebase so they can be read from the PC even when
    // the phone never manages to register a device node.
    fun fail(message: String) {
        error = message
        scope.launch { runCatching { repo.reportError(message) } }
    }

    var sharing by remember { mutableStateOf(GuardianPrefs.isSharing(context)) }
    var online by remember { mutableStateOf(false) }
    var mode by remember { mutableStateOf("—") }
    var retryKey by remember { mutableStateOf(0) }   // bump to re-run sign-in
    var showGuide by remember { mutableStateOf(false) }
    var lastSms by remember { mutableStateOf(GuardianPrefs.lastSmsSummary(context)) }
    var smsGranted by remember { mutableStateOf(context.isGranted(Manifest.permission.RECEIVE_SMS)) }
    var showSmsGuide by remember { mutableStateOf(false) }
    var refreshKey by remember { mutableStateOf(0) }
    var pcAlarmStatus by remember { mutableStateOf<String?>(null) }
    var pcAlarmOk by remember { mutableStateOf(false) }

    // The notes cover is light; the owner panel is dark. Edge-to-edge is on,
    // so flip the system bar icon colour with the visible face.
    DisposableEffect(showPanel, view) {
        val window = (view.context as? android.app.Activity)?.window
        if (window != null) {
            val controller = WindowCompat.getInsetsController(window, view)
            controller.isAppearanceLightStatusBars = !showPanel
            controller.isAppearanceLightNavigationBars = !showPanel
        }
        onDispose { }
    }

    // Refresh the SMS diagnostic line and permission state while the owner
    // panel is open (also picks up changes made in system Settings).
    LaunchedEffect(showPanel) {
        if (!showPanel) return@LaunchedEffect
        while (true) {
            lastSms = GuardianPrefs.lastSmsSummary(context)
            val sms = context.isGranted(Manifest.permission.RECEIVE_SMS)
            smsGranted = sms
            if (sms) showSmsGuide = false
            refreshKey++
            delay(2_000)
        }
    }

    // SMS is requested on its own, never inside the "Enable sharing" batch:
    // on Android 13+ a sideloaded app shows the "Restricted settings" wall for
    // SMS, which used to break the onboarding flow.
    val requestSmsPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        smsGranted = granted
        if (granted) {
            error = null
            showSmsGuide = false
        } else {
            showSmsGuide = true
        }
    }

    fun openAppInfo() {
        runCatching {
            context.startActivity(
                Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", context.packageName, null)
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        }
    }

    val requestPermissions = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val locationGranted = results[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            results[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        refreshKey++
        if (locationGranted) {
            error = null
            scope.launch {
                try {
                    repo.setSharing(true)
                    GuardianPrefs.setSharing(context, true)
                    sharing = true
                    // On-demand: no location service starts here. The command
                    // listener picks up live mode / one-shot requests later.
                    refreshKey++
                } catch (e: Exception) {
                    fail(e.message ?: "Could not start sharing")
                }
            }
        } else {
            fail("Location permission is required to share.")
        }
    }

    fun stopSharing() {
        scope.launch {
            try {
                repo.setSharing(false)
            } catch (e: Exception) {
                fail(e.message ?: "Could not update sharing state")
            }
            GuardianPrefs.setSharing(context, false)
            sharing = false
            LocationForegroundService.stop(context)
            DeviceOps.clearLiveUntil(context)
            // Tell the console right away that location sharing is disconnected
            // (the command listener stays online for alerts, mode "off").
            runCatching { Presence.heartbeat(context, "off") }
            refreshKey++
        }
    }

    fun startSharing() {
        // SMS is deliberately NOT requested here: it is a restricted permission
        // on Android 13+ for APK installs and is set up separately under
        // "Offline SMS trigger" with its own guided flow.
        val permissions = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.CAMERA
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            permissions.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        requestPermissions.launch(permissions.toTypedArray())
    }

    fun requestCamera() {
        requestPermissions.launch(arrayOf(Manifest.permission.CAMERA))
    }

    fun openLocationSettings() {
        runCatching {
            context.startActivity(
                Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        }
    }

    fun sendPcAlarm() {
        scope.launch {
            val ok = if (paired) repo.sendPhoneAlert() else false
            pcAlarmOk = ok
            pcAlarmStatus = if (ok) {
                "Sent — the PC alarm should be ringing."
            } else {
                "Not sent — the phone needs internet and a paired dashboard."
            }
            Toast.makeText(
                context,
                if (ok) "Alarm sent to PC" else "Alarm not sent",
                Toast.LENGTH_SHORT
            ).show()
        }
    }

    // Triple Volume Up on Notes invokes the latest sendPcAlarm closure, so it
    // always sees the current `paired` state.
    val latestSendPcAlarm by rememberUpdatedState { sendPcAlarm() }
    DisposableEffect(Unit) {
        registerTripleVolumeUp { latestSendPcAlarm() }
        onDispose { registerTripleVolumeUp(null) }
    }

    // Restore the command listener after a restart. It uses the specialUse
    // foreground type, so no camera/location access or privacy indicator while
    // idle; location is started only for Live mode or a one-shot request.
    LaunchedEffect(paired) {
        if (paired) {
            // Guard every start so a service failure never crashes the UI.
            try { CommandForegroundService.start(context) }
            catch (e: Exception) { fail("Command service: ${e.message}") }
        }
    }

    // Tell the console which offline triggers are usable on this phone.
    LaunchedEffect(paired, smsGranted) {
        if (paired) runCatching { repo.reportTriggers(smsGranted) }
    }

    DisposableEffect(Unit) {
        var handled = false
        fun leavePairing() {
            if (handled) return
            handled = true
            paired = false
            sharing = false
            code = null
            error = null
            retryKey++
        }
        // Path 1: the service already handled it and signalled the UI.
        val signal: () -> Unit = { scope.launch { leavePairing() } }
        UnpairSignal.register(signal)
        // Path 2: the app is open but the service was killed.
        val listener = repo.observeUnpairCommand { commandId ->
            if (!handled) scope.launch {
                repo.markCommandDone(commandId)
                runCatching { SelfUnpair.run(context) }
                leavePairing()
            }
        }
        onDispose {
            UnpairSignal.unregister(signal)
            repo.removeCommandListener(listener)
        }
    }

    DisposableEffect(Unit) {
        // "online" means this phone is connected right now — not that the
        // location service happens to have written presence recently.
        val connection = repo.observeConnection { connected -> online = connected }
        val listener = repo.observePresence { _, currentMode ->
            mode = currentMode ?: "—"
        }
        onDispose {
            repo.removeConnectionListener(connection)
            repo.removePresenceListener(listener)
        }
    }

    LaunchedEffect(retryKey) {
        busy = true
        try {
            val uid = repo.ensureSignedIn()
            repo.registerDevice(uid)
            // A cached "paired" flag is not proof: if the console never claimed
            // this device (or was reset), go back to pairing mode by ourselves.
            if (paired && !repo.isConsolePaired()) {
                runCatching { SelfUnpair.run(context) }
                paired = false
                sharing = false
            }
            CrashLog.uploadPending(context)
            if (!paired) code = repo.createPairingCode()
            error = null
        } catch (e: Exception) {
            fail(e.message ?: "Could not connect to Firebase")
        } finally {
            busy = false
        }
    }

    DisposableEffect(code) {
        val current = code
        if (current == null) return@DisposableEffect onDispose { }
        val listener = repo.observePairing(current) {
            paired = true
            GuardianPrefs.setPaired(context, true)
        }
        onDispose { repo.removePairingListener(current, listener) }
    }

    BackHandler(enabled = showPanel) { showPanel = false }

    if (showPanel) {
        OwnerPanel(
            paired = paired,
            busy = busy,
            code = code,
            error = error,
            sharing = sharing,
            online = online,
            mode = mode,
            deviceId = deviceId,
            lastSms = lastSms,
            pcAlarmStatus = pcAlarmStatus,
            pcAlarmOk = pcAlarmOk,
            refreshKey = refreshKey,
            onClose = { showPanel = false },
            onRetry = { retryKey++ },
            onToggleSharing = { if (sharing) stopSharing() else startSharing() },
            onTestSiren = { AlertLauncher.ring(context) },
            onSendPcAlarm = { sendPcAlarm() },
            onSmsSetup = { requestSmsPermission.launch(Manifest.permission.RECEIVE_SMS) },
            onRequestCamera = { requestCamera() },
            onOpenLocationSettings = { openLocationSettings() },
            onOpenAppSettings = { openAppInfo() },
            onShowGuide = { showGuide = true }
        )
    } else {
        NotesApp(
            onOpenPanel = { showPanel = true },
            onSendPcAlarm = { sendPcAlarm() }
        )
    }

    if (showGuide) {
        AlertDialog(
            onDismissRequest = { showGuide = false },
            confirmButton = { Button(onClick = { showGuide = false }) { Text("Close") } },
            title = { Text("Keep Notes running") },
            text = {
                Column {
                    OemGuideScreen(brand = Build.MANUFACTURER, onBack = { showGuide = false })
                }
            }
        )
    }

    if (showSmsGuide) {
        AlertDialog(
            onDismissRequest = { showSmsGuide = false },
            title = { Text("Turn on the SMS trigger") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        "Android blocks SMS for apps installed from an APK until you allow “Restricted settings” once (about 15 seconds):",
                        color = Color.White, style = MaterialTheme.typography.bodySmall
                    )
                    Text("1. Tap “Open App info” below.", color = Color.White, style = MaterialTheme.typography.bodySmall)
                    Text("2. Tap the ⋮ (three dots) at the top-right.", color = Color.White, style = MaterialTheme.typography.bodySmall)
                    Text("3. Tap “Allow restricted settings” → confirm.", color = Color.White, style = MaterialTheme.typography.bodySmall)
                    Text("4. Come back and tap “Grant SMS”.", color = Color.White, style = MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "বাংলা: Open App info → উপরে ডানে ⋮ → Allow restricted settings → ফিরে এসে Grant SMS চাপুন।",
                        color = Muted, style = MaterialTheme.typography.bodySmall
                    )
                }
            },
            confirmButton = {
                Button(onClick = { requestSmsPermission.launch(Manifest.permission.RECEIVE_SMS) }) {
                    Text("Grant SMS")
                }
            },
            dismissButton = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = { openAppInfo() }) { Text("Open App info") }
                    TextButton(onClick = { showSmsGuide = false }) { Text("Close") }
                }
            }
        )
    }
}

@Composable
private fun OwnerPanel(
    paired: Boolean,
    busy: Boolean,
    code: String?,
    error: String?,
    sharing: Boolean,
    online: Boolean,
    mode: String,
    deviceId: String,
    lastSms: String?,
    pcAlarmStatus: String?,
    pcAlarmOk: Boolean,
    refreshKey: Int,
    onClose: () -> Unit,
    onRetry: () -> Unit,
    onToggleSharing: () -> Unit,
    onTestSiren: () -> Unit,
    onSendPcAlarm: () -> Unit,
    onSmsSetup: () -> Unit,
    onRequestCamera: () -> Unit,
    onOpenLocationSettings: () -> Unit,
    onOpenAppSettings: () -> Unit,
    onShowGuide: () -> Unit
) {
    val context = LocalContext.current
    // refreshKey is read so permission rows update after returning from Settings.
    val locationGranted = refreshKey >= 0 && (
        context.isGranted(Manifest.permission.ACCESS_FINE_LOCATION) ||
            context.isGranted(Manifest.permission.ACCESS_COARSE_LOCATION)
        )
    val cameraGranted = context.isGranted(Manifest.permission.CAMERA)
    val notificationsGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        context.isGranted(Manifest.permission.POST_NOTIFICATIONS)
    // A row only counts as connected while paired AND sharing is switched on.
    // Stop sharing leaves the Android grant in place, so showing "granted"
    // there looked like sharing was still active.
    val permissionsActive = paired && sharing
    val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    val systemLocationOn = locationManager == null ||
        runCatching { LocationManagerCompat.isLocationEnabled(locationManager) }.getOrDefault(true)

    fun permStatus(granted: Boolean, okLabel: String): Pair<Boolean, String> = when {
        !permissionsActive -> false to "disconnected"
        granted -> true to okLabel
        else -> false to "not granted"
    }
    val (locationOk, locationStatus) = permStatus(locationGranted, "connected")
    val (cameraOk, cameraStatus) = permStatus(cameraGranted, "granted")
    val smsOn = smsGrantedState(context)
    val (smsOk, smsStatus) = when {
        !permissionsActive -> false to "disconnected"
        smsOn -> true to "granted"
        else -> false to "not set up"
    }
    val (notifOk, notifStatus) = permStatus(notificationsGranted, "granted")
    // "Allow all the time" location: lets an on-demand fix run while Notes is
    // in the background. While the app is open, normal location is enough.
    val bgLocationGranted = refreshKey >= 0 && LocationStore.hasBackgroundLocation(context)
    val bgLocationOk = permissionsActive && locationGranted && bgLocationGranted
    val liveNow = sharing && mode == "live"

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Bg)
            .systemBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onClose) {
                Icon(Icons.Filled.ArrowBack, contentDescription = "Back to Notes", tint = Color.White)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Guardian",
                    color = Color.White,
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )
                Text("Owner panel", color = Muted, style = MaterialTheme.typography.bodySmall)
            }
        }

        error?.let { message ->
            SectionCard(title = "Connection problem", tone = Red) {
                Text(message, color = Red, style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.height(8.dp))
                Button(onClick = onRetry) { Text("Retry") }
            }
        }

        when {
            paired -> {
                SectionCard(title = "Device status", tone = Green) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(9.dp).background(Green, CircleShape))
                        Spacer(Modifier.size(10.dp))
                        Text("Linked to console", color = Green, style = MaterialTheme.typography.bodyMedium)
                    }
                    InfoLine(
                        "Presence",
                        if (online) (if (!sharing) "online" else if (liveNow) "online · live" else "online · standby") else "offline"
                    )
                    InfoLine(
                        "Location",
                        when {
                            !sharing -> "disconnected"
                            liveNow -> "live (temporary)"
                            else -> "on demand · idle"
                        }
                    )
                    InfoLine("Last SMS", lastSms ?: "none yet")
                    if (lastSms == null) {
                        Text(
                            "If this stays \"none yet\", the SMS never reached the app — " +
                                "check the SMS permission and send a plain SMS (not RCS/chat).",
                            color = Muted, style = MaterialTheme.typography.bodySmall
                        )
                    }
                    InfoLine("Device ID", deviceId.take(12) + "…")
                }

                SectionCard(title = "Sharing & alarm", tone = if (sharing) Green else Amber) {
                    Text(
                        if (sharing) "Sharing is on. Location is collected only on demand — when the console taps “Get location now”, or while Live mode is on. Nothing tracks while idle."
                        else "Sharing is disconnected — location is off. One tap asks for Location, Camera and Notifications, then turns sharing back on.",
                        color = Color.White, style = MaterialTheme.typography.bodySmall
                    )
                    Button(
                        onClick = onToggleSharing,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (sharing) "Stop sharing" else "Enable sharing")
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        OutlinedButton(
                            onClick = onTestSiren,
                            modifier = Modifier.weight(1f)
                        ) { Text("Test siren") }
                        OutlinedButton(
                            onClick = onSendPcAlarm,
                            modifier = Modifier.weight(1f)
                        ) { Text("Sound PC alarm") }
                    }
                    pcAlarmStatus?.let { status ->
                        Text(
                            text = status,
                            color = if (pcAlarmOk) Green else Amber,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    Text(
                        "Tip: holding + on the Notes screen for 2.5 seconds, or pressing Volume Up 3 times quickly, also sounds the PC alarm.",
                        color = Muted, style = MaterialTheme.typography.bodySmall
                    )
                }
            }

            busy && code == null && error == null -> SectionCard(title = "Connecting") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.size(12.dp))
                    Text("Signing in and registering device…", color = Color.White)
                }
            }

            code != null -> SectionCard(title = "Pair with dashboard", tone = Amber) {
                Text("Open the dashboard on your PC and enter this code:", color = Color.White)
                Spacer(Modifier.height(10.dp))
                Text(
                    text = code.chunked(3).joinToString("  "),
                    color = Amber,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.displaySmall,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(10.dp))
                Text("Expires in 10 minutes · single use", color = Muted,
                    style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.size(8.dp))
                    Text("Waiting for the console…", color = Muted,
                        style = MaterialTheme.typography.bodySmall)
                }
            }
        }

        if (paired) {
            SectionCard(
                title = "Offline SMS trigger",
                tone = if (smsGrantedState(context)) Green else Amber
            ) {
                val smsOn = smsGrantedState(context)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(9.dp).background(if (smsOn) Green else Amber, CircleShape))
                    Spacer(Modifier.size(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            if (smsOn) "SMS trigger is ON" else "SMS trigger is not set up",
                            color = Color.White
                        )
                        Text(
                            if (smsOn) "Text RING to this phone — works with no internet. STOP <code> stops it."
                            else "Android blocks SMS for APK-installed apps until you allow “Restricted settings” once.",
                            color = Muted, style = MaterialTheme.typography.bodySmall
                        )
                    }
                    if (!smsOn) {
                        Spacer(Modifier.size(8.dp))
                        Button(onClick = onSmsSetup) { Text("Set up") }
                    }
                }
                if (!smsOn) {
                    Text(
                        "Tap Set up — we will show the 4 one-time steps if Android blocks it.",
                        color = Muted, style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }

        SectionCard(
            title = "Permissions",
            tone = if (permissionsActive) Green else Amber
        ) {
            Text(
                if (permissionsActive) "Sharing is on — these rows show what is connected right now."
                else "Sharing is off — permissions are disconnected. Turn sharing on to reconnect.",
                color = Muted, style = MaterialTheme.typography.bodySmall
            )
            PermissionLine("Location", locationOk, locationStatus)
            PermissionLine("Background location", bgLocationOk, when {
                !permissionsActive -> "disconnected"
                !locationGranted -> "not granted"
                bgLocationGranted -> "allow all the time"
                else -> "while app open only"
            })
            PermissionLine("Camera", cameraOk, cameraStatus)
            PermissionLine("SMS trigger", smsOk, smsStatus)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                PermissionLine("Notifications", notifOk, notifStatus)
            }
            if (permissionsActive && locationGranted && !bgLocationGranted) {
                Text(
                    "To answer “Get location now” while Notes is in the background, set Location to “Allow all the time” in app settings. While Notes is open, on-demand works without it.",
                    color = Amber, style = MaterialTheme.typography.bodySmall
                )
                OutlinedButton(onClick = onOpenAppSettings, modifier = Modifier.fillMaxWidth()) {
                    Text("Open app settings")
                }
            }
            if (!cameraGranted) {
                Text(
                    "Camera is needed for photos requested from the console.",
                    color = Muted, style = MaterialTheme.typography.bodySmall
                )
                OutlinedButton(onClick = onRequestCamera, modifier = Modifier.fillMaxWidth()) {
                    Text("Grant camera permission")
                }
            }
        }

        if (permissionsActive) {
            SectionCard(
                title = "Location check",
                tone = if (locationOk && systemLocationOn && bgLocationGranted) Green else Amber
            ) {
                val fix = latestFixState(context)
                PermissionLine(
                    "Phone location (GPS)",
                    systemLocationOn,
                    if (systemLocationOn) "on" else "off"
                )
                if (!systemLocationOn) {
                    Text(
                        "The phone's own Location switch is off, so no app can get a GPS fix. Turn it on to show the map.",
                        color = Amber, style = MaterialTheme.typography.bodySmall
                    )
                    OutlinedButton(onClick = onOpenLocationSettings, modifier = Modifier.fillMaxWidth()) {
                        Text("Open phone Location settings")
                    }
                }
                InfoLine(
                    "Location mode",
                    when {
                        liveNow -> "Live (temporary)"
                        else -> "On demand — idle"
                    }
                )
                InfoLine(
                    "Background location",
                    if (bgLocationGranted) "allowed all the time" else "only while app open"
                )
                if (!bgLocationGranted) {
                    Text(
                        "Without “Allow all the time”, the console's “Get location now” only works while Notes is open on this phone. Open app settings → Permissions → Location → Allow all the time.",
                        color = Amber, style = MaterialTheme.typography.bodySmall
                    )
                    OutlinedButton(onClick = onOpenAppSettings, modifier = Modifier.fillMaxWidth()) {
                        Text("Open app settings")
                    }
                }
                InfoLine("Last GPS fix", fix)
            }
        }

        SectionCard(title = "App") {
            InfoLine("Version", BuildConfig.VERSION_NAME)
            InfoLine("Package", context.packageName)
            Spacer(Modifier.height(4.dp))
            OutlinedButton(onClick = onShowGuide, modifier = Modifier.fillMaxWidth()) {
                Text("Battery & background guide")
            }
        }

        TextButton(
            onClick = onClose,
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Back to Notes", color = Muted)
        }
        Spacer(Modifier.size(8.dp))
    }
}

private fun smsGrantedState(context: Context): Boolean =
    context.isGranted(Manifest.permission.RECEIVE_SMS)

/** Newest point any installed app has for this phone (cheap, no GPS request). */
private fun latestFixState(context: Context): String {
    val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return "unknown"
    val newest = listOf(
        LocationManager.GPS_PROVIDER,
        LocationManager.NETWORK_PROVIDER,
        LocationManager.PASSIVE_PROVIDER
    ).mapNotNull { provider ->
        runCatching { if (lm.isProviderEnabled(provider)) lm.getLastKnownLocation(provider) else null }.getOrNull()
    }.maxByOrNull { it.time } ?: return "no fix yet"
    val ageMin = ((System.currentTimeMillis() - newest.time) / 60_000L).coerceAtLeast(0)
    return "${ageMin} min ago (±${newest.accuracy.toInt()} m)"
}

@Composable
private fun SectionCard(
    title: String,
    tone: Color = Muted,
    content: @Composable () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = CardBg),
        shape = MaterialTheme.shapes.large
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title.uppercase(), color = tone,
                style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold)
            content()
        }
    }
}

@Composable
private fun PermissionLine(
    label: String,
    granted: Boolean,
    status: String = if (granted) "granted" else "not granted"
) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(9.dp).background(if (granted) Green else Amber, CircleShape))
        Spacer(Modifier.size(10.dp))
        Text(label, color = Color.White, modifier = Modifier.weight(1f))
        Text(status, color = if (granted) Green else Amber,
            style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun InfoLine(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = Muted, modifier = Modifier.weight(1f))
        Text(value, color = Color.White, style = MaterialTheme.typography.bodyMedium)
    }
}

private fun Context.isGranted(permission: String): Boolean =
    ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
