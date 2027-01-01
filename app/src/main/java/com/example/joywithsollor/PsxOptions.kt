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
    val showFps: Boolean = false,
    val autoSave: Boolean = true,
    val autoSaveIntervalMinutes: Int = 3,
    val geometryScale: Int = 100,
    val geometryOffsetX: Int = 0,
    val geometryOffsetY: Int = 0,
    val perspectiveCorrection: Boolean = false
)

object PsxSettingsStore {
    private const val PREFS = "psx_settings"
    private const val KEY_ASPECT = "aspect_mode"
    private const val KEY_FILTER = "filter_mode"
    private const val KEY_DITHER = "dithering"
    private const val KEY_ENHANCED = "enhanced_resolution"
    private const val KEY_FRAMESKIP = "frameskip"
    private const val KEY_SHOW_FPS = "show_fps"
    private const val KEY_AUTO_SAVE = "auto_save"
    private const val KEY_AUTO_SAVE_INTERVAL = "auto_save_interval_minutes"
    private const val KEY_GEOMETRY_SCALE = "geometry_scale"
    private const val KEY_GEOMETRY_X = "geometry_offset_x"
    private const val KEY_GEOMETRY_Y = "geometry_offset_y"
    private const val KEY_PERSPECTIVE = "perspective_correction"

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
            showFps = p.getBoolean(KEY_SHOW_FPS, false),
            autoSave = p.getBoolean(KEY_AUTO_SAVE, true),
            autoSaveIntervalMinutes = p.getInt(KEY_AUTO_SAVE_INTERVAL, 3),
            geometryScale = p.getInt(KEY_GEOMETRY_SCALE, 100),
            geometryOffsetX = p.getInt(KEY_GEOMETRY_X, 0),
            geometryOffsetY = p.getInt(KEY_GEOMETRY_Y, 0),
            perspectiveCorrection = p.getBoolean(KEY_PERSPECTIVE, false)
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
            .putBoolean(KEY_AUTO_SAVE, options.autoSave)
            .putInt(KEY_AUTO_SAVE_INTERVAL, options.autoSaveIntervalMinutes)
            .putInt(KEY_GEOMETRY_SCALE, options.geometryScale)
            .putInt(KEY_GEOMETRY_X, options.geometryOffsetX)
            .putInt(KEY_GEOMETRY_Y, options.geometryOffsetY)
            .putBoolean(KEY_PERSPECTIVE, options.perspectiveCorrection)
            .apply()
    }

    fun reset(context: Context) = save(context, PsxOptions())
}
