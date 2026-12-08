package com.example.joywithsollor

import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageButton
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.fragment.app.Fragment
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.ui.PlayerView

/** Экран локального плеера: Media3 + наши скраббер и полосы. */
@androidx.annotation.OptIn(UnstableApi::class)
class LocalPlayerFragment : Fragment() {

    private var player: ExoPlayer? = null
    private var playBtn: ImageButton? = null
    private var fullscreen = false
    private var wasPlaying = false
    private var scrubModeOk = false
    private var grabber: FrameGrabber? = null
    private var previewShown = false
    private var seekSent = 0
    private var framesOut = 0
    private var seekDone = 0
    private var lastSeekAt = 0L
    private var lastSeekTarget = 0L
    private var lastScrubMs = 0L
    private var fastDrag = false
    private val ticker = object : Runnable {
        override fun run() {
            val p = player ?: return
            val d = p.duration
            if (d > 0) {
                val frac = (p.currentPosition.toDouble() / d).coerceIn(0.0, 1.0)
                view?.findViewById<com.example.joywithsollor.SeekBarView>(R.id.localSeekBar)?.progress = frac
                view?.findViewById<com.example.joywithsollor.VideoProgressView>(R.id.localProgress)?.progress = frac
                val sc = view?.findViewById<com.example.joywithsollor.ScrubberView>(R.id.localScrubber)
                if (sc != null && !sc.isInteracting) {
                    sc.duration = d / 1000.0
                    sc.onPlayerPosition(p.currentPosition / 1000.0)
                }
            }
            view?.postDelayed(this, 40L)
        }
    }

    override fun onCreateView(
        inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?
    ): View = inflater.inflate(R.layout.fragment_local_player, container, false)

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val uri = arguments?.getString(ARG_URI) ?: return
        if (savedInstanceState == null) {
            fullscreen = requireContext().getSharedPreferences("local_player", 0)
                .getBoolean("fullscreen", false)
        }
        val pv = view.findViewById<PlayerView>(R.id.playerView)
        val sb = view.findViewById<com.example.joywithsollor.SeekBarView>(R.id.localSeekBar)
        val sc = view.findViewById<com.example.joywithsollor.ScrubberView>(R.id.localScrubber)
        val vp = view.findViewById<com.example.joywithsollor.VideoProgressView>(R.id.localProgress)
        playBtn = view.findViewById(R.id.localPlay)

        val p = ExoPlayer.Builder(requireContext()).build()
        player = p
        pv.useController = false
        pv.setShutterBackgroundColor(android.graphics.Color.TRANSPARENT)
        pv.player = p
        grabber = FrameGrabber(Uri.parse(uri))
        try {
            p.setScrubbingModeParameters(
                androidx.media3.exoplayer.ScrubbingModeParameters.Builder()
                    .setShouldIncreaseCodecOperatingRate(true)
                    // 1% допуска: чаще попадаем в keyframe — кадры идут быстрее
                    .setFractionalSeekTolerance(0.0, 0.0)
                    // на драге аудиодорожка не нужна — декодеру легче
                    .setDisabledTrackTypes(
                        setOf(androidx.media3.common.C.TRACK_TYPE_AUDIO)
                    )
                    .build()
            )
        } catch (e: Throwable) { SLog.d("LocalPlayer", "scrub params: ${e.message}") }
        p.setMediaItem(MediaItem.fromUri(Uri.parse(uri)))
        val prefs = requireContext().getSharedPreferences("local_player", 0)
        val savedPos = prefs.getLong("pos_" + uri, 0L)
        val savedPaused = prefs.getBoolean("paused_" + uri, false)
        val saved = PickedFiles.positions[uri] ?: if (savedPos > 0) (savedPos to savedPaused) else null
        if (saved != null && saved.first > 0) p.seekTo(saved.first)
        p.prepare()
        p.playWhenReady = saved?.second?.not() ?: true

        p.setVideoFrameMetadataListener { _, _, _, _ ->
            framesOut++
            if (framesOut % 5 == 0 || framesOut < 5) {
                SLog.d("LocalPlayer", "FRAMEOUT #$framesOut seekSent=$seekSent seekDone=$seekDone")
            }
        }
        p.addListener(object : Player.Listener {
            override fun onPositionDiscontinuity(
                oldPosition: Player.PositionInfo,
                newPosition: Player.PositionInfo,
                reason: Int
            ) {
                if (reason == Player.DISCONTINUITY_REASON_SEEK) {
                    seekDone++
                    val lat = android.os.SystemClock.uptimeMillis() - lastSeekAt
                    SLog.d("LocalPlayer", "SEEKDONE #$seekDone target=$lastSeekTarget pos=${newPosition.positionMs} latency=${lat}ms inflight=${seekSent - seekDone}")
                }
            }

            override fun onEvents(pl: Player, events: Player.Events) {
                val d = pl.duration
                if (d > 0) {
                    val frac = (pl.currentPosition.toDouble() / d).coerceIn(0.0, 1.0)
                    sb.progress = frac
                    vp.progress = frac
                    sc.duration = d / 1000.0
                    if (!sc.isInteracting) sc.onPlayerPosition(pl.currentPosition / 1000.0)
                }
                render()
            }
        })

        view.findViewById<android.view.View>(R.id.localVideoArea)?.setOnTouchListener { _, e ->
            SLog.d("LocalPlayer", "AREA touch a=${e.actionMasked} x=${e.x.toInt()} y=${e.y.toInt()} w=${e.x.toInt()} ${resources.displayMetrics.widthPixels}")
            false
        }

        sc.seekImmediate = true
        sc.fullTouch = true

        // скраббер должен быть выше поверхности плеера и перехватывать касания
        sc.bringToFront()
        pv.isClickable = false
        pv.isFocusable = false

        // горизонтальная полоса
        sb.onSeek = { frac, final ->
            val d = p.duration
            if (d > 0) seekTo(p, (frac * d).toLong(), final)
        }

        // скраббер: тянем — keyframe, отпустили — точно
        sc.onSeekStart = {
            SLog.d("LocalPlayer", "SC start")
            wasPlaying = p.playWhenReady
            p.playWhenReady = false
            try { p.setScrubbingModeEnabled(true) } catch (e: Throwable) {}
            previewShown = true

            p.setSeekParameters(SeekParameters.EXACT)
            p.setSeekParameters(SeekParameters.CLOSEST_SYNC)
        }
        var lastExactAt = 0L
        sc.onSeek = { seconds ->
            SLog.d("LocalPlayer", "SC seek=$seconds -> target=${(seconds*1000).toLong()} dur=${p.duration} cur=${p.currentPosition}")
            // кадры даёт scrubbing mode
            val now = android.os.SystemClock.uptimeMillis()
            if (now - lastExactAt >= 100L) {
                lastExactAt = now
                val d = p.duration
                if (d > 0) {
                    val target = (seconds * 1000).toLong().coerceIn(0L, d)
                    // на быстром движении перематываем реже: иначе декодер не успевает
                    val jump = kotlin.math.abs(target - lastScrubMs)
                    lastScrubMs = target
                    fastDrag = jump > 1500L
                    val throttle = if (fastDrag) 260L else 100L
                    seekSent++
                    lastSeekAt = android.os.SystemClock.uptimeMillis()
                    lastSeekTarget = target
                    SLog.d("LocalPlayer", "SEEKSENT #$seekSent t=$target inflight=${seekSent - seekDone}")
                    p.seekTo(target)
                }
            }

        }
        sc.onSeekEnd = {
            try { p.setScrubbingModeEnabled(false) } catch (e: Throwable) {}
            view?.findViewById<android.widget.ImageView>(R.id.localFramePreview)?.visibility =
                android.view.View.GONE
            previewShown = false
            SLog.d("LocalPlayer", "SC end scpos=${sc.position} cur=${p.currentPosition}")

            p.playWhenReady = wasPlaying
            val d = p.duration
            if (d > 0) seekTo(p, (sc.position * 1000).toLong(), true)
        }

        view.findViewById<ImageButton>(R.id.localPlay).setOnClickListener {
            p.playWhenReady = !p.playWhenReady
            render()
        }
        // Зум: держишь кнопку — 1.5x, ведёшь палец — смещение, отпустил — сброс
        var zoomBaseX = 0f
        var zoomBaseY = 0f
        var zoomX = 0f
        var zoomY = 0f
        view.findViewById<ImageButton>(R.id.localZoom).setOnTouchListener { _, ev ->
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    zoomBaseX = ev.rawX; zoomBaseY = ev.rawY; zoomX = 0f; zoomY = 0f
                    pv.animate().scaleX(1.5f).scaleY(1.5f).setDuration(220L).start()
                    true
                }
                android.view.MotionEvent.ACTION_MOVE -> {
                    val d = resources.displayMetrics.density
                    zoomX = (zoomBaseX - ev.rawX).coerceIn(-pv.width * 0.1875f, pv.width * 0.1875f)
                    zoomY = (zoomBaseY - ev.rawY).coerceIn(-pv.height * 0.25f, pv.height * 0.25f)
                    pv.translationX = zoomX
                    pv.translationY = zoomY
                    true
                }
                android.view.MotionEvent.ACTION_UP,
                android.view.MotionEvent.ACTION_CANCEL -> {
                    pv.animate().scaleX(1f).scaleY(1f)
                        .setDuration(220L).start()
                    pv.animate().translationX(0f).translationY(0f).setDuration(220L).start()
                    true
                }
                else -> true
            }
        }
        // Зум: держишь — 1.5x, ведёшь палец — смещение, отпустил — сброс
        var zBaseX = 0f
        var zBaseY = 0f
        view.findViewById<ImageButton>(R.id.localZoom).setOnTouchListener { _, ev ->
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    zBaseX = ev.rawX; zBaseY = ev.rawY
                    pv.animate().scaleX(1.5f).scaleY(1.5f).setDuration(220L).start()
                    true
                }
                android.view.MotionEvent.ACTION_MOVE -> {
                    val dx = zBaseX - ev.rawX
                    val dy = zBaseY - ev.rawY
                    pv.translationX = dx.coerceIn(-pv.width * 0.1875f, pv.width * 0.1875f)
                    pv.translationY = dy.coerceIn(-pv.height * 0.25f, pv.height * 0.25f)
                    true
                }
                android.view.MotionEvent.ACTION_UP,
                android.view.MotionEvent.ACTION_CANCEL -> {
                    pv.animate().scaleX(1f).scaleY(1f).translationX(0f).translationY(0f)
                        .setDuration(220L).start()
                    true
                }
                else -> true
            }
        }

        view.findViewById<ImageButton>(R.id.localRewind).setOnClickListener {
            p.seekTo((p.currentPosition - 10_000).coerceAtLeast(0))
        }
        view.findViewById<ImageButton>(R.id.localForward).setOnClickListener {
            p.seekTo((p.currentPosition + 10_000).coerceAtMost(p.duration.coerceAtLeast(0)))
        }
        view.findViewById<ImageButton>(R.id.localFiles).setOnClickListener {
            parentFragmentManager.beginTransaction()
                .replace(R.id.fragmentContainer, LocalFilesFragment())
                .addToBackStack(null)
                .commit()
        }
        view.findViewById<ImageButton>(R.id.localTabs).setOnClickListener {
            parentFragmentManager.beginTransaction()
                .replace(R.id.fragmentContainer, TabsFragment())
                .addToBackStack(null)
                .commit()
        }
        view.findViewById<ImageButton>(R.id.localMute)?.setOnClickListener { btn ->
            val muted = p.volume > 0f
            p.volume = if (muted) 0f else 1f
            (btn as ImageButton).setImageResource(
                if (muted) R.drawable.ic_volume_off_24px else R.drawable.ic_volume_up_24px
            )
        }
        view.findViewById<ImageButton>(R.id.localCover)?.setOnClickListener {
            pv.resizeMode = if (pv.resizeMode == androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_ZOOM)
                androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FIT
            else androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_ZOOM
        }
        view.findViewById<ImageButton>(R.id.localSwap)?.setOnClickListener { btn ->
            val root = view
            val rtl = root.layoutDirection == android.view.View.LAYOUT_DIRECTION_RTL
            root.layoutDirection =
                if (rtl) android.view.View.LAYOUT_DIRECTION_LTR else android.view.View.LAYOUT_DIRECTION_RTL
        }
        view.findViewById<ImageButton>(R.id.localBack).setOnClickListener {
            if (fullscreen) toggleFullscreen() else (activity as? MainActivity)?.onBackPressed()
        }
        view.findViewById<ImageButton>(R.id.localFullscreen).setOnClickListener {
            toggleFullscreen()
        }
        // тап по видео обрабатываем на самой области, чтобы не мешать скрабберу
        view.findViewById<android.view.View>(R.id.localVideoArea)?.setOnClickListener {
            p.playWhenReady = !p.playWhenReady
            render()
        }
        render()
        applyBarsOrientation()
        view.postDelayed(ticker, 40L)
    }


    /** Перестраивает бары под текущую ориентацию (без layout-land). */
    private fun applyBarsOrientation() {
        val v = view ?: return
        val land = resources.configuration.orientation ==
            android.content.res.Configuration.ORIENTATION_LANDSCAPE
        val root = v as? android.widget.LinearLayout ?: return
        val cb = v.findViewById<android.widget.LinearLayout>(R.id.localControlBar) ?: return
        val nb = v.findViewById<android.widget.LinearLayout>(R.id.localNavBar) ?: return
        val area = v.findViewById<android.view.View>(R.id.localVideoArea) ?: return

        root.orientation = if (land) android.widget.LinearLayout.HORIZONTAL
                           else android.widget.LinearLayout.VERTICAL

        fun lp(w: Int, h: Int, weight: Float): android.widget.LinearLayout.LayoutParams {
            val p = android.widget.LinearLayout.LayoutParams(w, h)
            p.weight = weight
            return p
        }
        if (land) {
            area.layoutParams = lp(0, android.view.ViewGroup.LayoutParams.MATCH_PARENT, 1f)
            cb.orientation = android.widget.LinearLayout.VERTICAL
            cb.layoutParams = lp((64 * resources.displayMetrics.density).toInt(),
                android.view.ViewGroup.LayoutParams.MATCH_PARENT, 0f)
            nb.orientation = android.widget.LinearLayout.VERTICAL
            nb.layoutParams = lp((56 * resources.displayMetrics.density).toInt(),
                android.view.ViewGroup.LayoutParams.MATCH_PARENT, 0f)
        } else {
            area.layoutParams = lp(android.view.ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
            cb.orientation = android.widget.LinearLayout.HORIZONTAL
            cb.layoutParams = lp(android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                (64 * resources.displayMetrics.density).toInt(), 0f)
            nb.orientation = android.widget.LinearLayout.HORIZONTAL
            nb.layoutParams = lp(android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                (64 * resources.displayMetrics.density).toInt(), 0f)
        }
        root.requestLayout()
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        applyBarsOrientation()
    }

    /** Пробует включить scrubbing mode (есть только в новых Media3). */
    private fun setScrubMode(p: ExoPlayer, on: Boolean) {
        try {
            val m = p.javaClass.getMethod("setScrubbingModeEnabled", Boolean::class.javaPrimitiveType)
            m.invoke(p, on)
            scrubModeOk = true
        } catch (e: Throwable) {
            scrubModeOk = false
        }
    }

    /** Короткий толчок воспроизведения: без него декодер не отдаёт кадр на паузе. */
    private fun pumpFrame(p: ExoPlayer) {
        if (p.playWhenReady) return
        p.playWhenReady = true
        val v = view ?: return
        v.postDelayed({
            if (!scrubModeOk && isAdded && player === p) p.playWhenReady = false
        }, 90L)
    }


    /** Кадры для превью при протягивании (не трогают плеер). */
    private inner class FrameGrabber(private val uri: android.net.Uri) {
        private val retriever = android.media.MediaMetadataRetriever()
        private val executor = java.util.concurrent.Executors.newSingleThreadExecutor()
        private var lastMs = -1L
        @Volatile private var closed = false

        init {
            try { retriever.setDataSource(requireContext(), uri) } catch (e: Throwable) {}
        }

        fun request(ms: Long) {
            if (closed || ms == lastMs) return
            lastMs = ms
            executor.execute {
                val bmp = try {
                    // уменьшенный кадр декодируется в разы быстрее
                    retriever.getScaledFrameAtTime(
                        ms * 1000,
                        android.media.MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                        480, 270
                    )
                } catch (e: Throwable) { null } ?: return@execute
                if (closed) return@execute
                view?.post {
                    if (!closed) {
                        view?.findViewById<android.widget.ImageView>(R.id.localFramePreview)?.apply {
                            setImageBitmap(bmp)
                            visibility = android.view.View.VISIBLE
                        }
                    }
                }
            }
        }

        fun close() {
            closed = true
            try { retriever.release() } catch (e: Throwable) {}
            executor.shutdown()
        }
    }

    private fun seekTo(p: ExoPlayer, targetMs: Long, exact: Boolean) {
        p.setSeekParameters(if (exact) SeekParameters.EXACT else SeekParameters.CLOSEST_SYNC)
        p.seekTo(targetMs.coerceIn(0, p.duration.coerceAtLeast(1)))
    }

    private fun render() {
        val p = player ?: return
        playBtn?.setImageResource(
            if (p.playWhenReady) R.drawable.ic_pause_24px else R.drawable.ic_play_arrow_24px
        )
    }

    private fun toggleFullscreen() {
        val act = activity ?: return
        fullscreen = !fullscreen
        requireContext().getSharedPreferences("local_player", 0).edit()
            .putBoolean("fullscreen", fullscreen).apply()
        val window = act.window
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        if (fullscreen) {
            controller.hide(WindowInsetsCompat.Type.systemBars())
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            // Пересоздаём только фрагмент: activity.recreate() создал бы второй GeckoRuntime
            view?.postDelayed({ applyBarsOrientation() }, 300)
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
            act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            view?.postDelayed({ applyBarsOrientation() }, 300)
        }
    }

    override fun onPause() {
        player?.pause()
        super.onPause()
    }

    override fun onDestroyView() {
        grabber?.close()
        grabber = null
        view?.removeCallbacks(ticker)
        player?.release()
        player = null
        super.onDestroyView()
    }

    override fun onStop() {
        val p = player
        val uri = arguments?.getString(ARG_URI)
        if (p != null && uri != null) {
            PickedFiles.positions[uri] = p.currentPosition to p.playWhenReady.not()
            requireContext().getSharedPreferences("local_player", 0).edit()
                .putLong("pos_" + uri, p.currentPosition)
                .putBoolean("paused_" + uri, p.playWhenReady.not())
                .apply()
        }
        super.onStop()
    }

    /** Пересоздаёт вью фрагмента, чтобы применилась разметка другой ориентации. */
    private fun reattach() {
        val fm = parentFragmentManager
        fm.beginTransaction()
            .detach(this)
            .attach(this)
            .commitAllowingStateLoss()
    }

    companion object {
        private const val ARG_URI = "uri"

        fun create(uri: Uri): LocalPlayerFragment = LocalPlayerFragment().apply {
            arguments = Bundle().apply { putString(ARG_URI, uri.toString()) }
        }
    }
}
