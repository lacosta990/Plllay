package com.example.joywithsollor

import android.net.Uri
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.ui.PlayerView

/** Экран локального плеера: Media3 + наши полосы. */
@androidx.annotation.OptIn(UnstableApi::class)
class LocalPlayerFragment : Fragment() {

    private var player: ExoPlayer? = null
    private var seekBar: com.example.joywithsollor.SeekBarView? = null

    override fun onCreateView(
        inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?
    ): View = inflater.inflate(R.layout.fragment_local_player, container, false)

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val uri = arguments?.getString(ARG_URI) ?: return
        val pv = view.findViewById<PlayerView>(R.id.playerView)
        val sb = view.findViewById<com.example.joywithsollor.SeekBarView>(R.id.localSeekBar)

        val p = ExoPlayer.Builder(requireContext()).build()
        player = p
        pv.player = p
        p.setMediaItem(MediaItem.fromUri(Uri.parse(uri)))
        p.prepare()
        p.playWhenReady = true

        p.addListener(object : Player.Listener {
            override fun onEvents(pl: Player, events: Player.Events) {
                val d = pl.duration
                if (d > 0) sb.progress = (pl.currentPosition.toDouble() / d).coerceIn(0.0, 1.0)
            }
        })

        sb.onSeek = { frac, final ->
            val d = p.duration
            if (d > 0) {
                val target = (frac * d).toLong()
                if (final) {
                    p.setSeekParameters(SeekParameters.EXACT)
                    p.seekTo(target)
                } else {
                    p.setSeekParameters(SeekParameters.CLOSEST_SYNC)
                    p.seekTo(target)
                }
            }
        }

        pv.setOnClickListener { p.playWhenReady = !p.playWhenReady }
    }

    override fun onStop() {
        player?.release()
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
