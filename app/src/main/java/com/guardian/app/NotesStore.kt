package com.guardian.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** One ordinary note. The cover app is real: these are the user's own notes. */
data class Note(
    val id: String,
    val title: String,
    val body: String,
    val updatedAt: Long
)

/** Notes live only on this phone (private SharedPreferences, survives restart). */
object NotesStore {
    private const val FILE = "notes_store"
    private const val KEY = "notes"

    private fun prefs(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun load(context: Context): List<Note> {
        val raw = prefs(context).getString(KEY, null) ?: return emptyList()
        return runCatching {
            val array = JSONArray(raw)
            buildList {
                for (i in 0 until array.length()) {
                    val obj = array.getJSONObject(i)
                    add(
                        Note(
                            id = obj.optString("id").ifBlank { UUID.randomUUID().toString() },
                            title = obj.optString("title"),
                            body = obj.optString("body"),
                            updatedAt = obj.optLong("updatedAt", 0L)
                        )
                    )
                }
            }.sortedByDescending { it.updatedAt }
        }.getOrDefault(emptyList())
    }

    fun saveAll(context: Context, notes: List<Note>) {
        val array = JSONArray()
        notes.forEach { note ->
            array.put(
                JSONObject().apply {
                    put("id", note.id)
                    put("title", note.title)
                    put("body", note.body)
                    put("updatedAt", note.updatedAt)
                }
            )
        }
        prefs(context).edit().putString(KEY, array.toString()).apply()
    }

    fun newId(): String = UUID.randomUUID().toString()
}
