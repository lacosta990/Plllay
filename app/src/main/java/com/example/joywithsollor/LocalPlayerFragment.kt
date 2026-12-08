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
import org.videolan.libvlc.LibVLC
import org.videolan.libvlc.Media
import org.videolan.libvlc.MediaPlayer
import org.videolan.libvlc.util.VLCVideoLayout

/** Экран локального плеера на libVLC. */
class LocalPlayerFragment : Fragment() {

    private var libVlc: LibVLC? = null
    private var player: MediaPlayer? = null
    private var durationMs = 0L
    private var fullscreen = false
    private var ticker: Runnable? = null
    private var playBtn: ImageButton? = null
    private var videoLayout: VLCVideoLayout? = null
    private var descriptor: android.os.ParcelFileDescriptor? = null

    override fun onCreateView(
        inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?
    ): View = inflater.inflate(R.layout.fragment_local_player, container, false)

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val uri = arguments?.getString(ARG_URI) ?: return
        val sb = view.findViewById<com.example.joywithsollor.SeekBarView>(R.id.localSeekBar)
        val sc = view.findViewById<com.example.joywithsollor.ScrubberView>(R.id.localScrubber)
        val vp = view.findViewById<com.example.joywithsollor.VideoProgressView>(R.id.localProgress)
        playBtn = view.findViewById(R.id.localPlay)
        val vlayout: VLCVideoLayout = view.findViewById(R.id.playerView)

        val options = arrayListOf("--no-drop-late-frames", "--no-skip-frames",
            "--avcodec-hw=any", "--verbose=2")
        val vlc = LibVLC(requireContext(), options)
        libVlc = vlc
        val mp = MediaPlayer(vlc)
        player = mp
        mp.attachViews(vlayout, null, false, false)

        // VLC не открывает content:// — передаём файловый дескриптор
        val pfd = try {
            requireContext().contentResolver.openFileDescriptor(Uri.parse(uri), "r")
        } catch (e: Throwable) { null }
        val media = if (pfd != null) Media(vlc, pfd.fileDescriptor) else Media(vlc, Uri.parse(uri))
        media.setHWDecoderEnabled(true, true)
        mp.media = media
        media.release()
        descriptor = pfd

        val saved = requireContext().getSharedPreferences("local_player", 0)
            .getLong("pos_" + uri, 0L)
        mp.setEventListener { e ->
            SLog.d("VLC", "event type=${e.type} len=${e.lengthChanged} time=${e.timeChanged} ")
            when (e.type) {
                MediaPlayer.Event.LengthChanged -> durationMs = e.lengthChanged
                MediaPlayer.Event.TimeChanged -> {
                    val t = e.timeChanged
                    if (durationMs > 0) {
                        val frac = (t.toDouble() / durationMs).coerceIn(0.0, 1.0)
                        sb.progress = frac
                        vp.progress = frac
                        if (!sc.isInteracting) {
                            sc.duration = durationMs / 1000.0
                            sc.onPlayerPosition(t / 1000.0)
                        }
                    }
                }
                MediaPlayer.Event.Playing, MediaPlayer.Event.Paused -> render()
            }
        }
        mp.play()
        if (saved > 0) view.postDelayed({ mp.time = saved }, 300L)

        sc.seekImmediate = true
        sc.fullTouch = true
        sc.onSeekStart = { /* не паузим: плеер рендерит кадры, пока играет */ }
        sc.onSeek = { seconds ->
            if (durationMs > 0) mp.setTime((seconds * 1000).toLong().coerceIn(0L, durationMs), false)
        }
        sc.onSeekEnd = {
            if (!mp.isPlaying) mp.play()
        }
        sb.onSeek = { frac, final ->
            if (durationMs > 0) mp.time = (frac * durationMs).toLong()
        }

        view.findViewById<ImageButton>(R.id.localPlay).setOnClickListener {
            if (mp.isPlaying) mp.pause() else mp.play()
        }
        view.findViewById<ImageButton>(R.id.localRewind).setOnClickListener {
            mp.time = (mp.time - 10_000).coerceAtLeast(0)
        }
        view.findViewById<ImageButton>(R.id.localForward).setOnClickListener {
            mp.time = (mp.time + 10_000).coerceAtMost(durationMs)
        }
        view.findViewById<ImageButton>(R.id.localFullscreen).setOnClickListener {
            if (fullscreen) retToPortrait() else toLandscape()
        }
        view.findViewById<ImageButton>(R.id.localBack).setOnClickListener {
            if (fullscreen) retToPortrait()
            else (activity as? MainActivity)?.onBackPressed()
        }
        view.findViewById<ImageButton>(R.id.localFiles).setOnClickListener {
            parentFragmentManager.beginTransaction()
                .replace(R.id.fragmentContainer, LocalFilesFragment())
                .addToBackStack(null).commit()
        }
        view.findViewById<ImageButton>(R.id.localTabs).setOnClickListener {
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
                    vlayout.animate().scaleX(1.5f).scaleY(1.5f).setDuration(250L).start()
                    true
                }
                android.view.MotionEvent.ACTION_MOVE -> {
                    vlayout.translationX = (zx - ev.rawX).coerceIn(-300f, 300f)
                    vlayout.translationY = (zy - ev.rawY).coerceIn(-300f, 300f)
                    true
                }
                android.view.MotionEvent.ACTION_UP,
                android.view.MotionEvent.ACTION_CANCEL -> {
                    vlayout.animate().scaleX(1f).scaleY(1f).translationX(0f).translationY(0f)
                        .setDuration(250L).start()
                    true
                }
                else -> true
            }
        }

        ticker = object : Runnable {
            override fun run() {
                val mp2 = player
                if (mp2 != null) {
                    val d = durationMs
                    if (d > 0) {
                        val t = mp2.time
                        val frac = (t.toDouble() / d).coerceIn(0.0, 1.0)
                        sb.progress = frac
                        vp.progress = frac
                        if (!sc.isInteracting) {
                            sc.duration = d / 1000.0
                            sc.onPlayerPosition(t / 1000.0)
                        }
                    }
                    render()
                }
                view.postDelayed(this, 40L)
            }
        }
        view.postDelayed(ticker!!, 40L)
        render()
    }

    private fun render() {
        val p = player ?: return
        playBtn?.setImageResource(
            if (p.isPlaying) R.drawable.ic_pause_24px else R.drawable.ic_play_arrow_24px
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

    override fun onStart() {
        super.onStart()
        val mp = player ?: return
        val vl = view?.findViewById<VLCVideoLayout>(R.id.playerView) ?: return
        try { mp.attachViews(vl, null, false, false) } catch (e: Throwable) {}
        if (!mp.isPlaying) mp.play()
    }

    override fun onPause() {
        super.onPause()
        try { player?.pause() } catch (e: Throwable) {}
        try { player?.detachViews() } catch (e: Throwable) {}
    }

    override fun onDestroyView() {
        val uri = arguments?.getString(ARG_URI)
        val p = player
        if (p != null && uri != null) {
            requireContext().getSharedPreferences("local_player", 0).edit()
                .putLong("pos_" + uri, p.time).apply()
        }
        ticker?.let { view?.removeCallbacks(it) }
        p?.stop()
        p?.detachViews()
        p?.release()
        player = null
        try { descriptor?.close() } catch (e: Throwable) {}
        descriptor = null
        libVlc?.release()
        libVlc = null
        super.onDestroyView()
    }

    companion object {
        private const val ARG_URI = "uri"
        fun create(uri: Uri): LocalPlayerFragment = LocalPlayerFragment().apply {
            arguments = Bundle().apply { putString(ARG_URI, uri.toString()) }
        }
    }
}
