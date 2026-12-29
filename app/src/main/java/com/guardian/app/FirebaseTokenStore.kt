package com.guardian.app

import android.content.Context
import com.google.firebase.Firebase
import com.google.firebase.database.database

object FirebaseTokenStore {
    fun save(context: Context, deviceId: String, token: String) {
        // Anonymous devices can write their own meta node; the token lives there
        // so the console (Admin SDK) can address this device.
        Firebase.database.reference
            .child("devices").child(deviceId).child("meta").child("fcmToken")
            .setValue(token)
    }
}
