package com.example.joywithsollor

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.widget.ImageView
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

/** Загрузка и кэширование фавиконок. */
object Favicons {
    private val pool = Executors.newFixedThreadPool(3)

    private fun hash(s: String): String {
        val md = MessageDigest.getInstance("SHA-1")
        return md.digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
    }

    private fun hostOf(url: String): String? {
        return try { android.net.Uri.parse(url).host } catch (e: Throwable) { null }
    }

    fun cachedFile(ctx: Context, url: String): File {
        val dir = File(ctx.cacheDir, "favicons").apply { mkdirs() }
        return File(dir, hash(url)) 
    }

    /** Загружает картинку по прямому URL (аватарка ВК и т.п.). */
    fun loadDirect(ctx: Context, directUrl: String, view: ImageView, fallbackLetter: String = "") {
        if (directUrl.isBlank()) return
        val url = directUrl.replace("&amp;", "&")
        val file = cachedFile(ctx, url)
        val appCtx = ctx.applicationContext
        if (file.exists() && file.length() > 0) {
            BitmapFactory.decodeFile(file.absolutePath)?.let { view.setImageDrawable(round(appCtx, it)); return }
        }
        view.setImageDrawable(round(appCtx, letterBitmap(fallbackLetter.ifBlank { url })))
        pool.execute {
            try {
                val conn = URL(url).openConnection() as HttpURLConnection
                conn.connectTimeout = 5000; conn.readTimeout = 5000
                conn.setRequestProperty("User-Agent", "Mozilla/5.0")
                if (conn.responseCode == 200) {
                    conn.inputStream.use { stream ->
                        val bytes = stream.readBytes()
                        val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                        if (bmp != null) {
                            file.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 90, it) }
                            view.post { view.setImageDrawable(round(appCtx, bmp)) }
                        }
                    }
                }
            } catch (e: Throwable) {}
        }
    }

    /** Асинхронно ставит фавиконку в ImageView (с дисковым кэшем). */
    fun load(ctx: Context, pageUrl: String, view: ImageView, fallbackLetter: String = "") {
        val host = hostOf(pageUrl) ?: return
        val favUrl = "https://$host/apple-touch-icon.png"
        val file = cachedFile(ctx, favUrl)
        val appCtx = ctx.applicationContext
        if (file.exists() && file.length() > 0) {
            BitmapFactory.decodeFile(file.absolutePath)?.let { view.setImageDrawable(round(ctx, it)); return }
        }
        view.setImageDrawable(round(ctx, letterBitmap(fallbackLetter.ifBlank { host })))
        pool.execute {
            try {
                var bmp: Bitmap? = null
                // BitmapFactory не умеет .ico — берём PNG: apple-touch-icon, favicon.png,
                // затем Google favicon API (PNG 64px)
                for (u in listOf(
                    "https://$host/apple-touch-icon.png",
                    "https://$host/favicon.png",
                    "https://www.google.com/s2/favicons?sz=64&domain=$host"
                )) {
                    val conn = URL(u).openConnection() as HttpURLConnection
                    conn.connectTimeout = 4000; conn.readTimeout = 4000
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0")
                    if (conn.responseCode == 200) {
                        conn.inputStream.use { stream ->
                            val bytes = stream.readBytes()
                            if (bytes.size > 64) {
                                val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                                if (decoded != null) { bmp = decoded; break }
                            }
                        }
                    }
                }
                if (bmp != null) {
                    file.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 90, it) }
                    val b = bmp
                    view.post { view.setImageDrawable(round(appCtx, b)) }
                }
            } catch (e: Throwable) {}
        }
    }

    private fun round(ctx: Context, src: Bitmap): android.graphics.drawable.Drawable {
        val rd = androidx.core.graphics.drawable.RoundedBitmapDrawableFactory.create(ctx.resources, src)
        rd.isCircular = true
        return rd
    }

    private fun letterBitmap(ch: String): Bitmap {
        val size = 96
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = android.graphics.Canvas(bmp)
        c.drawColor(0xFF333333.toInt())
        val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xFFFFFFFF.toInt(); textSize = 48f; textAlign = android.graphics.Paint.Align.CENTER
        }
        val ch1 = ch.uppercase().take(1)
        c.drawText(ch1, size / 2f, size / 2f + 17f, paint)
        return bmp
    }
}
