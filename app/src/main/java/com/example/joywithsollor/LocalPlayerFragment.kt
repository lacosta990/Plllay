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

    override fun onCreateView(
        inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?
    ): View = inflater.inflate(R.layout.fragment_local_player, container, false)

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val uri = arguments?.getString(ARG_URI) ?: return
        val pv = view.findViewById<PlayerView>(R.id.playerView)
        val sb = view.findViewById<com.example.joywithsollor.SeekBarView>(R.id.localSeekBar)
        val sc = view.findViewById<com.example.joywithsollor.ScrubberView>(R.id.localScrubber)
        val vp = view.findViewById<com.example.joywithsollor.VideoProgressView>(R.id.localProgress)
        playBtn = view.findViewById(R.id.localPlay)

        val p = ExoPlayer.Builder(requireContext()).build()
        player = p
        pv.player = p
        p.setMediaItem(MediaItem.fromUri(Uri.parse(uri)))
        val saved = PickedFiles.positions[uri]
        if (saved != null && saved.first > 0) p.seekTo(saved.first)
        p.prepare()
        p.playWhenReady = saved?.second?.not() ?: true

        p.addListener(object : Player.Listener {
            override fun onEvents(pl: Player, events: Player.Events) {
                val d = pl.duration
                if (d > 0) {
                    val frac = (pl.currentPosition.toDouble() / d).coerceIn(0.0, 1.0)
                    sb.progress = frac
                    vp.progress = frac
                    sc.duration = d / 1000.0
                    sc.onPlayerPosition(pl.currentPosition / 1000.0)
                }
                render()
            }
        })

        // горизонтальная полоса
        sb.onSeek = { frac, final ->
            val d = p.duration
            if (d > 0) seekTo(p, (frac * d).toLong(), final)
        }

        // скраббер: тянем — keyframe, отпустили — точно
        sc.onSeekStart = { p.setSeekParameters(SeekParameters.CLOSEST_SYNC) }
        sc.onSeek = { seconds ->
            val d = p.duration
            if (d > 0) seekTo(p, (seconds * 1000).toLong(), false)
        }
        sc.onSeekEnd = {
            val d = p.duration
            if (d > 0) seekTo(p, (sc.position * 1000).toLong(), true)
        }

        view.findViewById<ImageButton>(R.id.localPlay).setOnClickListener {
            p.playWhenReady = !p.playWhenReady
            render()
        }
        view.findViewById<ImageButton>(R.id.localFullscreen).setOnClickListener {
            toggleFullscreen()
        }
        pv.setOnClickListener {
            p.playWhenReady = !p.playWhenReady
            render()
        }
        render()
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
        val window = act.window
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        if (fullscreen) {
            controller.hide(WindowInsetsCompat.Type.systemBars())
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
            act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
    }

    override fun onStop() {
        val p = player
        val uri = arguments?.getString(ARG_URI)
        if (p != null && uri != null) {
            PickedFiles.positions[uri] = p.currentPosition to p.playWhenReady.not()
        }
        p?.release()
        player = null
        super.onStop()
    }

    companion object {
        private const val ARG_URI = "uri"

        fun create(uri: Uri): LocalPlayerFragment = LocalPlayerFragment().apply {
            arguments = Bundle().apply { putString(ARG_URI, uri.toString()) }
        }
    }
}
