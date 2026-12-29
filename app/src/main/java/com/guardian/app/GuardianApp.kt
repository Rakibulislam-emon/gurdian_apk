package com.guardian.app

import android.app.Application
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.database.database
import kotlinx.coroutines.GlobalScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Installs the crash handler before anything else runs, so a crash in
 * MainActivity (or in Firebase init) is always recorded.
 *
 * It also flushes a crash saved by the *previous* run as soon as auth is
 * available — not from the activity — because the app may die again before
 * MainActivity ever finishes its first composition.
 */
class GuardianApp : Application() {

    override fun onCreate() {
        super.onCreate()
        // Offline-first: location points (and command acks) written with no
        // connection are queued on disk and flushed when the phone reconnects.
        // Must run before any other database access.
        runCatching { Firebase.database.setPersistenceEnabled(true) }
        CrashLog.install(this)
        AppVisibility.install(this)
        if (CrashLog.hasPending(this)) uploadAsSoonAsSignedIn()
    }

    private fun uploadAsSoonAsSignedIn() {
        val auth = Firebase.auth
        if (auth.currentUser != null) {
            GlobalScope.launch { CrashLog.uploadPending(this@GuardianApp) }
            return
        }
        val listener = object : FirebaseAuth.AuthStateListener {
            override fun onAuthStateChanged(firebaseAuth: FirebaseAuth) {
                if (firebaseAuth.currentUser != null) {
                    firebaseAuth.removeAuthStateListener(this)
                    GlobalScope.launch { CrashLog.uploadPending(this@GuardianApp) }
                }
            }
        }
        auth.addAuthStateListener(listener)
        // Never leak the listener if auth restore fails (no network, wiped data).
        GlobalScope.launch {
            delay(15_000)
            auth.removeAuthStateListener(listener)
        }
    }
}
