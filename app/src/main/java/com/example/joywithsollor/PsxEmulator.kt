package com.example.joywithsollor

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.view.SurfaceHolder
import com.sun.jna.Memory
import com.sun.jna.Native
import com.sun.jna.Pointer
import java.io.File
import java.util.concurrent.atomic.AtomicInteger

/**
 * Minimal libretro frontend for the bundled PCSX-ReARMed PS1 core.
 * Rendering is software (XRGB8888/RGB565) into a SurfaceView; input is supplied by GameActivity.
 */
class PsxEmulator(
    private val context: Context,
    private val romFile: File,
    private val holder: SurfaceHolder,
    private val listener: Listener
) {
    interface Listener {
        fun onError(message: String)
        fun onReady()
    }

    private var core: RetroCore? = null
    private var thread: Thread? = null
    @Volatile private var running = false
    @Volatile var paused: Boolean = false
    private val buttonBits = AtomicInteger(0)
    @Volatile private var moveX = 0f
    @Volatile private var moveY = 0f
    @Volatile private var lookX = 0f
    @Volatile private var lookY = 0f

    private var audioTrack: AudioTrack? = null
    private var audioRate = 44100
    private var pixelFormat = 1 // XRGB8888
    private var frameW = 0
    private var frameH = 0
    private var lastInputQueryLog = 0L
    private var pixels: IntArray? = null
    private var bitmap: Bitmap? = null
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { isFilterBitmap = true }
    private val dirMemories = ArrayList<Memory>()
    private val callbacks = ArrayList<Any>()

    private val envCallback = object : RetroEnvironment {
        override fun invoke(cmd: Int, data: Pointer?): Int = environment(cmd, data)
    }
    private val videoCallback = object : RetroVideoRefresh {
        override fun invoke(data: Pointer?, width: Int, height: Int, pitch: Long) = onVideo(data, width, height, pitch)
    }
    private val audioSampleCallback = object : RetroAudioSample {
        override fun invoke(left: Short, right: Short) { writeSamples(shortArrayOf(left, right), 1) }
    }
    private val audioBatchCallback = object : RetroAudioSampleBatch {
        override fun invoke(data: Pointer?, frames: Long): Long {
            if (data == null || frames <= 0L) return frames
            val n = minOf(frames, 16384L).toInt()
            val samples = data.getShortArray(0, n * 2)
            writeSamples(samples, n)
            return frames
        }
    }
    private val inputPollCallback = object : RetroInputPoll { override fun invoke() {} }
    private val inputStateCallback = object : RetroInputState {
        override fun invoke(port: Int, device: Int, index: Int, id: Int): Short {
            if (port != 0) return 0
            val bits = buttonBits.get()
            val nowNs = System.nanoTime()
            if (bits != 0 && nowNs - lastInputQueryLog > 1_000_000_000L) {
                lastInputQueryLog = nowNs
                SLog.d(TAG, "INPUT_QUERY bits=$bits device=$device id=$id")
            }
            return when (device) {
                1 -> ((buttonBits.get() ushr id) and 1).toShort() // RETRO_DEVICE_JOYPAD
                5 -> if (index == 0) {
                    val v = if (id == 0) moveX else moveY
                    (v * 32767f).toInt().coerceIn(-32768, 32767).toShort()
                } else {
                    val v = if (id == 0) lookX else lookY
                    (v * 32767f).toInt().coerceIn(-32768, 32767).toShort()
                } // RETRO_DEVICE_ANALOG
                else -> 0
            }
        }
    }

    fun start() {
        if (thread != null) return
        running = true
        thread = Thread({ runCore() }, "PsxEmulator").also { it.start() }
    }

    fun stop() {
        running = false
        val t = thread
        thread = null
        if (t != null) {
            t.interrupt()
            try { t.join(1500) } catch (_: Throwable) {}
        }
        try { audioTrack?.stop() } catch (_: Throwable) {}
        try { audioTrack?.release() } catch (_: Throwable) {}
        audioTrack = null
        try { core?.retro_unload_game() } catch (_: Throwable) {}
        try { core?.retro_deinit() } catch (_: Throwable) {}
        core = null
        try { bitmap?.recycle() } catch (_: Throwable) {}
        bitmap = null
        pixels = null
    }

    fun setButton(libretroId: Int, pressed: Boolean) {
        SLog.d(TAG, "INPUT_BUTTON id=$libretroId pressed=$pressed")
        val bit = 1 shl libretroId
        while (true) {
            val old = buttonBits.get()
            val next = if (pressed) old or bit else old and bit.inv()
            if (buttonBits.compareAndSet(old, next)) break
        }
    }

    fun setMove(x: Float, y: Float) { moveX = x; moveY = y }
    fun setLook(x: Float, y: Float) { lookX = x; lookY = y }

    private fun runCore() {
        try {
            val nativeDir = context.applicationInfo.nativeLibraryDir
            System.setProperty("jna.library.path", nativeDir)
            SLog.d(TAG, "CORE_LOAD dir=$nativeDir core=pcsx_rearmed_libretro_android rom=${romFile.absolutePath}")
            val c = Native.load("pcsx_rearmed_libretro_android", RetroCore::class.java)
            core = c
            callbacks.clear()
            callbacks.addAll(listOf(envCallback, videoCallback, audioSampleCallback, audioBatchCallback,
                inputPollCallback, inputStateCallback))
            c.retro_set_environment(envCallback)
            c.retro_set_video_refresh(videoCallback)
            c.retro_set_audio_sample(audioSampleCallback)
            c.retro_set_audio_sample_batch(audioBatchCallback)
            c.retro_set_input_poll(inputPollCallback)
            c.retro_set_input_state(inputStateCallback)
            c.retro_init()
            SLog.d(TAG, "CORE_API api=${c.retro_api_version()}")

            val av = RetroSystemAvInfo()
            c.retro_get_system_av_info(av)
            av.read()
            audioRate = av.timing.sampleRate.toInt().let { if (it in 8000..192000) it else 44100 }
            SLog.d(TAG, "CORE_AV ${frameW}x${frameH} fps=${av.timing.fps} sampleRate=$audioRate pixelFormat=$pixelFormat")

            createAudioTrack()

            // Create save/system directories before libretro asks for them.
            val saveDir = File(context.filesDir, "psx/saves").apply { mkdirs() }
            val systemDir = File(context.filesDir, "psx/system").apply { mkdirs() }
            val biosNames = systemDir.listFiles()?.map { it.name }?.sorted() ?: emptyList()
            SLog.d(TAG, "CORE_DIRS system=$systemDir save=$saveDir bios=$biosNames")
            // BIOS is optional for this core; user can put scph5501.bin into the system directory later.

            val pathMem = Memory(romFile.absolutePath.toByteArray(Charsets.UTF_8).size + 1L)
            val pathBytes = romFile.absolutePath.toByteArray(Charsets.UTF_8)
            pathMem.write(0, pathBytes, 0, pathBytes.size)
            pathMem.setByte(pathBytes.size.toLong(), 0)
            callbacks.add(pathMem)
            val game = RetroGameInfo().apply {
                path = pathMem
                data = null
                size = 0
                meta = null
            }
            val loaded = c.retro_load_game(game)
            SLog.d(TAG, "CORE_LOAD_GAME result=$loaded needFullpath=1")
            if (loaded.toInt() == 0) {
                listener.onError("Core failed to load game")
                return
            }
            c.retro_set_controller_port_device(0, 1) // RETRO_DEVICE_JOYPAD (digital pad)
            listener.onReady()

            val frameNs = 1_000_000_000L / 60L
            var next = System.nanoTime()
            while (running) {
                if (paused) {
                    Thread.sleep(16)
                    next = System.nanoTime()
                    continue
                }
                c.retro_run()
                drawFrame()
                val now = System.nanoTime()
                if (now < next) {
                    val ms = (next - now) / 1_000_000L
                    if (ms > 0) Thread.sleep(ms, ((next - now) % 1_000_000L).toInt())
                }
                next += frameNs
                val after = System.nanoTime()
                if (next < after) next = after
            }
        } catch (t: InterruptedException) {
            SLog.d(TAG, "CORE_STOPPED interrupted")
        } catch (t: Throwable) {
            SLog.w(TAG, "CORE_ERROR " + t.javaClass.simpleName + ": " + t.message)
            listener.onError(t.message ?: t.javaClass.simpleName)
        }
    }

    private fun createAudioTrack() {
        val min = AudioTrack.getMinBufferSize(
            audioRate, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT
        )
        val buf = maxOf(min * 2, 4096)
        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_GAME)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build()
        val format = AudioFormat.Builder()
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(audioRate)
            .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
            .build()
        audioTrack = AudioTrack.Builder()
            .setAudioAttributes(attrs)
            .setAudioFormat(format)
            .setBufferSizeInBytes(buf)
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
        audioTrack?.play()
        SLog.d(TAG, "AUDIO init rate=$audioRate buffer=$buf")
    }

    private fun writeSamples(samples: ShortArray, frames: Int) {
        val track = audioTrack ?: return
        try {
            track.write(samples, 0, minOf(samples.size, frames * 2), AudioTrack.WRITE_BLOCKING)
        } catch (_: Throwable) {}
    }

    private fun setStringOut(data: Pointer?, value: String): Int {
        if (data == null) return 0
        return try {
            val bytes = value.toByteArray(Charsets.UTF_8)
            val mem = Memory((bytes.size + 1).toLong())
            mem.write(0, bytes, 0, bytes.size)
            mem.setByte(bytes.size.toLong(), 0)
            dirMemories.add(mem)
            data.setPointer(0, mem)
            1
        } catch (_: Throwable) { 0 }
    }

    private fun environment(cmd: Int, data: Pointer?): Int {
        return try {
            when (cmd) {
                3 -> { data?.setByte(0, 1); 1 } // GET_CAN_DUPE
                9 -> setStringOut(data, File(context.filesDir, "psx/system").absolutePath) // SYSTEM_DIRECTORY
                10 -> { pixelFormat = data?.getInt(0) ?: 1; SLog.d(TAG, "CORE_PIXEL_FORMAT $pixelFormat"); 1 }
                15 -> 0 // GET_VARIABLE: use core defaults
                16 -> 1 // SET_VARIABLES: accept defaults
                24 -> { data?.setLong(0, (1L shl 1) or (1L shl 5)); 1 } // INPUT_DEVICE_CAPABILITIES
                30 -> setStringOut(data, File(context.filesDir, "psx/assets").apply { mkdirs() }.absolutePath)
                31 -> setStringOut(data, File(context.filesDir, "psx/saves").apply { mkdirs() }.absolutePath)
                45 -> 0 // GET_VFS_INTERFACE: fall back to stdio
                49 -> { data?.setByte(0, 0); 1 } // GET_FASTFORWARDING
                else -> 0
            }
        } catch (t: Throwable) {
            SLog.w(TAG, "ENV_ERROR cmd=$cmd " + t.message)
            0
        }
    }

    private fun onVideo(data: Pointer?, width: Int, height: Int, pitch: Long) {
        if (data == null || width <= 0 || height <= 0) return
        try {
            if (width != frameW || height != frameH) {
                frameW = width
                frameH = height
                pixels = IntArray(width * height)
                bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                SLog.d(TAG, "VIDEO_RESIZE ${width}x${height} pitch=$pitch format=$pixelFormat")
            }
            val p = pixels ?: return
            if (pixelFormat == 1) { // XRGB8888
                if (pitch == width * 4L) {
                    data.getIntArray(0, p.size).forEachIndexed { i, v -> p[i] = v or 0xFF000000.toInt() }
                } else {
                    for (y in 0 until height) {
                        val row = data.getIntArray(y * pitch, width)
                        val off = y * width
                        if (row.size >= width) for (x in 0 until width) p[off + x] = row[x] or 0xFF000000.toInt()
                    }
                }
            } else { // RGB565 / 0RGB1555
                for (y in 0 until height) {
                    val row = data.getShortArray(y * pitch, width)
                    val off = y * width
                    if (row.size >= width) for (x in 0 until width) {
                        val v = row[x].toInt() and 0xFFFF
                        val r: Int; val g: Int; val b: Int
                        if (pixelFormat == 2) {
                            r = ((v shr 11) and 0x1F) * 255 / 31
                            g = ((v shr 5) and 0x3F) * 255 / 63
                            b = (v and 0x1F) * 255 / 31
                        } else {
                            r = ((v shr 10) and 0x1F) * 255 / 31
                            g = ((v shr 5) and 0x1F) * 255 / 31
                            b = (v and 0x1F) * 255 / 31
                        }
                        p[off + x] = (0xFF shl 24) or (r shl 16) or (g shl 8) or b
                    }
                }
            }
            bitmap?.setPixels(p, 0, width, 0, 0, width, height)
        } catch (t: Throwable) {
            SLog.w(TAG, "VIDEO_ERROR " + t.message)
        }
    }

    private fun drawFrame() {
        val bmp = bitmap ?: return
        if (!holder.surface.isValid) return
        var canvas: Canvas? = null
        try {
            canvas = holder.lockCanvas()
            if (canvas != null) {
                canvas.drawColor(Color.BLACK)
                val sw = canvas.width.toFloat()
                val sh = canvas.height.toFloat()
                val bw = bmp.width.toFloat()
                val bh = bmp.height.toFloat()
                val scale = minOf(sw / bw, sh / bh)
                val dw = (bw * scale).toInt()
                val dh = (bh * scale).toInt()
                val left = ((canvas.width - dw) / 2)
                val top = ((canvas.height - dh) / 2)
                canvas.drawBitmap(bmp, null, Rect(left, top, left + dw, top + dh), paint)
            }
        } catch (t: Throwable) {
            SLog.w(TAG, "VIDEO_DRAW_ERROR " + t.message)
        } finally {
            try { if (canvas != null) holder.unlockCanvasAndPost(canvas) } catch (_: Throwable) {}
        }
    }

    companion object {
        private const val TAG = "Sollor"
    }
}
