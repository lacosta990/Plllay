package com.example.joywithsollor

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class GameEntry(
    val id: String,
    val title: String,
    val mainName: String,
    val uris: ArrayList<String>,
    val addedAt: Long
)

/** Minimal persistent game library stored as one JSON array in SharedPreferences. */
object GameLibraryStore {
    private const val PREFS = "psx_library"
    private const val KEY_GAMES = "games"

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun load(context: Context): MutableList<GameEntry> {
        val raw = prefs(context).getString(KEY_GAMES, null) ?: return ArrayList()
        val result = ArrayList<GameEntry>()
        try {
            val array = JSONArray(raw)
            for (i in 0 until array.length()) {
                val o = array.optJSONObject(i) ?: continue
                val urisJson = o.optJSONArray("uris") ?: continue
                val uris = ArrayList<String>()
                for (j in 0 until urisJson.length()) uris.add(urisJson.optString(j))
                if (uris.isEmpty()) continue
                val main = o.optString("mainName")
                result.add(
                    GameEntry(
                        id = o.optString("id").ifBlank { UUID.randomUUID().toString() },
                        title = o.optString("title").ifBlank { GameFiles.titleFromName(main) },
                        mainName = main,
                        uris = uris,
                        addedAt = o.optLong("addedAt", 0L)
                    )
                )
            }
        } catch (t: Throwable) {
            SLog.w("Sollor", "LIBRARY_LOAD_ERROR " + t.message)
        }
        result.sortByDescending { it.addedAt }
        return result
    }

    fun save(context: Context, entries: List<GameEntry>) {
        val array = JSONArray()
        for (e in entries) {
            val o = JSONObject()
            o.put("id", e.id)
            o.put("title", e.title)
            o.put("mainName", e.mainName)
            o.put("addedAt", e.addedAt)
            o.put("uris", JSONArray(e.uris))
            array.put(o)
        }
        prefs(context).edit().putString(KEY_GAMES, array.toString()).apply()
    }

    /** Returns null if the same set of URI files is already in the library. */
    fun add(context: Context, uris: List<String>, mainName: String): GameEntry? {
        val entries = load(context)
        val newKey = uris.sorted().joinToString("|")
        if (entries.any { it.uris.sorted().joinToString("|") == newKey }) return null
        val entry = GameEntry(
            id = UUID.randomUUID().toString(),
            title = GameFiles.titleFromName(mainName),
            mainName = mainName,
            uris = ArrayList(uris),
            addedAt = System.currentTimeMillis()
        )
        entries.add(0, entry)
        save(context, entries)
        return entry
    }

    fun remove(context: Context, id: String) {
        val entries = load(context)
        entries.removeAll { it.id == id }
        save(context, entries)
    }
}
