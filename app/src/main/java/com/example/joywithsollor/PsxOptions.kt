package com.example.joywithsollor

import android.content.Context
import android.content.SharedPreferences

/** PS1 frontend/core options. All changes take effect on the next game start. */
data class PsxOptions(
    val aspectMode: Int = 0,          // 0 auto, 1 4:3, 2 16:9, 3 stretch
    val filterMode: Int = 0,          // 0 linear, 1 nearest
    val dithering: Boolean = false,
    val enhancedResolution: Boolean = false,
    val frameskip: Boolean = false,
    val showFps: Boolean = false
)

object PsxSettingsStore {
    private const val PREFS = "psx_settings"
    private const val KEY_ASPECT = "aspect_mode"
    private const val KEY_FILTER = "filter_mode"
    private const val KEY_DITHER = "dithering"
    private const val KEY_ENHANCED = "enhanced_resolution"
    private const val KEY_FRAMESKIP = "frameskip"
    private const val KEY_SHOW_FPS = "show_fps"

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun load(context: Context): PsxOptions {
        val p = prefs(context)
        return PsxOptions(
            aspectMode = p.getInt(KEY_ASPECT, 0),
            filterMode = p.getInt(KEY_FILTER, 0),
            dithering = p.getBoolean(KEY_DITHER, false),
            enhancedResolution = p.getBoolean(KEY_ENHANCED, false),
            frameskip = p.getBoolean(KEY_FRAMESKIP, false),
            showFps = p.getBoolean(KEY_SHOW_FPS, false)
        )
    }

    fun save(context: Context, options: PsxOptions) {
        prefs(context).edit()
            .putInt(KEY_ASPECT, options.aspectMode)
            .putInt(KEY_FILTER, options.filterMode)
            .putBoolean(KEY_DITHER, options.dithering)
            .putBoolean(KEY_ENHANCED, options.enhancedResolution)
            .putBoolean(KEY_FRAMESKIP, options.frameskip)
            .putBoolean(KEY_SHOW_FPS, options.showFps)
            .apply()
    }

    fun reset(context: Context) = save(context, PsxOptions())
}
