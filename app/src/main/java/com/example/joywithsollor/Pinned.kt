package com.example.joywithsollor

import android.content.Context
import org.json.JSONObject

/** Закреплённый сайт: одна кнопка в навбаре. */
object Pinned {
    private const val PREFS = "browser"
    private const val KEY = "pinned"

    data class Item(val url: String, val title: String, val iconUrl: String)

    fun get(ctx: Context): Item? {
        val raw = ctx.getSharedPreferences(PREFS, 0).getString(KEY, null) ?: return null
        return try {
            val o = JSONObject(raw)
            val u = o.optString("url")
            if (u.isBlank()) null else Item(u, o.optString("title"), o.optString("iconUrl"))
        } catch (e: Throwable) { null }
    }

    fun set(ctx: Context, url: String, title: String = "", iconUrl: String = "") {
        if (url.isBlank()) return
        ctx.getSharedPreferences(PREFS, 0).edit()
            .putString(KEY, JSONObject().put("url", url).put("title", title).put("iconUrl", iconUrl).toString())
            .apply()
    }

    fun clear(ctx: Context) {
        ctx.getSharedPreferences(PREFS, 0).edit().remove(KEY).apply()
    }
}
