package com.guardian.app

import android.os.SystemClock
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.delay

private val Paper = Color(0xFFFBFAF7)
private val Ink = Color(0xFF111827)
private val InkSecondary = Color(0xFF374151)
private val Secondary = Color(0xFF6B7280)
private val Placeholder = Color(0xFF9CA3AF)
private val Divider = Color(0xFFECE7DD)
private val LightBg = Color(0xFFFFFFFF)

private fun relativeTime(ts: Long, now: Long): String {
    val diff = (now - ts).coerceAtLeast(0L)
    val secs = diff / 1000
    return when {
        secs < 60 -> "Just now"
        secs < 3600 -> "${secs / 60}m ago"
        secs < 86_400 -> "${secs / 3600}h ago"
        secs < 172_800 -> "Yesterday"
        else -> SimpleDateFormat("MMM d", Locale.getDefault()).format(Date(ts))
    }
}

private fun noteTitle(note: Note): String {
    val title = note.title.trim()
    if (title.isNotEmpty()) return title
    return note.body.lineSequence().map { it.trim() }.firstOrNull { it.isNotEmpty() } ?: "Untitled"
}

private fun notePreview(note: Note): String {
    val preview = note.body.replace('\n', ' ').replace(Regex("\\s+"), " ").trim()
    return if (preview.isEmpty()) "No additional text" else preview
}

/**
 * The visible app: a plain offline notes app. Nothing here mentions pairing,
 * permissions, location, SMS or alarms. The owner panel opens after four
 * quick taps on the "Notes" title; holding the + button for 2.5 s sends the
 * reverse alarm to the PC dashboard.
 */
@Composable
fun NotesApp(
    onOpenPanel: () -> Unit,
    onSendPcAlarm: () -> Unit
) {
    val context = LocalContext.current
    var notes by remember { mutableStateOf(NotesStore.load(context)) }
    var editorOpen by remember { mutableStateOf(false) }
    var editingNote by remember { mutableStateOf<Note?>(null) }
    var pendingDelete by remember { mutableStateOf<Note?>(null) }
    var confirmDeleteAll by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var showAbout by remember { mutableStateOf(false) }
    var now by remember { mutableStateOf(System.currentTimeMillis()) }

    var taps by remember { mutableStateOf(0) }
    var tapWindowStart by remember { mutableStateOf(0L) }

    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(30_000)
        }
    }

    fun persist(updated: List<Note>) {
        notes = updated
        NotesStore.saveAll(context, updated)
    }

    fun openNew() {
        editingNote = null
        editorOpen = true
    }

    fun openNote(note: Note) {
        editingNote = note
        editorOpen = true
    }

    fun saveEditor(title: String, body: String) {
        val cleanTitle = title.trim()
        val cleanBody = body.trimEnd()
        if (cleanTitle.isEmpty() && cleanBody.isBlank()) {
            editorOpen = false
            return
        }
        val existing = editingNote
        val stamp = System.currentTimeMillis()
        val updated = if (existing == null) {
            Note(NotesStore.newId(), cleanTitle, cleanBody, stamp)
        } else {
            existing.copy(title = cleanTitle, body = cleanBody, updatedAt = stamp)
        }
        persist((notes.filterNot { it.id == updated.id } + updated).sortedByDescending { it.updatedAt })
        editorOpen = false
        editingNote = null
    }

    fun titleTapped() {
        val t = SystemClock.uptimeMillis()
        if (t - tapWindowStart > 2_500L) {
            tapWindowStart = t
            taps = 0
        }
        taps += 1
        if (taps >= 4) {
            taps = 0
            tapWindowStart = 0L
            Toast.makeText(context, "Notes ready", Toast.LENGTH_SHORT).show()
            onOpenPanel()
        }
    }

    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Ink,
            onPrimary = Color.White,
            background = Paper,
            onBackground = Ink,
            surface = LightBg,
            onSurface = Ink
        )
    ) {
        if (editorOpen) {
            NoteEditor(
                initial = editingNote,
                onSave = { title, body -> saveEditor(title, body) },
                onCancel = {
                    editorOpen = false
                    editingNote = null
                }
            )
        } else {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Paper)
                    .systemBarsPadding()
            ) {
                Column(modifier = Modifier.fillMaxSize()) {
                    // Top bar: the title is the hidden 4-tap target.
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 56.dp)
                            .padding(start = 20.dp, end = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Notes",
                            color = Ink,
                            fontSize = 24.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null
                                ) { titleTapped() }
                                .padding(vertical = 12.dp, horizontal = 2.dp)
                        )
                        Spacer(Modifier.weight(1f))
                        Box {
                            IconButton(onClick = { menuOpen = true }) {
                                Icon(
                                    Icons.Filled.MoreVert,
                                    contentDescription = "More options",
                                    tint = Secondary
                                )
                            }
                            DropdownMenu(
                                expanded = menuOpen,
                                onDismissRequest = { menuOpen = false }
                            ) {
                                DropdownMenuItem(
                                    text = { Text("Delete all notes") },
                                    onClick = {
                                        menuOpen = false
                                        if (notes.isNotEmpty()) confirmDeleteAll = true
                                    }
                                )
                                DropdownMenuItem(
                                    text = { Text("About Notes") },
                                    onClick = {
                                        menuOpen = false
                                        showAbout = true
                                    }
                                )
                            }
                        }
                    }
                    HorizontalDivider(color = Divider)

                    if (notes.isEmpty()) {
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(horizontal = 32.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center
                        ) {
                            Icon(
                                Icons.Filled.Edit,
                                contentDescription = null,
                                tint = Color(0xFFD1D5DB),
                                modifier = Modifier.size(52.dp)
                            )
                            Spacer(Modifier.size(14.dp))
                            Text(
                                "No notes yet",
                                color = Ink,
                                fontSize = 18.sp,
                                fontWeight = FontWeight.Medium
                            )
                            Spacer(Modifier.size(4.dp))
                            Text(
                                "Tap + to write your first note",
                                color = Secondary,
                                fontSize = 14.sp
                            )
                        }
                    } else {
                        LazyColumn(modifier = Modifier.fillMaxSize()) {
                            items(notes, key = { it.id }) { note ->
                                NoteRow(
                                    note = note,
                                    now = now,
                                    onClick = { openNote(note) },
                                    onLongClick = { pendingDelete = note }
                                )
                            }
                            item {
                                Spacer(Modifier.size(96.dp))
                            }
                        }
                    }
                }

                HoldToSendFab(
                    onTap = { openNew() },
                    onHold = { onSendPcAlarm() },
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 20.dp, bottom = 24.dp)
                )
            }
        }

        pendingDelete?.let { note ->
            AlertDialog(
                onDismissRequest = { pendingDelete = null },
                title = { Text("Delete note?") },
                text = { Text("\"${noteTitle(note)}\" will be removed from this phone.") },
                confirmButton = {
                    TextButton(
                        onClick = {
                            persist(notes.filterNot { it.id == note.id })
                            pendingDelete = null
                        },
                        colors = ButtonDefaults.textButtonColors(contentColor = Color(0xFFDC2626))
                    ) { Text("Delete") }
                },
                dismissButton = {
                    TextButton(onClick = { pendingDelete = null }) { Text("Cancel") }
                }
            )
        }

        if (confirmDeleteAll) {
            AlertDialog(
                onDismissRequest = { confirmDeleteAll = false },
                title = { Text("Delete all notes?") },
                text = { Text("Every note on this phone will be removed. This cannot be undone.") },
                confirmButton = {
                    TextButton(
                        onClick = {
                            persist(emptyList())
                            confirmDeleteAll = false
                        },
                        colors = ButtonDefaults.textButtonColors(contentColor = Color(0xFFDC2626))
                    ) { Text("Delete all") }
                },
                dismissButton = {
                    TextButton(onClick = { confirmDeleteAll = false }) { Text("Cancel") }
                }
            )
        }

        if (showAbout) {
            AlertDialog(
                onDismissRequest = { showAbout = false },
                title = { Text("Notes") },
                text = {
                    Text("A simple offline notes app.\n\nYour notes stay on this phone. Version 1.0.")
                },
                confirmButton = {
                    TextButton(onClick = { showAbout = false }) { Text("Close") }
                }
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun NoteRow(
    note: Note,
    now: Long,
    onClick: () -> Unit,
    onLongClick: () -> Unit
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .combinedClickable(onClick = onClick, onLongClick = onLongClick)
                .padding(horizontal = 20.dp, vertical = 15.dp),
            verticalAlignment = Alignment.Top
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = noteTitle(note),
                    color = Ink,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.size(3.dp))
                Text(
                    text = notePreview(note),
                    color = Secondary,
                    fontSize = 14.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Spacer(Modifier.width(12.dp))
            Text(
                text = relativeTime(note.updatedAt, now),
                color = Placeholder,
                fontSize = 12.sp,
                modifier = Modifier.padding(top = 2.dp)
            )
        }
        HorizontalDivider(
            color = Divider,
            modifier = Modifier.padding(start = 20.dp, end = 20.dp)
        )
    }
}

/**
 * A round FAB. Short tap -> new note. Hold for 2.5 s -> reverse alarm to the
 * PC dashboard, with only a thin ring growing around the button as feedback.
 */
@Composable
private fun HoldToSendFab(
    onTap: () -> Unit,
    onHold: () -> Unit,
    modifier: Modifier = Modifier
) {
    val haptics = LocalHapticFeedback.current
    val currentTap by rememberUpdatedState(onTap)
    val currentHold by rememberUpdatedState(onHold)
    val progress = remember { Animatable(0f) }
    var pressed by remember { mutableStateOf(false) }
    var fired by remember { mutableStateOf(false) }

    LaunchedEffect(pressed) {
        if (pressed) {
            progress.snapTo(0f)
            progress.animateTo(1f, tween(durationMillis = 2_500, easing = LinearEasing))
            if (pressed) {
                fired = true
                haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                currentHold()
            }
            progress.snapTo(0f)
        } else {
            progress.animateTo(0f, tween(durationMillis = 140))
        }
    }

    Box(
        modifier = modifier
            .size(72.dp)
            .pointerInput(Unit) {
                detectTapGestures(
                    onPress = {
                        fired = false
                        pressed = true
                        tryAwaitRelease()
                        pressed = false
                    },
                    onTap = { if (!fired) currentTap() }
                )
            },
        contentAlignment = Alignment.Center
    ) {
        val p = progress.value
        if (p > 0.001f) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val stroke = 2.5.dp.toPx()
                val inset = stroke / 2f
                val arcSize = Size(size.width - stroke, size.height - stroke)
                drawArc(
                    color = Color(0xFFE5E7EB),
                    startAngle = -90f,
                    sweepAngle = 360f,
                    useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = arcSize,
                    style = Stroke(width = stroke)
                )
                drawArc(
                    color = Ink,
                    startAngle = -90f,
                    sweepAngle = 360f * p,
                    useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = arcSize,
                    style = Stroke(width = stroke, cap = StrokeCap.Round)
                )
            }
        }
        Surface(
            shape = CircleShape,
            color = Ink,
            shadowElevation = 3.dp,
            modifier = Modifier
                .size(56.dp)
                .semantics { contentDescription = "Add note" }
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    Icons.Filled.Add,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(26.dp)
                )
            }
        }
    }
}

@Composable
private fun NoteEditor(
    initial: Note?,
    onSave: (String, String) -> Unit,
    onCancel: () -> Unit
) {
    val key = initial?.id ?: "new"
    var title by remember(key) { mutableStateOf(initial?.title.orEmpty()) }
    var body by remember(key) { mutableStateOf(initial?.body.orEmpty()) }
    val canSave = title.isNotBlank() || body.isNotBlank()

    fun finish() {
        if (canSave) onSave(title, body) else onCancel()
    }

    BackHandler { finish() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Paper)
            .systemBarsPadding()
            .imePadding()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = { finish() }) {
                Icon(Icons.Filled.ArrowBack, contentDescription = "Back", tint = Ink)
            }
            Text(
                text = if (initial == null) "New note" else "Edit note",
                color = Ink,
                fontSize = 17.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.weight(1f)
            )
            IconButton(onClick = { finish() }, enabled = canSave) {
                Icon(
                    Icons.Filled.Check,
                    contentDescription = "Save",
                    tint = if (canSave) Ink else Color(0xFFC7C9CE)
                )
            }
        }
        HorizontalDivider(color = Divider)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 18.dp)
        ) {
            val titleStyle = TextStyle(
                color = Ink,
                fontSize = 22.sp,
                fontWeight = FontWeight.SemiBold,
                lineHeight = 28.sp
            )
            BasicTextField(
                value = title,
                onValueChange = { title = it.replace("\n", " ").take(120) },
                textStyle = titleStyle,
                singleLine = true,
                cursorBrush = SolidColor(Ink),
                modifier = Modifier.fillMaxWidth(),
                decorationBox = { inner ->
                    Box {
                        if (title.isEmpty()) {
                            Text("Title", color = Placeholder, style = titleStyle)
                        }
                        inner()
                    }
                }
            )
            Spacer(Modifier.size(14.dp))
            val bodyStyle = TextStyle(
                color = InkSecondary,
                fontSize = 16.sp,
                lineHeight = 24.sp
            )
            BasicTextField(
                value = body,
                onValueChange = { body = it },
                textStyle = bodyStyle,
                cursorBrush = SolidColor(Ink),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 280.dp),
                decorationBox = { inner ->
                    Box {
                        if (body.isEmpty()) {
                            Text("Start writing…", color = Placeholder, style = bodyStyle)
                        }
                        inner()
                    }
                }
            )
        }
    }
}
