package com.example.joywithsollor

import com.sun.jna.Callback
import com.sun.jna.Library
import com.sun.jna.Pointer
import com.sun.jna.Structure

/** JNA façade for the libretro API used by the bundled PS1 core. */
interface RetroCore : Library {
    fun retro_api_version(): Int
    fun retro_init()
    fun retro_deinit()
    fun retro_run()
    fun retro_reset()
    fun retro_get_system_info(info: RetroSystemInfo)
    fun retro_get_system_av_info(info: RetroSystemAvInfo)
    fun retro_set_environment(cb: RetroEnvironment)
    fun retro_set_video_refresh(cb: RetroVideoRefresh)
    fun retro_set_audio_sample(cb: RetroAudioSample)
    fun retro_set_audio_sample_batch(cb: RetroAudioSampleBatch)
    fun retro_set_input_poll(cb: RetroInputPoll)
    fun retro_set_input_state(cb: RetroInputState)
    fun retro_load_game(game: RetroGameInfo): Byte
    fun retro_unload_game()
    fun retro_set_controller_port_device(port: Int, device: Int)
}

interface RetroEnvironment : Callback {
    fun invoke(cmd: Int, data: Pointer?): Int
}

interface RetroVideoRefresh : Callback {
    fun invoke(data: Pointer?, width: Int, height: Int, pitch: Long)
}

interface RetroAudioSample : Callback {
    fun invoke(left: Short, right: Short)
}

interface RetroAudioSampleBatch : Callback {
    fun invoke(data: Pointer?, frames: Long): Long
}

interface RetroInputPoll : Callback {
    fun invoke()
}

interface RetroInputState : Callback {
    fun invoke(port: Int, device: Int, index: Int, id: Int): Short
}

open class RetroGameInfo : Structure() {
    @JvmField var path: Pointer? = null
    @JvmField var data: Pointer? = null
    @JvmField var size: Long = 0
    @JvmField var meta: Pointer? = null
    public override fun getFieldOrder(): List<String> = listOf("path", "data", "size", "meta")
}

open class RetroSystemInfo : Structure() {
    @JvmField var libraryName: Pointer? = null
    @JvmField var libraryVersion: Pointer? = null
    @JvmField var validExtensions: Pointer? = null
    @JvmField var needFullpath: Byte = 0
    @JvmField var blockExtract: Byte = 0
    public override fun getFieldOrder(): List<String> = listOf(
        "libraryName", "libraryVersion", "validExtensions", "needFullpath", "blockExtract"
    )
}

open class RetroGameGeometry : Structure() {
    @JvmField var baseWidth: Int = 0
    @JvmField var baseHeight: Int = 0
    @JvmField var maxWidth: Int = 0
    @JvmField var maxHeight: Int = 0
    @JvmField var aspectRatio: Float = 0f
    public override fun getFieldOrder(): List<String> = listOf(
        "baseWidth", "baseHeight", "maxWidth", "maxHeight", "aspectRatio"
    )
}

open class RetroSystemTiming : Structure() {
    @JvmField var fps: Double = 0.0
    @JvmField var sampleRate: Double = 0.0
    public override fun getFieldOrder(): List<String> = listOf("fps", "sampleRate")
}

open class RetroSystemAvInfo : Structure() {
    @JvmField var geometry: RetroGameGeometry = RetroGameGeometry()
    @JvmField var timing: RetroSystemTiming = RetroSystemTiming()
    public override fun getFieldOrder(): List<String> = listOf("geometry", "timing")
}
