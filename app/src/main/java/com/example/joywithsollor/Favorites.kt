package com.example.joywithsollor

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Избранные сайты (максимум 20). Хранятся в SharedPreferences. */
object Favorites {
    private const val PREFS = "browser"
    private const val KEY = "favorites"
    private const val MAX = 20

    data class Item(val url: String, val title: String)

    /** Один и тот же сайт не должен дублироваться из-за слэша/регистра. */
    fun normalize(url: String): String {
        var u = url.trim()
        val q = u.indexOf('?')
        val hash = u.indexOf('#')
        var cut = u.length
        if (q in 1 until cut) cut = q
        if (hash in 1 until cut) cut = hash
        u = u.substring(0, cut)
        while (u.endsWith("/")) u = u.dropLast(1)
        return u.lowercase()
    }

    private fun read(ctx: Context): MutableList<Item> {
        val raw = ctx.getSharedPreferences(PREFS, 0).getString(KEY, null) ?: return mutableListOf()
        return try {
            val arr = JSONArray(raw)
            val out = mutableListOf<Item>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                out.add(Item(o.optString("url"), o.optString("title")))
            }
            // убираем дубли, оставшиеся от старых версий
            val uniq = mutableListOf<Item>()
            val seen = mutableSetOf<String>()
            out.forEach { it0 -> if (seen.add(normalize(it0.url))) uniq.add(it0) }
            uniq
        } catch (e: Throwable) { mutableListOf() }
    }

    private fun write(ctx: Context, list: List<Item>) {
        val arr = JSONArray()
        list.forEach { arr.put(JSONObject().put("url", it.url).put("title", it.title)) }
        ctx.getSharedPreferences(PREFS, 0).edit().putString(KEY, arr.toString()).apply()
    }

    fun all(ctx: Context): List<Item> = read(ctx)

    fun contains(ctx: Context, url: String): Boolean = read(ctx).any { it.url == url }

    /** Нормализованная проверка «уже в избранном». */
    fun containsNorm(ctx: Context, url: String): Boolean {
        val n = normalize(url)
        return read(ctx).any { normalize(it.url) == n }
    }

    fun add(ctx: Context, url: String, title: String = ""): Boolean {
        if (url.isBlank()) return false
        val list = read(ctx)
        val n = normalize(url)
        if (list.any { normalize(it.url) == n }) return false
        if (list.size >= MAX) return false
        list.add(0, Item(url, title))
        write(ctx, list)
        return true
    }

    fun remove(ctx: Context, url: String): Boolean {
        val list = read(ctx)
        val before = list.size
        val n = normalize(url)
        list.removeAll { normalize(it.url) == n }
        if (list.size == before) return false
        write(ctx, list)
        return true
    }

    fun toggle(ctx: Context, url: String, title: String = ""): Boolean {
        return if (containsNorm(ctx, url)) { remove(ctx, url); false } else { add(ctx, url, title); true }
    }
}
