package com.example.joywithsollor

import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Bundle
import android.view.LayoutInflater
import android.view.SurfaceHolder
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.widget.ImageButton
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.fragment.app.Fragment
import dev.jdtech.mpv.MPVLib

/** Экран локального плеера на libmpv. */
class LocalPlayerFragment : Fragment() {

    private var surface: TextureView? = null
    private var durationMs = 0.0
    private var fullscreen = false
    private var ticker: Runnable? = null
    private var playBtn: ImageButton? = null
    private var started = false
    private var lastPos = 0.0

    private val pickLocal = registerForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            try {
                requireContext().contentResolver.takePersistableUriPermission(
                    uri, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } catch (e: Throwable) {}
            openUri(uri, false)
        }
    }
    private var grabbedUri: String? = null
    private var pendingUri: String? = null
    private var surfaceReady = false
    private var wasPlaying = false
    private var pendingSeek: Double? = null
    private var seekScheduled = false
    private var mpvPfd: android.os.ParcelFileDescriptor? = null

    override fun onCreateView(
        inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?
    ): View = inflater.inflate(R.layout.fragment_local_player, container, false)

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val uri = arguments?.getString(ARG_URI) ?: return
        val sb = view.findViewById<com.example.joywithsollor.SeekBarView>(R.id.localSeekBar)
        val sc = view.findViewById<com.example.joywithsollor.ScrubberView>(R.id.localScrubber)
        val vp = view.findViewById<com.example.joywithsollor.VideoProgressView>(R.id.localProgress)
        playBtn = view.findViewById(R.id.localPlay)
        val tv = view.findViewById<TextureView>(R.id.mpvSurface)
        surface = tv

        if (!initialized) {
            MPVLib.create(requireContext())
            MPVLib.init()
            initialized = true
        }
        MPVLib.setOptionString("vo", "gpu")
        MPVLib.setOptionString("hwdec", "no")
        MPVLib.setOptionString("vd-lavc-threads", "4")
        MPVLib.setOptionString("keep-open", "yes")
        MPVLib.setOptionString("hr-seek", "yes")
        MPVLib.setOptionString("hr-seek-framedrop", "no")
        MPVLib.setOptionString("cache", "yes")
        MPVLib.setOptionString("demuxer-max-bytes", "256MiB")
        MPVLib.setOptionString("demuxer-max-back-bytes", "128MiB")
        MPVLib.addObserver(object : MPVLib.EventObserver {
            override fun eventProperty(property: String) {}
            override fun eventProperty(property: String, value: Boolean) {}
            override fun eventProperty(property: String, value: String) {}
            override fun event(type: Int) {
                SLog.d("MPV", "event type=$type")
            }
            override fun eventProperty(property: String, value: Long) {
                if (property == "duration") durationMs = value * 1000.0
            }
            override fun eventProperty(property: String, value: Double) {
                if (property == "time-pos" && durationMs > 0) {
                    val frac = ((value * 1000) / durationMs).coerceIn(0.0, 1.0)
                    vp.progress = frac
                    sb.progress = frac
                    if (!sc.isInteracting) {
                        sc.duration = durationMs / 1000.0
                        sc.onPlayerPosition(value)
                    }
                }
                if (property == "duration") durationMs = value * 1000.0
            }
        })
        MPVLib.observeProperty("time-pos", 5)
        MPVLib.observeProperty("duration", 5)

        tv.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(st: android.graphics.SurfaceTexture, w: Int, h: Int) {
                bindSurface(android.view.Surface(st))
                surfaceReady = true
                pendingUri?.let { u -> pendingUri = null; open(u, view, false) }
                // новая поверхность после мультитаска: vo оживает только с новым loadfile
                val u = grabbedUri
                if (u != null) {
                    MPVLib.command(arrayOf("stop"))
                    MPVLib.command(arrayOf("loadfile", u))
                    if (lastPos > 0) {
                        MPVLib.command(arrayOf("seek", (lastPos / 1000.0).toString(), "absolute", "exact"))
                    }
                    MPVLib.setPropertyBoolean("pause", false)
                }
                if (!started) {
                    started = true
                    open(uri, view)
                }
            }
            override fun onSurfaceTextureSizeChanged(st: android.graphics.SurfaceTexture, w: Int, h: Int) {}
            override fun onSurfaceTextureDestroyed(st: android.graphics.SurfaceTexture): Boolean {
                runCatching { lastPos = MPVLib.getPropertyDouble("time-pos") ?: 0.0 }
                return true
            }
            override fun onSurfaceTextureUpdated(st: android.graphics.SurfaceTexture) {}
        }

        sc.seekImmediate = true
        sc.fullTouch = true
        sc.seekDuringInertia = true
        sc.onSeekStart = {
            wasPlaying = MPVLib.getPropertyBoolean("pause")?.not() ?: false
            MPVLib.setPropertyBoolean("pause", true)
        }
        sc.onSeek = { seconds ->
            pendingSeek = seconds
            if (!seekScheduled) {
                seekScheduled = true
                val delay = if (sc.inInertia) 100L else 60L
                view.postDelayed({
                    seekScheduled = false
                    pendingSeek?.let { t ->
                        pendingSeek = null
                        MPVLib.command(arrayOf("seek", t.toString(), "absolute", "exact"))
                    }
                }, delay)
            }
        }
        sc.onSeekEnd = {
            pendingSeek?.let { t -> MPVLib.command(arrayOf("seek", t.toString(), "absolute", "exact")) }
            pendingSeek = null
            MPVLib.setPropertyBoolean("pause", !wasPlaying)
        }
        sb.onSeek = { frac, _ ->
            if (durationMs > 0) MPVLib.command(arrayOf("seek", (frac * durationMs / 1000.0).toString(), "absolute", "exact"))
        }

        view.findViewById<ImageButton>(R.id.localPlay).setOnClickListener {
            val paused = MPVLib.getPropertyBoolean("pause") ?: false
            MPVLib.setPropertyBoolean("pause", !paused)
            render()
        }
        view.findViewById<ImageButton>(R.id.localRewind).setOnClickListener {
            MPVLib.command(arrayOf("seek", "-10", "relative"))
        }
        view.findViewById<ImageButton>(R.id.localForward).setOnClickListener {
            MPVLib.command(arrayOf("seek", "10", "relative"))
        }
        view.findViewById<ImageButton>(R.id.scrubberSideButton)?.setOnClickListener {
            val prefs = requireContext().getSharedPreferences("browser", 0)
            val left = !prefs.getBoolean("barsOnLeft", false)
            prefs.edit().putBoolean("barsOnLeft", left).apply()
            applyBarsOrientation()
        }
        view.findViewById<ImageButton>(R.id.addTabButton)?.setOnClickListener {
            (activity as? MainActivity)?.createNewTab()
        }
        view.findViewById<ImageButton>(R.id.localOrient)?.setOnClickListener {
            val act = activity ?: return@setOnClickListener
            val land = resources.configuration.orientation ==
                android.content.res.Configuration.ORIENTATION_LANDSCAPE
            act.requestedOrientation = if (land) ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                                       else ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        }
        var covered = false
        view.findViewById<ImageButton>(R.id.localCover)?.setOnClickListener {
            covered = !covered
            MPVLib.setPropertyDouble("panscan", if (covered) 1.0 else 0.0)
        }
        view.findViewById<ImageButton>(R.id.barsToggleButton)?.setOnClickListener {
            val show = view.findViewById<android.view.View>(R.id.localControlBar)?.visibility != android.view.View.VISIBLE
            val vis = if (show) android.view.View.VISIBLE else android.view.View.GONE
            view.findViewById<android.view.View>(R.id.localControlBar)?.visibility = vis
            view.findViewById<android.view.View>(R.id.localNavBar)?.visibility = vis
            view.findViewById<android.view.View>(R.id.localScrubber)?.visibility = vis
            view.findViewById<android.view.View>(R.id.localSeekBar)?.visibility = vis
            view.findViewById<android.view.View>(R.id.localProgress)?.visibility = vis
        }
        view.findViewById<ImageButton>(R.id.localFullscreen).setOnClickListener {
            fullscreen = !fullscreen
            val act = activity ?: return@setOnClickListener
            val c = WindowCompat.getInsetsController(act.window, act.window.decorView)
            if (fullscreen) {
                c.hide(WindowInsetsCompat.Type.systemBars())
                c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            } else {
                c.show(WindowInsetsCompat.Type.systemBars())
            }
            applyBarsOrientation()
        }
        view.findViewById<ImageButton>(R.id.backButton).setOnClickListener {
            if (fullscreen) {
                fullscreen = false
                val act = activity
                if (act != null) {
                    WindowCompat.getInsetsController(act.window, act.window.decorView)
                        .show(WindowInsetsCompat.Type.systemBars())
                    applyBarsOrientation()
                }
            } else {
                // stop on back: иначе звук продолжает играть при скрытом экране
                runCatching { MPVLib.command(arrayOf("stop")) }
                val fm = parentFragmentManager
                fm.beginTransaction().hide(this).commit()
                val files = fm.findFragmentByTag("localFiles")
                if (files != null) fm.beginTransaction().show(files).commit()
            }
        }
        view.findViewById<ImageButton>(R.id.localFilesButton).setOnClickListener {
            pickLocal.launch(arrayOf("video/*"))
        }
        view.findViewById<ImageButton>(R.id.tabsButton).setOnClickListener {
            parentFragmentManager.beginTransaction()
                .replace(R.id.fragmentContainer, TabsFragment())
                .addToBackStack(null).commit()
        }
        val zoom = view.findViewById<ImageButton>(R.id.localZoom)
        var zx = 0f; var zy = 0f
        zoom.setOnTouchListener { _, ev ->
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    zx = ev.rawX; zy = ev.rawY
                    tv.animate().scaleX(1.5f).scaleY(1.5f).setDuration(250L).start()
                    true
                }
                android.view.MotionEvent.ACTION_MOVE -> {
                    tv.translationX = (zx - ev.rawX).coerceIn(-tv.width * 0.2f, tv.width * 0.2f)
                    tv.translationY = (zy - ev.rawY).coerceIn(-tv.height * 0.25f, tv.height * 0.25f)
                    true
                }
                else -> {
                    tv.animate().scaleX(1f).scaleY(1f).translationX(0f).translationY(0f)
                        .setDuration(250L).start()
                    true
                }
            }
        }

        ticker = object : Runnable {
            override fun run() {
                render()
                view.postDelayed(this, 100L)
            }
        }
        view.postDelayed(ticker!!, 100L)
        render()
        applyBarsOrientation()
    }

    /** Повторное открытие файла в уже существующем экране (без пересоздания). */
    fun openUri(uri: android.net.Uri) { openUri(uri, false) }

    /** autoplay=false — только показать кадр, без запуска звука. */
    fun openUri(uri: android.net.Uri, autoplay: Boolean) {
        val v = view ?: return
        grabbedUri = uri.toString()
        open(uri.toString(), v, autoplay)
    }

    private fun open(uri: String, view: View, autoplay: Boolean = false) {
        if (!surfaceReady) { pendingUri = uri; return }
        // mpv не может читать content:// и /proc/self/fd — копируем во временный файл
        val cacheFile = java.io.File(requireContext().cacheDir,
            "mpv_" + uri.hashCode() + ".mp4")
        if (!cacheFile.exists() || cacheFile.length() == 0L) {
            runCatching {
                requireContext().contentResolver.openInputStream(Uri.parse(uri))?.use { input ->
                    cacheFile.outputStream().use { out -> input.copyTo(out, 1 shl 16) }
                }
            }
        }
        val pfd: android.os.ParcelFileDescriptor? = null
        val path = cacheFile.absolutePath
        SLog.d("MPV", "loadfile path=$path size=${cacheFile.length()}")
        MPVLib.command(arrayOf("stop"))
        MPVLib.command(arrayOf("loadfile", path))
        MPVLib.setPropertyBoolean("pause", true)
        val saved = requireContext().getSharedPreferences("local_player", 0)
            .getLong("pos_" + uri, 0L)
        if (saved > 0) {
            view.postDelayed({
                MPVLib.command(arrayOf("seek", (saved / 1000.0).toString(), "absolute", "exact"))
                MPVLib.setPropertyBoolean("pause", true)
            }, 400L)
        }
    }


    private fun applyBarsOrientation() {
        val v = view ?: return
        val land = resources.configuration.orientation ==
            android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val root = v as? android.widget.LinearLayout ?: return
        val cb = v.findViewById<android.widget.LinearLayout>(R.id.localControlBar) ?: return
        val nb = v.findViewById<android.widget.LinearLayout>(R.id.localNavBar) ?: return
        val area = v.findViewById<android.view.View>(R.id.localVideoArea) ?: return
        val land2 = android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val d = resources.displayMetrics.density
        fun lp(w: Int, h: Int, weight: Float) =
            android.widget.LinearLayout.LayoutParams(w, h).apply { this.weight = weight }
        root.orientation = if (land) android.widget.LinearLayout.HORIZONTAL
                           else android.widget.LinearLayout.VERTICAL
        if (land) {
            area.layoutParams = lp(0, android.view.ViewGroup.LayoutParams.MATCH_PARENT, 1f)
            cb.orientation = android.widget.LinearLayout.VERTICAL
            cb.layoutParams = lp((64 * d).toInt(), android.view.ViewGroup.LayoutParams.MATCH_PARENT, 0f)
            nb.orientation = android.widget.LinearLayout.VERTICAL
            nb.layoutParams = lp((56 * d).toInt(), android.view.ViewGroup.LayoutParams.MATCH_PARENT, 0f)
        } else {
            area.layoutParams = lp(android.view.ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
            cb.orientation = android.widget.LinearLayout.HORIZONTAL
            cb.layoutParams = lp(android.view.ViewGroup.LayoutParams.MATCH_PARENT, (64 * d).toInt(), 0f)
            nb.orientation = android.widget.LinearLayout.HORIZONTAL
            nb.layoutParams = lp(android.view.ViewGroup.LayoutParams.MATCH_PARENT, (64 * d).toInt(), 0f)
        }
        // сторона баров — общая с браузером
        // зеркалим только в ландскейпе; в портрете порядок как в вэбе, без реверса
        val left = requireContext().getSharedPreferences("browser", 0).getBoolean("barsOnLeft", false)
        root.layoutDirection = if (land && left) android.view.View.LAYOUT_DIRECTION_RTL
                               else android.view.View.LAYOUT_DIRECTION_LTR
        root.requestLayout()
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        // SurfaceView нужно пересоздать под новый размер, иначе видео остаётся маленьким
        view?.post {
            val tv2 = view?.findViewById<TextureView>(R.id.mpvSurface)
            tv2?.requestLayout()
            applyBarsOrientation()
            val st = tv2?.surfaceTexture
            if (st != null) {
                runCatching { bindSurface(android.view.Surface(st)) }
            }
        }
    }

    override fun onHiddenChanged(hidden: Boolean) {
        super.onHiddenChanged(hidden)
        if (!hidden) {
            view?.postDelayed({
                val tv = view?.findViewById<TextureView>(R.id.mpvSurface)
                val st = tv?.surfaceTexture
                if (st != null) bindSurface(android.view.Surface(st))
            }, 200L)
        } else {
            runCatching { MPVLib.setPropertyBoolean("pause", true) }
        }
    }

    override fun onStart() {
        super.onStart()
        view?.postDelayed({ ensureVideoOutput() }, 500L)
        // возвращаемся на экран: перепривязываем поверхность, иначе видео чёрное
        val v = view ?: return
        val tv = v.findViewById<TextureView>(R.id.mpvSurface) ?: return
        val st = tv.surfaceTexture
        if (st != null) {
            bindSurface(android.view.Surface(st))
            runCatching { MPVLib.setPropertyBoolean("pause", false) }
        }
    }


    /** Полный перезапуск mpv под новую поверхность (после переключения вкладок). */
    private fun restartMpv(surface: android.view.Surface, uri: String) {
        SLog.d("MPV", "restart for new surface")
        runCatching { MPVLib.command(arrayOf("stop")) }
        runCatching { MPVLib.detachSurface() }
        runCatching { MPVLib.destroy() }
        MPVLib.create(requireContext())
        MPVLib.setOptionString("vo", "gpu")
        MPVLib.setOptionString("hwdec", "no")
        MPVLib.setOptionString("vd-lavc-threads", "4")
        MPVLib.setOptionString("keep-open", "yes")
        MPVLib.setOptionString("hr-seek", "yes")
        MPVLib.setOptionString("hr-seek-framedrop", "no")
        MPVLib.setOptionString("cache", "yes")
        MPVLib.setOptionString("demuxer-max-bytes", "256MiB")
        MPVLib.init()
        runCatching { MPVLib.attachSurface(surface) }
        boundSurface = surface
        MPVLib.command(arrayOf("loadfile", uri))
        if (lastPos > 0) {
            MPVLib.command(arrayOf("seek", (lastPos / 1000.0).toString(), "absolute", "exact"))
        }
        MPVLib.setPropertyBoolean("pause", true)
    }

    private fun bindSurface(surface: android.view.Surface) {
        if (surface === boundSurface) return
        val uri = grabbedUri
        if (boundSurface != null && uri != null) {
            runCatching { lastPos = MPVLib.getPropertyDouble("time-pos") ?: lastPos }
            restartMpv(surface, uri)
            return
        }
        runCatching { MPVLib.detachSurface() }
        runCatching { MPVLib.attachSurface(surface) }
        runCatching { MPVLib.command(arrayOf("set", "vo", "gpu")) }
        boundSurface = surface
        SLog.d("MPV", "bind surface valid=${surface.isValid}")
    }

    /** Если видео не выводится (vo мёртв после смены поверхности) — перезапускаем файл. */
    private fun ensureVideoOutput() {
        val u = grabbedUri ?: return
        val vo = runCatching { MPVLib.getPropertyBoolean("vo-configured") }.getOrNull()
        if (vo == true) return
        SLog.d("MPV", "vo lost -> reload file")
        runCatching { MPVLib.command(arrayOf("stop")) }
        val tv2 = view?.findViewById<TextureView>(R.id.mpvSurface)
        val surf = tv2?.surfaceTexture?.let { android.view.Surface(it) }
        if (surf != null && surf.isValid) bindSurface(surf)
        MPVLib.command(arrayOf("loadfile", u))
        if (lastPos > 0) {
            MPVLib.command(arrayOf("seek", (lastPos / 1000.0).toString(), "absolute", "exact"))
        }
        MPVLib.setPropertyBoolean("pause", false)
    }

    private fun render() {
        val paused = MPVLib.getPropertyBoolean("pause") ?: false
        playBtn?.setImageResource(
            if (paused) R.drawable.ic_play_arrow_24px else R.drawable.ic_pause_24px
        )
    }

    private fun toLandscape() {
        val act = activity ?: return
        fullscreen = true
        val c = WindowCompat.getInsetsController(act.window, act.window.decorView)
        c.hide(WindowInsetsCompat.Type.systemBars())
        c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    }

    private fun retToPortrait() {
        val act = activity ?: return
        fullscreen = false
        val c = WindowCompat.getInsetsController(act.window, act.window.decorView)
        c.show(WindowInsetsCompat.Type.systemBars())
        act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }

    override fun onDestroyView() {
        ticker?.let { view?.removeCallbacks(it) }
        runCatching { MPVLib.setPropertyBoolean("pause", true) }
        super.onDestroyView()
    }

    companion object {
        /** Имя файла из content:// для заголовка вкладки. */
        fun displayName(ctx: android.content.Context, uri: android.net.Uri): String {
            return try {
                ctx.contentResolver.query(uri, null, null, null, null)?.use { c ->
                    val i = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME)
                    if (c.moveToFirst() && i >= 0) c.getString(i) else (uri.lastPathSegment ?: "video")
                } ?: (uri.lastPathSegment ?: "video")
            } catch (e: Throwable) { uri.lastPathSegment ?: "video" }
        }

        private var initialized = false
        private var boundSurface: android.view.Surface? = null
        private const val ARG_URI = "uri"
        fun create(uri: Uri): LocalPlayerFragment = LocalPlayerFragment().apply {
            arguments = Bundle().apply { putString(ARG_URI, uri.toString()) }
        }
    }
}
