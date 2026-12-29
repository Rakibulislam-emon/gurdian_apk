package com.guardian.app

import android.content.Context
import android.os.Build
import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.database.ServerValue
import com.google.firebase.database.database
import kotlinx.coroutines.tasks.await
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter

/**
 * Last-resort crash capture.
 *
 * A crashing process cannot be trusted to finish a network write, so the trace
 * is first flushed to a private file and only uploaded on the *next* launch,
 * once the device is signed in. That makes a launch-loop crash diagnosable
 * without adb: open the app twice, then read `meta/lastCrash` in RTDB.
 */
object CrashLog {
    private const val TAG = "GuardianCrash"
    private const val FILE_NAME = "last_crash.txt"
    private const val MAX_TRACE = 8000

    private fun file(context: Context) = File(context.filesDir, FILE_NAME)

    /** Call once from Application.onCreate — before any activity exists. */
    fun install(context: Context) {
        val app = context.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching { save(app, thread, error) }
                .onFailure { Log.e(TAG, "could not save crash", it) }
            previous?.uncaughtException(thread, error)
        }
    }

    private fun save(context: Context, thread: Thread, error: Throwable) {
        val stack = StringWriter().also { error.printStackTrace(PrintWriter(it)) }.toString()
        val text = buildString {
            appendLine("time=${System.currentTimeMillis()}")
            appendLine("version=${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            appendLine("device=${Build.MANUFACTURER} ${Build.MODEL} sdk=${Build.VERSION.SDK_INT}")
            appendLine("thread=${thread.name}")
            append(stack)
        }
        file(context).outputStream().use { out ->
            out.write(text.toByteArray())
            out.flush()
            out.fd.sync()
        }
        Log.e(TAG, text)
    }

    fun hasPending(context: Context): Boolean = file(context).exists()

    /**
     * Uploads a saved trace (if any) to `devices/{id}/meta/lastCrash`, which the
     * device already has write access to. The file is deleted only after the
     * write succeeds, so a failed upload is retried on the next launch.
     */
    suspend fun uploadPending(context: Context) {
        val f = file(context)
        if (!f.exists()) return
        val text = runCatching { f.readText() }.getOrNull() ?: return
        val deviceId = GuardianPrefs.deviceId(context)
        runCatching {
            Firebase.database.reference
                .child("devices").child(deviceId).child("meta").child("lastCrash")
                .setValue(
                    mapOf(
                        "ts" to ServerValue.TIMESTAMP,
                        "version" to BuildConfig.VERSION_NAME,
                        "versionCode" to BuildConfig.VERSION_CODE,
                        "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
                        "sdkInt" to Build.VERSION.SDK_INT,
                        "trace" to text.take(MAX_TRACE)
                    )
                ).await()
            f.delete()
        }
    }
}
