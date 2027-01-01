package com.example.joywithsollor

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.ast.retrotouch.RetroTouchAdapter
import com.ast.retrotouch.RetroTouchColors
import com.ast.retrotouch.RetroTouchControl
import com.ast.retrotouch.RetroTouchLayout
import com.ast.retrotouch.RetroTouchMode
import com.ast.retrotouch.RetroTouchView
import java.io.File

/** Native PS1 game player. Entry point is the controller button in the tabs window. */
class GameActivity : AppCompatActivity() {
    private lateinit var root: FrameLayout
    private lateinit var surfaceView: SurfaceView
    private lateinit var retroTouch: RetroTouchView
    private lateinit var status: TextView
    private var fpsView: TextView? = null
    private val fpsHandler = Handler(Looper.getMainLooper())
    private val fpsRunnable = object : Runnable {
        override fun run() {
            val v = fpsView
            if (v != null) {
                val enabled = PsxSettingsStore.load(this@GameActivity).showFps
                if (enabled && nativeStarted) {
                    v.text = String.format(java.util.Locale.US, "%.1f FPS", PsxNative.fps())
                    v.visibility = View.VISIBLE
                } else {
                    v.visibility = View.GONE
                }
            }
            fpsHandler.postDelayed(this, 500)
        }
    }
    private var nativeStarted = false
    private var romFile: File? = null
    private var surfaceReady = false
    private var copyDone = false
    private var gameName: String = "PS1 game"

    private val actionToLibretro = mapOf(
        "a" to 0,      // Cross = RetroPad B (PCSX-ReARMed mapping)
        "b" to 8,      // Circle = RetroPad A
        "x" to 1,      // Square = RetroPad Y
        "y" to 9,      // Triangle = RetroPad X
        "l1" to 10, "r1" to 11, "l2" to 12, "r2" to 13,
        "start" to 3, "select" to 2, "l3" to 14, "r3" to 15,
        "nav_up" to 4, "nav_down" to 5, "nav_left" to 6, "nav_right" to 7
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        gameName = intent.getStringExtra(EXTRA_NAME) ?: "PS1 game"
        val uriStrings = intent.getStringArrayListExtra(EXTRA_URIS)
            ?: intent.getStringExtra(EXTRA_URI)?.let { arrayListOf(it) }
            ?: arrayListOf()
        SLog.d(TAG, "GAME_ACTIVITY create name=$gameName uris=$uriStrings")

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(Color.BLACK))
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }

        root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        surfaceView = SurfaceView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        root.addView(surfaceView)

        status = TextView(this).apply {
            text = "Loading $gameName…"
            setTextColor(Color.WHITE)
            textSize = 18f
            gravity = Gravity.CENTER
            setPadding(32, 32, 32, 32)
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        root.addView(status)

        fpsView = TextView(this).apply {
            text = "0.0 FPS"
            setTextColor(Color.WHITE)
            textSize = 13f
            typeface = android.graphics.Typeface.MONOSPACE
            setPadding(18, 8, 18, 8)
            setBackgroundColor(Color.argb(150, 0, 0, 0))
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            ).apply { bottomMargin = 28 }
            visibility = View.GONE
        }
        root.addView(fpsView)

        retroTouch = RetroTouchView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        root.addView(retroTouch)
        setContentView(root)

        setupTouchControls()
        fpsHandler.post(fpsRunnable)
        surfaceView.holder.addCallback(object : SurfaceHolder.Callback {
            override fun surfaceCreated(holder: SurfaceHolder) {
                SLog.d(TAG, "GAME_SURFACE created")
                surfaceReady = true
                startWhenReady()
            }
            override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
                SLog.d(TAG, "GAME_SURFACE changed ${width}x$height format=$format")
            }
            override fun surfaceDestroyed(holder: SurfaceHolder) {
                SLog.d(TAG, "GAME_SURFACE destroyed")
                surfaceReady = false
                if (nativeStarted) {
                    PsxNative.stop()
                    nativeStarted = false
                }
            }
        })

        if (uriStrings.isEmpty()) {
            showError("No game selected")
            return
        }
        Thread({
            try {
                val dest = copyToCache(uriStrings.map { Uri.parse(it) })
                SLog.d(TAG, "GAME_COPY done path=${dest.absolutePath} size=${dest.length()}")
                runOnUiThread {
                    romFile = dest
                    copyDone = true
                    startWhenReady()
                }
            } catch (t: Throwable) {
                SLog.w(TAG, "GAME_COPY_ERROR " + t.message)
                runOnUiThread { showError("Could not copy game: ${t.message}") }
            }
        }, "PsxCopy").start()
    }

    private fun copyToCache(uris: List<Uri>): File {
        val root = File(cacheDir, "psx_roms").apply { mkdirs() }
        val key = uris.joinToString("|") { it.toString() }.hashCode().toString(16)
        val dir = File(root, key)
        if (dir.exists()) dir.deleteRecursively()
        dir.mkdirs()
        val copied = HashMap<String, File>()
        for (uri in uris) {
            val name = LocalPlayerFragment.displayName(this, uri).replace('/', '_').ifBlank { "game.bin" }
            val out = File(dir, name)
            val input = contentResolver.openInputStream(uri) ?: throw IllegalStateException("Cannot open $name")
            input.use { ins -> out.outputStream().use { os -> ins.copyTo(os) } }
            copied[name] = out
            SLog.d(TAG, "GAME_COPY_FILE name=$name size=${out.length()}")
        }
        val main = copied[gameName]
            ?: copied.values.firstOrNull { it.name.endsWith(".cue", true) }
            ?: copied.values.firstOrNull { it.name.endsWith(".chd", true) }
            ?: copied.values.firstOrNull { it.name.endsWith(".iso", true) }
            ?: copied.values.firstOrNull { it.name.endsWith(".pbp", true) }
            ?: copied.values.firstOrNull { it.name.endsWith(".bin", true) || it.name.endsWith(".img", true) }
            ?: copied.values.firstOrNull()
            ?: throw IllegalStateException("No game file copied")
        gameName = main.name
        // PCSX-ReARMed needs a cue sheet for raw disc images. Most PS1 .bin dumps are
        // single-track MODE1/2352, so generate a cue when the player selected just .bin/.img.
        if (main.name.endsWith(".bin", true) || main.name.endsWith(".img", true)) {
            val mod = if (main.length() % 2352L == 0L) 2352 else if (main.length() % 2048L == 0L) 2048 else 2352
            val cue = File(main.parentFile, main.nameWithoutExtension + ".cue")
            val mode = if (mod == 2352) "MODE1/2352" else "MODE1/2048"
            cue.writeText("FILE \"${main.name}\" BINARY\n  TRACK 01 $mode\n    INDEX 01 00:00:00\n")
            SLog.d(TAG, "GAME_AUTOCUE cue=${cue.name} mode=$mode bin=${main.name}")
            return cue
        }
        if (main.name.endsWith(".cue", true)) {
            val refs = Regex("(?i)FILE\\s+\"([^\"]+)\"").findAll(main.readText()).map { it.groupValues[1] }.toList()
            val missing = refs.filter { File(main.parentFile, it).let { f -> !f.exists() } }
            if (missing.isNotEmpty()) {
                throw IllegalStateException("Select the cue together with: " + missing.joinToString(", "))
            }
            SLog.d(TAG, "GAME_CUE refs=$refs")
        }
        return main
    }

    private fun startWhenReady() {
        if (!surfaceReady || !copyDone || nativeStarted) return
        val file = romFile ?: return
        if (!surfaceView.holder.surface.isValid) return
        val corePath = File(applicationInfo.nativeLibraryDir, "libpcsx_rearmed_libretro_android.so").absolutePath
        val systemDir = File(filesDir, "psx/system").apply { mkdirs() }
        val saveDir = File(filesDir, "psx/saves").apply { mkdirs() }
        val options = PsxSettingsStore.load(this)
        SLog.d(TAG, "GAME_START path=${file.absolutePath} core=$corePath backend=native options=$options")
        nativeStarted = true
        val ok = PsxNative.start(
            surfaceView.holder.surface,
            corePath,
            file.absolutePath,
            systemDir.absolutePath,
            saveDir.absolutePath,
            object : PsxNative.Listener {
                override fun onError(message: String) {
                    SLog.w(TAG, "GAME_ERROR $message")
                    runOnUiThread { showError(message) }
                }
                override fun onReady() {
                    SLog.d(TAG, "GAME_READY")
                    runOnUiThread {
                        status.visibility = View.GONE
                        Toast.makeText(this@GameActivity, "Game started", Toast.LENGTH_SHORT).show()
                    }
                }
            },
            options.aspectMode,
            options.filterMode,
            options.dithering,
            options.enhancedResolution,
            options.frameskip
        )
        if (!ok) {
            nativeStarted = false
            showError("Native emulator failed to start")
        }
    }

    private fun showError(message: String) {
        status.visibility = View.VISIBLE
        status.text = "Game error:\n$message"
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()
    }

    private fun setupTouchControls() {
        // Stable action contract for the PS1 profile. The player can rearrange and resize
        // everything from RetroTouch's built-in layout editor.
        retroTouch.registerAction("a", "✕")
        retroTouch.registerAction("b", "○")
        retroTouch.registerAction("x", "□")
        retroTouch.registerAction("y", "△")
        retroTouch.registerAction("l1", "L1")
        retroTouch.registerAction("r1", "R1")
        retroTouch.registerAction("l2", "L2")
        retroTouch.registerAction("r2", "R2")
        retroTouch.registerAction("start", "START")
        retroTouch.registerAction("select", "SELECT")
        retroTouch.registerAction("l3", "L3")
        retroTouch.registerAction("r3", "R3")
        retroTouch.registerAction("nav_up", "▲")
        retroTouch.registerAction("nav_down", "▼")
        retroTouch.registerAction("nav_left", "◀")
        retroTouch.registerAction("nav_right", "▶")

        val c = listOf(
            RetroTouchControl.dPad("dpad", 0.18f, 0.70f, 0.33f),
            // Face buttons in a diamond
            RetroTouchControl.button("btn_y", "y", "△", 0.82f, 0.59f, 0.14f),
            RetroTouchControl.button("btn_x", "x", "□", 0.70f, 0.73f, 0.14f),
            RetroTouchControl.button("btn_b", "b", "○", 0.93f, 0.73f, 0.14f),
            RetroTouchControl.button("btn_a", "a", "✕", 0.82f, 0.86f, 0.14f),
            // Shoulders and triggers along the top edge
            RetroTouchControl.button("btn_l1", "l1", "L1", 0.10f, 0.16f, 0.13f),
            RetroTouchControl.button("btn_l2", "l2", "L2", 0.27f, 0.13f, 0.13f),
            RetroTouchControl.button("btn_r2", "r2", "R2", 0.73f, 0.13f, 0.13f),
            RetroTouchControl.button("btn_r1", "r1", "R1", 0.90f, 0.16f, 0.13f),
            // Start/select in the top center
            RetroTouchControl.button("btn_select", "select", "SELECT", 0.44f, 0.10f, 0.09f),
            RetroTouchControl.button("btn_start", "start", "START", 0.56f, 0.10f, 0.09f)
        )
        val gameId = "psx_" + java.lang.Long.toHexString(gameName.hashCode().toLong() and 0xFFFFFFFFL)
        SLog.d(TAG, "GAME_TOUCH gameId=$gameId")
        retroTouch.setGameplayLayout(RetroTouchLayout(gameId, c))
        retroTouch.setDefaultColors(
            RetroTouchColors(
                Color.rgb(42, 42, 48),
                Color.rgb(70, 70, 78),
                Color.rgb(130, 130, 140),
                Color.rgb(235, 235, 240)
            )
        )
        retroTouch.setMode(RetroTouchMode.GAMEPLAY)
        retroTouch.setEditButtonVisible(true)
        retroTouch.setAutoHideOnController(false)
        retroTouch.setResetConfirmation(true)
        retroTouch.setListener(object : RetroTouchAdapter() {
            override fun onAction(actionId: String, pressed: Boolean) {
                SLog.d(TAG, "GAME_INPUT $actionId pressed=$pressed")
                val id = actionToLibretro[actionId]
                if (id != null) PsxNative.setButton(id, pressed)
            }
            override fun onMove(x: Float, y: Float) { PsxNative.setAnalog(0, x, y) }
            override fun onLook(x: Float, y: Float) { PsxNative.setAnalog(1, x, y) }
        })
        SLog.d(TAG, "GAME_TOUCH profile=ps1 controls=${c.size} editable=true")
    }

    override fun onResume() {
        super.onResume()
        if (nativeStarted) PsxNative.setPaused(false)
    }

    override fun onPause() {
        if (nativeStarted) PsxNative.setPaused(true)
        super.onPause()
    }

    override fun onDestroy() {
        SLog.d(TAG, "GAME_ACTIVITY destroy")
        fpsHandler.removeCallbacks(fpsRunnable)
        if (nativeStarted) {
            PsxNative.stop()
            nativeStarted = false
        }
        super.onDestroy()
    }

    companion object {
        private const val TAG = "Sollor"
        private const val EXTRA_URI = "rom_uri"
        private const val EXTRA_URIS = "rom_uris"
        private const val EXTRA_NAME = "rom_name"

        fun start(context: Context, uris: ArrayList<String>, name: String) {
            val i = Intent(context, GameActivity::class.java)
                .putStringArrayListExtra(EXTRA_URIS, uris)
                .putExtra(EXTRA_NAME, name)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            context.startActivity(i)
        }
    }
}
