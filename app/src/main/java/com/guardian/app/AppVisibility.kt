package com.guardian.app

import android.app.Activity
import android.app.Application
import android.os.Bundle

/**
 * Tracks whether any screen of the app is visible right now.
 *
 * Android only lets a background app take a location fix when it holds the
 * "Allow all the time" location permission; while a screen is visible the
 * normal while-in-use permission is enough. The command handler checks this
 * before asking for an on-demand fix so it can tell the console why a request
 * was refused instead of silently timing out.
 */
object AppVisibility : Application.ActivityLifecycleCallbacks {

    @Volatile
    private var started = 0

    val isVisible: Boolean
        get() = started > 0

    fun install(app: Application) {
        app.registerActivityLifecycleCallbacks(this)
    }

    override fun onActivityStarted(activity: Activity) {
        started++
    }

    override fun onActivityStopped(activity: Activity) {
        started = (started - 1).coerceAtLeast(0)
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
    override fun onActivityResumed(activity: Activity) {}
    override fun onActivityPaused(activity: Activity) {}
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
    override fun onActivityDestroyed(activity: Activity) {}
}
