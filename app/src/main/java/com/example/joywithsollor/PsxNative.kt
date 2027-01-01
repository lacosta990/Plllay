package com.example.joywithsollor

import android.view.Surface

/**
 * JNI bridge to the native PS1 frontend. The native side owns the PCSX-ReARMed
 * core, EGL rendering, AAudio output and libretro callbacks.
 */
class PsxNative {
    interface Listener {
        fun onReady()
        fun onError(message: String)
    }

    companion object {
        init {
            System.loadLibrary("pcsx_rearmed_libretro_android")
            System.loadLibrary("psxfrontend")
        }

        @JvmStatic external fun start(
            surface: Surface,
            corePath: String,
            romPath: String,
            systemDir: String,
            saveDir: String,
            listener: Listener,
            aspectMode: Int,
            filterMode: Int,
            dithering: Boolean,
            enhancedResolution: Boolean,
            frameskip: Boolean
        ): Boolean

        @JvmStatic external fun stop()

        @JvmStatic external fun setButton(id: Int, pressed: Boolean)

        @JvmStatic external fun setAnalog(index: Int, x: Float, y: Float)

        @JvmStatic external fun setPaused(paused: Boolean)

        @JvmStatic external fun fps(): Double

        @JvmStatic external fun saveState(path: String): Boolean

        @JvmStatic external fun loadState(path: String): Boolean

        @JvmStatic external fun setAutoSave(path: String, enabled: Boolean, intervalMs: Int)

        @JvmStatic external fun setGeometry(scale: Int, offsetX: Int, offsetY: Int)
    }
}
