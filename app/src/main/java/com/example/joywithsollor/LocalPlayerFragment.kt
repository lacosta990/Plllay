package com.example.joywithsollor

import android.content.pm.ActivityInfo
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.view.LayoutInflater
import android.view.SurfaceHolder
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.widget.ImageButton
import android.widget.TextView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.fragment.app.Fragment
import dev.jdtech.mpv.MPVLib
import kotlin.math.abs
import kotlin.math.roundToInt

/** Экран локального плеера на libmpv. */
class LocalPlayerFragment : Fragment() {

    private var surface: TextureView? = null
    @Volatile
    private var durationMs = 0.0
    private var ticker: Runnable? = null
    private var playBtn: ImageButton? = null
    private var elapsedText: TextView? = null
    private var remainingText: TextView? = null
    private var rateHoldActive = false
    private var rateHoldLatched = false
    private var rateBadge: RateHoldBadge? = null

    // MPVLib присылает свойства из своего потока. Любые TextView/View-обновления
    // должны выполняться только в main; иначе JNI abort (CalledFromWrongThread).
    private val localUiHandler = android.os.Handler(android.os.Looper.getMainLooper())
    @Volatile private var localUiQueued = false
    @Volatile private var localUiPos = 0.0
    @Volatile private var localUiDurMs = 0.0
    private var started = false
    @Volatile
    private var lastPos = 0.0
    private var pendingSeekPos = 0.0
    private var resumeAfterReattach = false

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
    private var coverOn = true
    private var muted = false
    private var localBarsHidden = false
    private var orientationSuspended = false
    private var sideAnimating = false
    private var surfaceListener: TextureView.SurfaceTextureListener? = null
    private var returningFromBackground = false
    private var localClearFaded = false
    private var localClearFadeScheduled = false
    private var surfaceW = 0
    private var surfaceH = 0
    private var rebuildingSurface = false
    private var surfaceRebuildScheduled = false
    private val localClearFadeRunnable = Runnable {
        localClearFadeScheduled = false
        if (localBarsHidden) {
            localClearFaded = true
            applyLocalBars(true)
        }
    }
    private var rateScrub = false
    private var rateScrubWasPlaying = false
    private var localPlayDirection = "forward"
    private var localRate = 1.0
    private var lastRateLogAt = 0L
    private var orientUri: String? = null
    private var orientLandscape: Boolean? = null
    private var orientAspect: Float = 0f
    private var videoAspect: Float = 0f
    private var autoplayAfterSeek = false
    private var lastSaveAt = 0L
    private var wasPlayingBeforeBackground = false
    private var pausedForBackground = false
    private var resumeAfterBackgroundRebuild = false
    private var backgroundRebuildPending = false

    override fun onCreateView(
        inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?
    ): View = inflater.inflate(R.layout.fragment_local_player, container, false)

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val uri = arguments?.getString(ARG_URI) ?: return
        val sb = view.findViewById<com.example.joywithsollor.SeekBarView>(R.id.localSeekBar)
        val sc = view.findViewById<com.example.joywithsollor.ScrubberView>(R.id.localScrubber)
        val vp = view.findViewById<com.example.joywithsollor.VideoProgressView>(R.id.localProgress)
        playBtn = view.findViewById(R.id.localPlay)
        elapsedText = view.findViewById(R.id.localElapsedTime)
        remainingText = view.findViewById(R.id.localRemainingTime)
        view.findViewById<android.view.View>(R.id.localSeekTimes)?.layoutDirection =
            android.view.View.LAYOUT_DIRECTION_LTR
        rateBadge = RateHoldBadge(requireActivity())
        val tv = view.findViewById<TextureView>(R.id.mpvSurface)
        surface = tv

        if (!initialized) {
            mpvLib = MPVLib.create(requireContext())
            mpvLib?.init()
            initialized = true
        }
        mpvLib?.setOptionString("vo", "gpu")
        mpvLib?.setOptionString("keepaspect", "yes")
        mpvLib?.setOptionString("hwdec", "no")
        mpvLib?.setOptionString("vd-lavc-threads", "4")
        mpvLib?.setOptionString("keep-open", "yes")
        mpvLib?.setOptionString("hr-seek", "yes")
        mpvLib?.setOptionString("hr-seek-framedrop", "no")
        mpvLib?.setOptionString("cache", "yes")
        mpvLib?.setOptionString("demuxer-max-bytes", "256MiB")
        mpvLib?.setOptionString("demuxer-max-back-bytes", "128MiB")
        applyCover(true)
        applyMute(false)
        mpvLib?.addObserver(object : MPVLib.EventObserver {
            override fun eventProperty(property: String) {}
            override fun eventProperty(property: String, value: Boolean) {}
            override fun eventProperty(property: String, value: String) {}
            override fun event(type: Int) {
                SLog.d("MPV", "event type=$type")
            }
            override fun eventProperty(property: String, value: Long) {
                if (property == "duration") {
                    durationMs = value * 1000.0
                    queueLocalPositionUi(lastPos, durationMs)
                    applyPendingSeek()
                }
            }
            override fun eventProperty(property: String, value: Double) {
                if (property == "time-pos" && durationMs > 0) {
                    lastPos = value
                    queueLocalPositionUi(value, durationMs)
                }
                if (property == "duration") {
                    durationMs = value * 1000.0
                    queueLocalPositionUi(lastPos, durationMs)
                    applyPendingSeek()
                }
            }
        })
        mpvLib?.observeProperty("time-pos", 5)
        mpvLib?.observeProperty("duration", 5)

        surfaceListener = object : TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(st: android.graphics.SurfaceTexture, w: Int, h: Int) {
                surfaceW = w
                surfaceH = h
                rebuildingSurface = false
                bindSurface(android.view.Surface(st))
                surfaceReady = true
                pendingUri?.let { u ->
                    pendingUri = null
                    open(u, view, resumeAfterReattach)
                    if (resumeAfterReattach) {
                        mpvLib?.setPropertyBoolean("pause", false)
                        resumeAfterReattach = false
                    }
                    pausedForBackground = false
                    return
                }
                // surface пересоздана после мультитаска/поворота: перезапускаем файл
                // и ждём duration, иначе seek сразу после loadfile теряется.
                val u = grabbedUri
                if (u != null && started) {
                    reloadCurrentSurface(u, resumeAfterReattach)
                    resumeAfterReattach = false
                    return
                }
                if (!started) {
                    started = true
                    open(uri, view)
                }
            }
            override fun onSurfaceTextureSizeChanged(st: android.graphics.SurfaceTexture, w: Int, h: Int) {
                SLog.d("MPV", "texture resized to ${w}x${h}")
                if (w == surfaceW && h == surfaceH) return
                surfaceW = w; surfaceH = h
                if (rebuildingSurface || surfaceRebuildScheduled || isHidden || orientationSuspended) return
                if (!started || grabbedUri == null) return
                surfaceRebuildScheduled = true
                view?.postDelayed({
                    surfaceRebuildScheduled = false
                    if (isAdded && !isHidden && !orientationSuspended) rebuildVideoSurface()
                }, 120L)
            }
            override fun onSurfaceTextureDestroyed(st: android.graphics.SurfaceTexture): Boolean {
                if (rebuildingSurface) {
                    runCatching { mpvLib?.detachSurface() }
                    boundSurface = null
                    surfaceReady = false
                    return true
                }
                runCatching { lastPos = mpvLib?.getPropertyDouble("time-pos") ?: lastPos }
                runCatching { resumeAfterReattach = mpvLib?.getPropertyBoolean("pause")?.not() ?: true }
                runCatching { mpvLib?.detachSurface() }
                boundSurface = null
                surfaceReady = false
                return true
            }
            override fun onSurfaceTextureUpdated(st: android.graphics.SurfaceTexture) {}
        }

        tv.surfaceTextureListener = surfaceListener
        sc.seekImmediate = true
        sc.fullTouch = true
        sc.seekDuringInertia = true
        // Локальный mpv: те же лимиты, что просили для локального скраббера.
        sc.maxForwardSec = 15f
        sc.maxBackwardSec = 5f
        sc.stopSpeedSec = 1f
        sc.dragForwardMaxSec = 15f
        sc.dragBackwardMaxSec = 5f
        sc.onSeekStart = {
            rateScrub = true
            rateScrubWasPlaying = !(mpvLib?.getPropertyBoolean("pause") ?: true)
            localPlayDirection = "forward"
            localRate = 1.0
            mpvLib?.setPropertyDouble("speed", 1.0)
            mpvLib?.setPropertyString("play-direction", "forward")
            mpvLib?.setPropertyBoolean("pause", false)
            SLog.d("MPV", "LOCAL_RATE start wasPlaying=" + rateScrubWasPlaying)
        }
        sc.onSeek = { time ->
            if (durationMs > 0) updateLocalTimeLabels(time)
            if (rateScrub) {
                val v = sc.targetVelocitySecPerSec
                val dir = if (v < -0.05) "backward" else "forward"
                val maxRate = if (dir == "backward") 5.0 else 15.0
                val rate = abs(v).coerceIn(0.1, maxRate)
                if (dir != localPlayDirection) {
                    mpvLib?.setPropertyString("play-direction", dir)
                    localPlayDirection = dir
                }
                if (abs(rate - localRate) > 0.03) {
                    mpvLib?.setPropertyDouble("speed", rate)
                    localRate = rate
                }
                val now = android.os.SystemClock.uptimeMillis()
                if (now - lastRateLogAt >= 250L) {
                    lastRateLogAt = now
                    SLog.d("MPV", "LOCAL_RATE target=" + String.format("%.2f", sc.position) +
                            " track=" + sc.targetVelocitySecPerSec.toString() +
                            " rate=" + rate + " dir=" + dir)
                }
            }
        }
        sc.onSeekEnd = {
            rateScrub = false
            mpvLib?.setPropertyDouble("speed", 1.0)
            mpvLib?.setPropertyString("play-direction", "forward")
            localRate = 1.0
            localPlayDirection = "forward"
            mpvLib?.setPropertyBoolean("pause", !rateScrubWasPlaying)
            savePosition()
            SLog.d("MPV", "LOCAL_RATE end wasPlaying=" + rateScrubWasPlaying)
        }
        sb.onSeek = { frac, up ->
            if (durationMs > 0) {
                updateLocalTimeLabels(frac * durationMs / 1000.0)
                mpvLib?.command(arrayOf("seek", (frac * durationMs / 1000.0).toString(), "absolute", "exact"))
            }
            if (up) savePosition()
        }

        listOf(R.id.localPlay, R.id.localFsPlay).forEach { id ->
            view.findViewById<ImageButton>(id)?.setOnClickListener {
                if (rateHoldLatched) {
                    endLocalRateHold()
                    return@setOnClickListener
                }
                autoplayAfterSeek = false
                val paused = mpvLib?.getPropertyBoolean("pause") ?: false
                mpvLib?.setPropertyBoolean("pause", !paused)
                render()
                savePosition()
            }
        }
        listOf(R.id.localRewind, R.id.localFsRewind).forEach { id ->
            view.findViewById<ImageButton>(id)?.setOnClickListener {
                mpvLib?.command(arrayOf("seek", "-10", "relative"))
            }
        }
        bindLocalForward(view.findViewById(R.id.localForward), view.findViewById(R.id.localPlay))
        bindLocalForward(view.findViewById(R.id.localFsForward), view.findViewById(R.id.localFsPlay))
        view.findViewById<ImageButton>(R.id.scrubberSideButton)?.setOnClickListener {
            val prefs = requireContext().getSharedPreferences("browser", 0)
            val left = !prefs.getBoolean("barsOnLeft", false)
            prefs.edit().putBoolean("barsOnLeft", left).apply()
            if (resources.configuration.orientation ==
                android.content.res.Configuration.ORIENTATION_LANDSCAPE) {
                animateLocalBarsToSide(left)
            } else {
                applyBarsOrientation()
            }
        }
        view.findViewById<ImageButton>(R.id.addTabButton)?.setOnClickListener {
            (activity as? MainActivity)?.createNewTab()
        }
        listOf(R.id.localCover, R.id.localFsCover).forEach { id ->
            view.findViewById<ImageButton>(id)?.setOnClickListener {
                applyCover(!coverOn)
            }
        }
        listOf(R.id.localMute, R.id.localFsMute).forEach { id ->
            view.findViewById<ImageButton>(id)?.setOnClickListener {
                applyMute(!muted)
            }
        }
        view.findViewById<ImageButton>(R.id.barsToggleButton)?.setOnClickListener {
            applyLocalBars(true)
        }
        view.findViewById<ImageButton>(R.id.localBarsRestoreButton)?.setOnClickListener {
            applyLocalBars(false)
        }
        view.findViewById<ImageButton>(R.id.backButton).setOnClickListener {
            savePosition(commit = true)
            runCatching { mpvLib?.command(arrayOf("stop")) }
            suspendOrientationForExit()
            leaveLocalFullscreen()
            (activity as? MainActivity)?.backFromLocal()
        }
        view.findViewById<ImageButton>(R.id.localFilesButton).setOnClickListener {
            pickLocal.launch(arrayOf("video/*"))
        }
        view.findViewById<ImageButton>(R.id.tabsButton).setOnClickListener {
            (activity as? MainActivity)?.openTabs()
        }
        bindZoom(view.findViewById(R.id.localZoom))
        bindZoom(view.findViewById(R.id.localFsZoom))

        view.findViewById<View>(R.id.mpvSurface)?.setOnClickListener { revealLocalClear() }
        listOf(R.id.localPlay, R.id.localRewind,
            R.id.localCover, R.id.localMute,
            R.id.localFsPlay, R.id.localFsRewind,
            R.id.localFsCover, R.id.localFsMute,
            R.id.scrubberSideButton, R.id.backButton, R.id.addTabButton,
            R.id.tabsButton, R.id.localFilesButton,
            R.id.localScrubber, R.id.localSeekBar).forEach { id ->
            bindRevealTouch(view.findViewById(id))
        }
        ticker = object : Runnable {
            override fun run() {
                render()
                val now = android.os.SystemClock.elapsedRealtime()
                if (started && now - lastSaveAt >= 2000L) {
                    lastSaveAt = now
                    savePosition()
                }
                view.postDelayed(this, 100L)
            }
        }
        view.postDelayed(ticker!!, 100L)
        render()
        view.findViewById<android.view.View>(R.id.localVideoArea)?.addOnLayoutChangeListener {
            _, l, t, r, b, ol, ot, or, ob ->
            if (r - l != or - ol || b - t != ob - ot) applyVideoAspectLayout()
        }
        applyBarsOrientation()
        applyLocalBars(false)
        applyLocalFullscreen(grabbedUri ?: uri)
        view.viewTreeObserver.addOnWindowFocusChangeListener { hasFocus ->
            if (hasFocus && !isHidden && view?.isShown == true)
                applyLocalFullscreen(grabbedUri ?: arguments?.getString(ARG_URI))
        }
    }

    /** Повторное открытие файла в уже существующем экране (без пересоздания). */
    fun openUri(uri: android.net.Uri) { openUri(uri, false) }

    /** autoplay=false — только показать кадр, без запуска звука. */
    fun openUri(uri: android.net.Uri, autoplay: Boolean) {
        val v = view ?: return
        savePosition(commit = true)
        grabbedUri = uri.toString()
        arguments?.putString(ARG_URI, uri.toString())
        orientationSuspended = false
        pausedForBackground = false
        applyCover(true)
        applyLocalFullscreen(uri.toString())
        open(uri.toString(), v, autoplay)
        v.postDelayed({
            if (isAdded) {
                applyBarsOrientation()
                applyLocalBars(localBarsHidden)
            }
        }, 220L)
    }

    private fun open(uri: String, view: View, autoplay: Boolean = false) {
        if (!surfaceReady) { pendingUri = uri; return }
        grabbedUri = uri
        durationMs = 0.0
        pendingSeekPos = 0.0
        autoplayAfterSeek = false
        updateLocalTimeLabels(0.0)
        videoAspect = 0f
        videoIsLandscape(uri)
        view.post { applyVideoAspectLayout() }
        // mpv не может читать content:// и /proc/self/fd — копируем во временный файл
        // Оставляем в кэше только текущий файл: иначе копии копятся гигабайтами
        runCatching {
            requireContext().cacheDir.listFiles()?.forEach { f ->
                if (f.name.startsWith("mpv_") && f.name.endsWith(".mp4")) f.delete()
            }
        }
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
        mpvLib?.command(arrayOf("stop"))
        mpvLib?.command(arrayOf("loadfile", path))
        mpvLib?.setPropertyBoolean("pause", true)
        val prefs = requireContext().getSharedPreferences("local_player", 0)
        val saved = prefs.getLong("pos_" + uri, 0L)
        if (saved > 0) {
            pendingSeekPos = saved / 1000.0
            lastPos = pendingSeekPos
        }
        autoplayAfterSeek = autoplay || prefs.getBoolean("playing_" + uri, false)
        if (autoplayAfterSeek && pendingSeekPos <= 0.0) {
            mpvLib?.setPropertyBoolean("pause", false)
            autoplayAfterSeek = false
        }
    }


    /** Сохраняет позицию и play/pause для конкретного файла. */
    private fun savePosition(commit: Boolean = false) {
        val u = grabbedUri ?: arguments?.getString(ARG_URI) ?: return
        if (!started) return
        val pos = runCatching { mpvLib?.getPropertyDouble("time-pos") }.getOrNull() ?: return
        if (!pos.isFinite() || pos < 0.0) return
        lastPos = pos
        val playing = if (pausedForBackground) {
            wasPlayingBeforeBackground
        } else {
            runCatching {
                mpvLib?.getPropertyBoolean("pause")?.not() ?: false
            }.getOrDefault(false)
        }
        val e = requireContext().getSharedPreferences("local_player", 0).edit()
            .putLong("pos_" + u, (pos * 1000.0).toLong())
            .putBoolean("playing_" + u, playing)
        if (commit) e.commit() else e.apply()
    }

    /** COVER: заполняет область с обрезкой; FIT: показывает кадр целиком. */
    private fun applyVideoAspectLayout() {
        if (!isAdded) return
        val v = view ?: return
        val area = v.findViewById<android.widget.FrameLayout>(R.id.localVideoArea) ?: return
        val surf = surface ?: return
        val aw = area.width
        val ah = area.height
        val aspect = videoAspect
        if (aw <= 0 || ah <= 0 || aspect <= 0f) return
        val viewAspect = aw.toFloat() / ah.toFloat()
        var w: Int
        var h: Int
        if (coverOn) {
            if (aspect > viewAspect) { h = ah; w = (ah * aspect).roundToInt() }
            else { w = aw; h = (aw / aspect).roundToInt() }
        } else {
            if (aspect > viewAspect) { w = aw; h = (aw / aspect).roundToInt() }
            else { h = ah; w = (ah * aspect).roundToInt() }
        }
        w = w.coerceAtLeast(1); h = h.coerceAtLeast(1)
        val lp = surf.layoutParams as? android.widget.FrameLayout.LayoutParams
            ?: android.widget.FrameLayout.LayoutParams(w, h)
        if (lp.width == w && lp.height == h &&
            lp.gravity == (android.view.Gravity.CENTER)) return
        lp.width = w; lp.height = h
        lp.gravity = android.view.Gravity.CENTER
        surf.layoutParams = lp
    }

    private fun applyCover(on: Boolean) {
        coverOn = on
        // Раньше cover делался через panscan. Теперь пропорции задаёт сам TextureView,
        // а panscan оставляем выключенным, чтобы mpv не растягивал и не обрезал повторно.
        mpvLib?.setPropertyDouble("panscan", 0.0)
        applyVideoAspectLayout()
        listOf(R.id.localCover, R.id.localFsCover).forEach { id ->
            view?.findViewById<ImageButton>(id)?.setImageResource(
                if (on) R.drawable.ic_cover_on_24px else R.drawable.ic_cover_off_24px
            )
        }
    }

    private fun applyMute(on: Boolean) {
        muted = on
        mpvLib?.setPropertyBoolean("mute", on)
        listOf(R.id.localMute, R.id.localFsMute).forEach { id ->
            view?.findViewById<ImageButton>(id)?.setImageResource(
                if (on) R.drawable.ic_volume_off_24px else R.drawable.ic_volume_up_24px
            )
        }
    }

    /** Clear view локального плеера: как в веб-версии — restore-точка и мягкие оверлеи. */
    private fun applyLocalBars(hidden: Boolean) {
        val wasHidden = localBarsHidden
        localBarsHidden = hidden
        val v = view ?: return
        val land = resources.configuration.orientation ==
            android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val control = v.findViewById<android.widget.LinearLayout>(R.id.localControlBar)
        val fsControl = v.findViewById<android.widget.LinearLayout>(R.id.localFsControlBar)
        val fsScrim = v.findViewById<android.view.View>(R.id.localFsScrim)
        val nav = v.findViewById<android.widget.LinearLayout>(R.id.localNavBar)
        val restore = v.findViewById<ImageButton>(R.id.localBarsRestoreButton)
        val scrubber = v.findViewById<android.view.View>(R.id.localScrubber)
        val seek = v.findViewById<android.view.View>(R.id.localSeekBar)
        val progress = v.findViewById<android.view.View>(R.id.localProgress)
        if (!hidden) {
            localClearFaded = false
            localClearFadeScheduled = false
            v.removeCallbacks(localClearFadeRunnable)
        } else if (!wasHidden) {
            localClearFaded = false
            localClearFadeScheduled = false
            v.removeCallbacks(localClearFadeRunnable)
        }
        nav?.visibility = if (hidden) android.view.View.GONE else android.view.View.VISIBLE
        control?.visibility = if (!hidden) android.view.View.VISIBLE else android.view.View.GONE
        fsControl?.visibility = if (hidden && land) android.view.View.VISIBLE else android.view.View.GONE
        fsScrim?.visibility = if (hidden && land) android.view.View.VISIBLE else android.view.View.GONE
        restore?.visibility = if (hidden) android.view.View.VISIBLE else android.view.View.GONE
        applyLocalOverlayAlpha(animate = true)
        restore?.alpha = 1f
        if (!land) control?.gravity = android.view.Gravity.TOP
        val sideLeft = requireContext().getSharedPreferences("browser", 0)
            .getBoolean("barsOnLeft", false)
        val d = resources.displayMetrics.density
        // Скроллбар/скраббер: в clearview сдвигаем от оверлейного бара.
        (scrubber?.layoutParams as? android.widget.FrameLayout.LayoutParams)?.let { lp ->
            lp.width = (160 * d).toInt()
            lp.height = android.view.ViewGroup.LayoutParams.MATCH_PARENT
            lp.gravity = (if (sideLeft) android.view.Gravity.LEFT else android.view.Gravity.RIGHT) or
                android.view.Gravity.TOP
            val off = if (hidden) (60 * d).toInt() else 0
            lp.leftMargin = if (sideLeft) off else 0
            lp.rightMargin = if (sideLeft) 0 else off
            scrubber.layoutParams = lp
        }
        // Горизонтальный прогресс: в clearview держим его вне оверлейного бара.
        (seek?.layoutParams as? android.widget.FrameLayout.LayoutParams)?.let { lp ->
            val near = (60 * d).toInt()
            val far = ((if (hidden) 152 else 96) * d).toInt()
            lp.width = android.view.ViewGroup.LayoutParams.MATCH_PARENT
            lp.height = (48 * d).toInt()
            lp.gravity = android.view.Gravity.START or android.view.Gravity.BOTTOM
            lp.leftMargin = if (sideLeft) far else near
            lp.rightMargin = if (sideLeft) near else far
            lp.bottomMargin = (36 * d).toInt()
            seek.layoutParams = lp
        }
        (v.findViewById<android.view.View>(R.id.localSeekTimes)?.layoutParams
            as? android.widget.FrameLayout.LayoutParams)?.let { lp ->
            val near = (60 * d).toInt()
            val far = ((if (hidden) 152 else 96) * d).toInt()
            lp.width = android.view.ViewGroup.LayoutParams.MATCH_PARENT
            lp.height = (18 * d).toInt()
            lp.gravity = android.view.Gravity.START or android.view.Gravity.BOTTOM
            lp.leftMargin = if (sideLeft) far else near
            lp.rightMargin = if (sideLeft) near else far
            lp.bottomMargin = (8 * d).toInt()
            v.findViewById<android.view.View>(R.id.localSeekTimes)?.layoutParams = lp
        }
        // Градиентная подложка clearview-контролбара.
        fsScrim?.let { sc ->
            val lp = sc.layoutParams as? android.widget.FrameLayout.LayoutParams
            if (lp != null) {
                lp.gravity = (if (sideLeft) android.view.Gravity.LEFT else android.view.Gravity.RIGHT) or
                    android.view.Gravity.TOP
                lp.width = (280 * d).toInt()
                lp.height = android.view.ViewGroup.LayoutParams.MATCH_PARENT
                lp.leftMargin = 0
                lp.rightMargin = 0
                sc.layoutParams = lp
            }
            val colors = if (sideLeft)
                intArrayOf(0x80000000.toInt(), 0x00000000)
            else
                intArrayOf(0x00000000, 0x80000000.toInt())
            sc.background = android.graphics.drawable.GradientDrawable(
                android.graphics.drawable.GradientDrawable.Orientation.LEFT_RIGHT, colors
            )
        }
        // overlay control bar: только landscape-clear-view, как fsControlBar в вебе
        fsControl?.let { bar ->
            val lp = bar.layoutParams as? android.widget.FrameLayout.LayoutParams
            if (lp != null) {
                val left = requireContext().getSharedPreferences("browser", 0)
                    .getBoolean("barsOnLeft", false)
                lp.gravity = (if (left) android.view.Gravity.LEFT else android.view.Gravity.RIGHT) or
                    android.view.Gravity.TOP
                lp.width = (64 * resources.displayMetrics.density).toInt()
                lp.height = android.view.ViewGroup.LayoutParams.MATCH_PARENT
                lp.leftMargin = 0
                lp.rightMargin = 0
                bar.layoutParams = lp
            }
        }
        // restore-точка: в портрете снизу по центру, в landscape — у стороны скраббера
        restore?.let { btn ->
            val lp = btn.layoutParams as? android.widget.FrameLayout.LayoutParams
            if (lp != null) {
                val left = requireContext().getSharedPreferences("browser", 0)
                    .getBoolean("barsOnLeft", false)
                val d = resources.displayMetrics.density
                if (land) {
                    lp.gravity = android.view.Gravity.BOTTOM or
                        (if (left) android.view.Gravity.LEFT else android.view.Gravity.RIGHT)
                    lp.bottomMargin = (8 * d).toInt()
                    lp.leftMargin = (4 * d).toInt()
                    lp.rightMargin = (4 * d).toInt()
                } else {
                    lp.gravity = android.view.Gravity.BOTTOM or android.view.Gravity.CENTER_HORIZONTAL
                    lp.bottomMargin = (16 * d).toInt()
                    lp.leftMargin = 0
                    lp.rightMargin = 0
                }
                btn.layoutParams = lp
            }
        }
        if (hidden && !localClearFaded) scheduleLocalClearFade()
        if (hidden) restore?.bringToFront()
    }

    /** Плавно гасит/возвращает все локальные оверлеи. */
    private fun applyLocalOverlayAlpha(animate: Boolean) {
        val v = view ?: return
        val target = if (localBarsHidden && localClearFaded) 0.15f else 1f
        listOfNotNull(
            v.findViewById<android.view.View>(R.id.localControlBar),
            v.findViewById<android.view.View>(R.id.localFsControlBar),
            v.findViewById<android.view.View>(R.id.localFsScrim),
            v.findViewById<android.view.View>(R.id.localScrubber),
            v.findViewById<android.view.View>(R.id.localSeekBar),
            v.findViewById<android.view.View>(R.id.localSeekTimes),
            v.findViewById<android.view.View>(R.id.localProgress)
        ).forEach { view ->
            if (animate) {
                view.animate().alpha(target).setDuration(350L)
                    .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
            } else {
                view.alpha = target
            }
        }
    }

    /** Тап по видео/кнопкам в clearview возвращает оверлеи не меняя режим. */
    private fun revealLocalClear() {
        if (!localBarsHidden || !localClearFaded) return
        localClearFaded = false
        localClearFadeScheduled = false
        view?.removeCallbacks(localClearFadeRunnable)
        applyLocalBars(true)
    }

    private fun bindRevealTouch(v: android.view.View?) {
        v?.setOnTouchListener { _, ev ->
            if (ev.actionMasked == android.view.MotionEvent.ACTION_DOWN) revealLocalClear()
            false
        }
    }

    private fun scheduleLocalClearFade() {
        if (localClearFadeScheduled || !localBarsHidden) return
        val playing = !(mpvLib?.getPropertyBoolean("pause") ?: true)
        if (!playing) return
        localClearFadeScheduled = true
        view?.postDelayed(localClearFadeRunnable, 3000L)
    }

    private fun applyBarMetrics(land: Boolean) {
        val v = view ?: return
        val d = resources.displayMetrics.density
        val cb = v.findViewById<android.widget.LinearLayout>(R.id.localControlBar) ?: return
        val nb = v.findViewById<android.widget.LinearLayout>(R.id.localNavBar) ?: return
        // control bar: размеры/отступы как у веб-контролбара
        if (land) {
            cb.setPadding((4 * d).toInt(), (8 * d).toInt(), (4 * d).toInt(), 0)
            cb.gravity = android.view.Gravity.TOP or android.view.Gravity.CENTER_HORIZONTAL
            val buttons = (0 until cb.childCount).map { cb.getChildAt(it) }
            buttons.forEachIndexed { i, child ->
                val lp = child.layoutParams as? android.widget.LinearLayout.LayoutParams ?: return@forEachIndexed
                lp.marginEnd = 0
                lp.bottomMargin = if (i == buttons.lastIndex) 0 else (4 * d).toInt()
                child.layoutParams = lp
            }
        } else {
            cb.setPadding((16 * d).toInt(), 0, (16 * d).toInt(), 0)
            cb.gravity = android.view.Gravity.TOP
            (0 until cb.childCount).forEach { i ->
                val child = cb.getChildAt(i)
                val lp = child.layoutParams as? android.widget.LinearLayout.LayoutParams ?: return@forEach
                lp.marginEnd = 0
                lp.bottomMargin = 0
                child.layoutParams = lp
            }
        }
        // nav bar: тот же порядок и те же отступы, что в вебе
        if (land) {
            nb.setPadding((4 * d).toInt(), (8 * d).toInt(), (4 * d).toInt(), (8 * d).toInt())
            nb.gravity = android.view.Gravity.TOP or android.view.Gravity.CENTER_HORIZONTAL
        } else {
            nb.setPadding((4 * d).toInt(), 0, (4 * d).toInt(), 0)
            nb.gravity = android.view.Gravity.CENTER_VERTICAL
        }
        val spacer = v.findViewById<android.view.View>(R.id.localNavSpacer)
        val slp = spacer?.layoutParams as? android.widget.LinearLayout.LayoutParams
        if (slp != null) {
            if (land) { slp.width = 1; slp.height = 0; slp.weight = 1f }
            else { slp.width = 0; slp.height = 1; slp.weight = 1f }
            spacer.layoutParams = slp
        }
        listOf(R.id.scrubberSideButton, R.id.backButton, R.id.addTabButton,
            R.id.tabsButton, R.id.localFilesButton, R.id.barsToggleButton).forEach { id ->
            val b = v.findViewById<ImageButton>(id) ?: return@forEach
            val lp = b.layoutParams as? android.widget.LinearLayout.LayoutParams ?: return@forEach
            if (land) {
                lp.bottomMargin = if (id == R.id.barsToggleButton) 0 else (4 * d).toInt()
                lp.marginEnd = 0
            } else {
                lp.bottomMargin = 0
                lp.marginEnd = 0
            }
            b.layoutParams = lp
        }
    }

    /** Как в веб-версии: бары уезжают за край и выезжают с новой стороны. */
    private fun animateLocalBarsToSide(newSideLeft: Boolean) {
        val v = view ?: return
        val root = v as? android.widget.LinearLayout ?: return
        val cb = v.findViewById<android.widget.LinearLayout>(R.id.localControlBar) ?: return
        val nb = v.findViewById<android.widget.LinearLayout>(R.id.localNavBar) ?: return
        val area = v.findViewById<android.view.View>(R.id.localVideoArea) ?: return
        if (sideAnimating) return
        sideAnimating = true
        val barsOnLeftNow = root.layoutDirection == android.view.View.LAYOUT_DIRECTION_RTL
        val distance = (cb.width.takeIf { it > 0 } ?: (64 * resources.displayMetrics.density).toInt()).toFloat()
        val oldAreaX = area.x
        listOf(cb, nb).forEach { bar ->
            bar.animate().translationX(if (barsOnLeftNow) -distance else distance)
                .alpha(0f).setDuration(150L).start()
        }
        root.postDelayed({
            applyBarsOrientation()
            val vto = root.viewTreeObserver
            vto.addOnPreDrawListener(object : android.view.ViewTreeObserver.OnPreDrawListener {
                override fun onPreDraw(): Boolean {
                    vto.removeOnPreDrawListener(this)
                    val shift = oldAreaX - area.x
                    if (shift != 0f) {
                        area.translationX = shift
                        area.animate().translationX(0f).setDuration(260L)
                            .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                    }
                    return true
                }
            })
            root.post {
                val nowLeft = root.layoutDirection == android.view.View.LAYOUT_DIRECTION_RTL
                listOf(cb, nb).forEach { bar ->
                    bar.translationX = if (nowLeft) -distance else distance
                    bar.alpha = 0f
                    bar.animate().translationX(0f).alpha(1f).setDuration(200L).start()
                }
                root.postDelayed({
                    cb.translationX = 0f
                    nb.translationX = 0f
                    area.translationX = 0f
                    sideAnimating = false
                    applyBarsOrientation()
                }, 240L)
            }
        }, 160L)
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
        applyBarMetrics(land)
        applyLocalBars(localBarsHidden)
        root.requestLayout()
    }

    /** Пересоздаёт вью, чтобы TextureView получила новый размер после поворота. */
    private fun reattachForSize() {
        if (!isAdded) return
        val uri = grabbedUri ?: arguments?.getString(ARG_URI) ?: return
        resumeAfterReattach = (mpvLib?.getPropertyBoolean("pause") ?: true) == false
        runCatching { lastPos = mpvLib?.getPropertyDouble("time-pos") ?: lastPos }
        requireContext().getSharedPreferences("local_player", 0).edit()
            .putLong("pos_" + uri, (lastPos * 1000).toLong()).apply()
        runCatching { mpvLib?.command(arrayOf("stop")) }
        requireContext().getSharedPreferences("local_player", 0).edit()
            .putLong("pos_" + uri, (lastPos * 1000).toLong()).apply()
        activity?.recreate()
    }

    private fun reloadCurrentSurface(uri: String, resume: Boolean) {
        durationMs = 0.0
        pendingSeekPos = lastPos
        autoplayAfterSeek = resume
        runCatching { mpvLib?.command(arrayOf("stop")) }
        runCatching { mpvLib?.command(arrayOf("loadfile", uri)) }
        mpvLib?.setPropertyBoolean("pause", true)
        view?.postDelayed({
            if (!isAdded) return@postDelayed
            if (durationMs <= 0.0) {
                val d = runCatching { mpvLib?.getPropertyDouble("duration") }.getOrNull() ?: 0.0
                if (d > 0.0) durationMs = d * 1000.0
            }
            if (pendingSeekPos > 0.0 && durationMs > 0.0) {
                applyPendingSeek()
            } else if (autoplayAfterSeek) {
                autoplayAfterSeek = false
                mpvLib?.setPropertyBoolean("pause", false)
            }
            pausedForBackground = false
        }, 450L)
    }

    /** Полностью пересоздаёт TextureView: после возврата из мультитаска поверхность может быть мёртвой. */
    private fun rebuildVideoSurface() {
        if (!isAdded) return
        backgroundRebuildPending = false
        rebuildingSurface = true
        val v = view ?: return
        val area = v.findViewById<android.widget.FrameLayout>(R.id.localVideoArea) ?: return
        val old = v.findViewById<TextureView>(R.id.mpvSurface)
        val u = grabbedUri ?: arguments?.getString(ARG_URI) ?: return
        runCatching { lastPos = mpvLib?.getPropertyDouble("time-pos") ?: lastPos }
        if (resumeAfterBackgroundRebuild) {
            resumeAfterReattach = true
            resumeAfterBackgroundRebuild = false
        } else {
            runCatching { resumeAfterReattach = mpvLib?.getPropertyBoolean("pause")?.not() ?: false }
        }
        savePosition(commit = true)
        old?.surfaceTextureListener = null
        runCatching { mpvLib?.command(arrayOf("stop")) }
        runCatching { mpvLib?.detachSurface() }
        boundSurface = null
        surfaceReady = false
        if (old != null) area.removeView(old)
        val fresh = TextureView(requireContext()).apply {
            id = R.id.mpvSurface
            layoutParams = android.widget.FrameLayout.LayoutParams(
                android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                android.view.ViewGroup.LayoutParams.MATCH_PARENT)
            surfaceTextureListener = surfaceListener
            setOnClickListener { revealLocalClear() }
        }
        area.addView(fresh, 0)
        surface = fresh
        applyVideoAspectLayout()
        started = true
        SLog.d("MPV", "surface rebuilt")
    }

    /** После смены ориентации mpv теряет размер поверхности — перезапускаем файл. */
    private fun reloadForNewSurfaceSize() {
        val u = grabbedUri ?: return
        runCatching { lastPos = mpvLib?.getPropertyDouble("time-pos") ?: lastPos }
        runCatching { mpvLib?.command(arrayOf("stop")) }
        val tv = view?.findViewById<TextureView>(R.id.mpvSurface)
        val st = tv?.surfaceTexture
        if (st != null) bindSurface(android.view.Surface(st))
        pendingSeekPos = lastPos
        mpvLib?.command(arrayOf("loadfile", u))
        mpvLib?.setPropertyBoolean("pause", true)
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        if (isHidden) return
        // SurfaceView нужно пересоздать под новый размер, иначе видео остаётся маленьким
        view?.post {
            if (!isAdded) return@post
            val tv2 = view?.findViewById<TextureView>(R.id.mpvSurface)
            tv2?.requestLayout()
            applyBarsOrientation()
            applyLocalBars(localBarsHidden)
            applyLocalFullscreen(grabbedUri ?: arguments?.getString(ARG_URI))
            val st = tv2?.surfaceTexture
            if (st != null) {
                runCatching { bindSurface(android.view.Surface(st)) }
            }
        }
    }

    override fun onHiddenChanged(hidden: Boolean) {
        super.onHiddenChanged(hidden)
        if (hidden) {
            savePosition(commit = true)
            return
        }
        view?.post {
            if (isAdded && !isHidden) {
                applyBarsOrientation()
                applyLocalBars(localBarsHidden)
                applyLocalFullscreen(grabbedUri ?: arguments?.getString(ARG_URI))
            }
        }
        // после смены ориентации/показа вкладки раскладка должна догнать конфиг
        view?.postDelayed({
            if (isAdded && !isHidden) {
                applyBarsOrientation()
                applyLocalBars(localBarsHidden)
            }
        }, 180L)
    }

    override fun onPause() {
        savePosition(commit = true)
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        val currentUri = grabbedUri ?: arguments?.getString(ARG_URI)
        if (!isHidden && currentUri != null && pausedForBackground && !backgroundRebuildPending) {
            backgroundRebuildPending = true
            returningFromBackground = false
            resumeAfterBackgroundRebuild = wasPlayingBeforeBackground
            view?.post { rebuildVideoSurface() }
        }
        if (isHidden) return
        view?.post {
            if (!isHidden && view?.isShown == true)
                applyLocalFullscreen(grabbedUri ?: arguments?.getString(ARG_URI))
        }
    }

    override fun onStop() {
        if (rateHoldActive || rateHoldLatched) {
            rateHoldActive = false
            rateHoldLatched = false
            runCatching { mpvLib?.setPropertyDouble("speed", 1.0) }
            rateBadge?.hide()
        }
        savePosition(commit = true)
        if (!isHidden && started) {
            wasPlayingBeforeBackground = runCatching {
                mpvLib?.getPropertyBoolean("pause")?.not() ?: false
            }.getOrDefault(false)
            runCatching { mpvLib?.setPropertyBoolean("pause", true) }
            pausedForBackground = true
        }
        super.onStop()
        returningFromBackground = true
    }

    override fun onStart() {
        super.onStart()
        if (pausedForBackground || returningFromBackground) return
        view?.postDelayed({ ensureVideoOutput() }, 500L)
        // возвращаемся на экран: перепривязываем поверхность, иначе видео чёрное
        val v = view ?: return
        val tv = v.findViewById<TextureView>(R.id.mpvSurface) ?: return
        val st = tv.surfaceTexture
        if (st != null) {
            bindSurface(android.view.Surface(st))
            runCatching { mpvLib?.setPropertyBoolean("pause", false) }
        }
    }


    /** Полный перезапуск mpv под новую поверхность (после переключения вкладок). */
    private fun restartMpv(surface: android.view.Surface, uri: String) {
        SLog.d("MPV", "restart for new surface")
        runCatching { mpvLib?.command(arrayOf("stop")) }
        runCatching { mpvLib?.detachSurface() }
        runCatching { mpvLib?.destroy() }
        mpvLib = MPVLib.create(requireContext())
        mpvLib?.setOptionString("vo", "gpu")
        mpvLib?.setOptionString("hwdec", "no")
        mpvLib?.setOptionString("vd-lavc-threads", "4")
        mpvLib?.setOptionString("keep-open", "yes")
        mpvLib?.setOptionString("hr-seek", "yes")
        mpvLib?.setOptionString("hr-seek-framedrop", "no")
        mpvLib?.setOptionString("cache", "yes")
        mpvLib?.setOptionString("demuxer-max-bytes", "256MiB")
        mpvLib?.init()
        runCatching { mpvLib?.attachSurface(surface) }
        boundSurface = surface
        mpvLib?.command(arrayOf("loadfile", uri))

        mpvLib?.setPropertyBoolean("pause", true)
    }

    private fun bindSurface(surface: android.view.Surface) {
        if (surface === boundSurface) return
        // пересоздание mpv на лету давало нативные краши — не используем
        runCatching { mpvLib?.detachSurface() }
        runCatching { mpvLib?.attachSurface(surface) }
        runCatching { mpvLib?.command(arrayOf("set", "vo", "gpu")) }
        boundSurface = surface
        SLog.d("MPV", "bind surface valid=${surface.isValid}")
    }

    /** Если видео не выводится (vo мёртв после смены поверхности) — перезапускаем файл. */
    private fun ensureVideoOutput() {
        val u = grabbedUri ?: return
        val vo = runCatching { mpvLib?.getPropertyBoolean("vo-configured") }.getOrNull()
        if (vo == true) return
        SLog.d("MPV", "vo lost -> reload file")
        runCatching { mpvLib?.command(arrayOf("stop")) }
        val tv2 = view?.findViewById<TextureView>(R.id.mpvSurface)
        val surf = tv2?.surfaceTexture?.let { android.view.Surface(it) }
        if (surf != null && surf.isValid) bindSurface(surf)
        mpvLib?.command(arrayOf("loadfile", u))
        if (lastPos > 0) {
            mpvLib?.command(arrayOf("seek", (lastPos / 1000.0).toString(), "absolute", "exact"))
        }
        mpvLib?.setPropertyBoolean("pause", false)
    }

    /** Передаёт обновление позиции в main-поток (коалесцируя частые события mpv). */
    private fun queueLocalPositionUi(position: Double, durationMsValue: Double) {
        localUiPos = position
        localUiDurMs = durationMsValue
        if (localUiQueued) return
        localUiQueued = true
        localUiHandler.post {
            localUiQueued = false
            if (!isAdded) return@post
            applyLocalPositionUi(localUiPos, localUiDurMs)
        }
    }

    private fun applyLocalPositionUi(position: Double, durationMsValue: Double) {
        if (!isAdded) return
        val v = view ?: return
        val durSec = durationMsValue.coerceAtLeast(0.0) / 1000.0
        val pos = if (durSec > 0.0) position.coerceIn(0.0, durSec) else 0.0
        updateLocalTimeLabels(pos, durSec)
        if (durSec <= 0.0) return
        val frac = (pos / durSec).coerceIn(0.0, 1.0)
        v.findViewById<VideoProgressView>(R.id.localProgress)?.progress = frac
        v.findViewById<SeekBarView>(R.id.localSeekBar)?.progress = frac
        val sc = v.findViewById<ScrubberView>(R.id.localScrubber) ?: return
        if (!sc.isInteracting) {
            sc.duration = durSec
            sc.onPlayerPosition(pos)
        }
    }

    private fun updateLocalTimeLabels(position: Double, durationSec: Double = durationMs / 1000.0) {
        val dur = durationSec
        val pos = if (dur > 0.0) position.coerceIn(0.0, dur) else 0.0
        elapsedText?.text = TimeFormat.format(pos)
        remainingText?.text = if (dur > 0.0) "-" + TimeFormat.format(dur - pos) else "-0:00"
    }

    private fun bindLocalForward(button: ImageButton?, play: ImageButton?) {
        button ?: return
        button.setOnClickListener {
            mpvLib?.command(arrayOf("seek", "30", "relative"))
        }
        button.setOnLongClickListener {
            if (rateHoldActive) return@setOnLongClickListener true
            rateHoldActive = true
            rateHoldLatched = false
            // x2 и без изменения mute: звук не глушим
            mpvLib?.setPropertyDouble("speed", 2.0)
            mpvLib?.setPropertyBoolean("pause", false)
            rateBadge?.show(play) { if (rateHoldActive && rateHoldLatched) endLocalRateHold() }
            true
        }
        button.setOnTouchListener { v, ev ->
            if (ev.actionMasked == android.view.MotionEvent.ACTION_DOWN) revealLocalClear()
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_UP -> {
                    if (rateHoldActive && !rateHoldLatched) {
                        val inside = ev.x >= 0f && ev.y >= 0f &&
                            ev.x <= v.width && ev.y <= v.height
                        if (inside) endLocalRateHold()
                        else {
                            rateHoldLatched = true
                            SLog.d("MPV", "LOCAL_RATE latch")
                        }
                    }
                }
                android.view.MotionEvent.ACTION_CANCEL -> {
                    if (rateHoldActive && !rateHoldLatched) endLocalRateHold()
                }
            }
            false
        }
    }

    private fun endLocalRateHold() {
        if (!rateHoldActive && !rateHoldLatched) return
        rateHoldActive = false
        rateHoldLatched = false
        runCatching { mpvLib?.setPropertyDouble("speed", 1.0) }
        rateBadge?.hide()
    }

    private fun bindZoom(btn: ImageButton?) {
        var zx = 0f
        var zy = 0f
        btn?.setOnTouchListener { _, ev ->
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    revealLocalClear()
                    zx = ev.rawX; zy = ev.rawY
                    surface?.animate()?.scaleX(1.5f)?.scaleY(1.5f)?.setDuration(250L)?.start()
                    true
                }
                android.view.MotionEvent.ACTION_MOVE -> {
                    surface?.let { sv ->
                        sv.translationX = (zx - ev.rawX).coerceIn(-sv.width * 0.2f, sv.width * 0.2f)
                        sv.translationY = (zy - ev.rawY).coerceIn(-sv.height * 0.25f, sv.height * 0.25f)
                    }
                    true
                }
                else -> {
                    surface?.animate()?.scaleX(1f)?.scaleY(1f)?.translationX(0f)?.translationY(0f)
                        ?.setDuration(250L)?.start()
                    true
                }
            }
        }
    }

    private fun render() {
        val paused = mpvLib?.getPropertyBoolean("pause") ?: false
        listOf(R.id.localPlay, R.id.localFsPlay).forEach { id ->
            view?.findViewById<ImageButton>(id)?.setImageResource(
                if (paused) R.drawable.ic_play_arrow_24px else R.drawable.ic_pause_24px
            )
        }
        if (localBarsHidden && !localClearFaded) scheduleLocalClearFade()
    }

    /** На время выхода/открытия табов локальный экран не должен возвращать landscape. */
    fun suspendOrientationForExit() { orientationSuspended = true }
    fun resumeOrientation() { orientationSuspended = false }

    /** Локальное видео всегда открывается в fullscreen; ориентация — по метаданным файла. */
    private fun applyLocalFullscreen(uriString: String?) {
        if (orientationSuspended) return
        val act = activity ?: return
        WindowCompat.setDecorFitsSystemWindows(act.window, false)
        val c = WindowCompat.getInsetsController(act.window, act.window.decorView)
        c.hide(WindowInsetsCompat.Type.systemBars())
        c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        // legacy fallback: на части прошивок и после file-picker бар остаётся видимым
        act.window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
        val land = videoIsLandscape(uriString)
        if (land != null) {
            val desired = if (land)
                ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            else ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            // onResume/onHiddenChanged/focusChange/onConfigurationChanged вызывают нас
            // по несколько раз. Повторный requestedOrientation не нужен: он только
            // плодит лишние LOCAL_ORIENT и может дёргать конфигурацию.
            if (act.requestedOrientation != desired) {
                act.requestedOrientation = desired
                SLog.d("MPV", "LOCAL_ORIENT land=" + land + " uri=" + uriString)
            }
        }
    }

    /** Возврат в браузер: снова портрет и системные бары. */
    fun leaveLocalFullscreen() {
        val act = activity ?: return
        val v = view
        fun restore() {
            val a = activity ?: return
            a.window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE
            WindowCompat.setDecorFitsSystemWindows(a.window, true)
            val c = WindowCompat.getInsetsController(a.window, a.window.decorView)
            c.show(WindowInsetsCompat.Type.systemBars())
        }
        restore()
        v?.postDelayed({ if (isAdded) restore() }, 150L)
        act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }

    /** Дожидается duration (Long или Double) и применяет сохранённую позицию. */
    private fun applyPendingSeek() {
        if (pendingSeekPos <= 0.0 || durationMs <= 0.0) return
        var t = pendingSeekPos
        val dur = durationMs / 1000.0
        if (t >= dur - 1.0) t = 0.0
        pendingSeekPos = 0.0
        SLog.d("MPV", "seek saved pos -> $t")
        if (t > 0.0) mpvLib?.command(arrayOf("seek", t.toString(), "absolute", "exact"))
        if (autoplayAfterSeek) {
            autoplayAfterSeek = false
            mpvLib?.setPropertyBoolean("pause", false)
        }
    }

    private fun videoIsLandscape(uriString: String?): Boolean? {
        if (uriString.isNullOrBlank()) return null
        if (uriString == orientUri) {
            if (orientAspect > 0f) videoAspect = orientAspect
            return orientLandscape
        }
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(requireContext(), Uri.parse(uriString))
            val w = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
            val h = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
            val rot = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            if (w <= 0 || h <= 0) return null
            val effW = if (rot == 90 || rot == 270) h else w
            val effH = if (rot == 90 || rot == 270) w else h
            val landscape = effW > effH
            orientUri = uriString
            orientLandscape = landscape
            orientAspect = effW.toFloat() / effH.toFloat()
            videoAspect = orientAspect
            landscape
        } catch (e: Throwable) {
            SLog.d("MPV", "LOCAL_ORIENT metadata failed: " + e.message)
            null
        } finally {
            runCatching { mmr.release() }
        }
    }

    private fun cleanupCache() {
        runCatching {
            requireContext().cacheDir.listFiles()?.forEach { f ->
                if (f.name.startsWith("mpv_") && f.name.endsWith(".mp4")) f.delete()
            }
        }
    }

    override fun onDestroyView() {
        if (rateHoldActive || rateHoldLatched) {
            rateHoldActive = false
            rateHoldLatched = false
            runCatching { mpvLib?.setPropertyDouble("speed", 1.0) }
        }
        rateBadge?.hide()
        rateBadge = null
        savePosition(commit = true)
        cleanupCache()
        ticker?.let { view?.removeCallbacks(it) }
        runCatching { mpvLib?.setPropertyBoolean("pause", true) }
        super.onDestroyView()
    }

    companion object {
        /** Один экземпляр mpv на процесс. */
        private var mpvLib: dev.jdtech.mpv.MPVLib? = null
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
