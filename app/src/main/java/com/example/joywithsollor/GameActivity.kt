package com.example.joywithsollor

import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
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
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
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
import com.google.android.material.button.MaterialButton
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
    private var menuButton: ImageButton? = null
    private var menuOverlay: View? = null
    private var menuOpen = false
    private var saveDialog: AlertDialog? = null
    private var options = PsxOptions()
    private var stateDir: File? = null
    private var autoSavePath: String? = null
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
        options = PsxSettingsStore.load(this)
        val coreTag = if (options.perspectiveCorrection) "_beetle" else ""
        stateDir = GameSaves.dir(this, GameFiles.gameKey(uriStrings, gameName) + coreTag)
        autoSavePath = GameSaves.file(stateDir!!, GameSaves.AUTO_SLOT).absolutePath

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

        menuButton = ImageButton(this).apply {
            setImageResource(R.drawable.ic_menu_24px)
            imageTintList = ColorStateList.valueOf(Color.WHITE)
            scaleType = android.widget.ImageView.ScaleType.CENTER_INSIDE
            background = getDrawable(R.drawable.bg_circle)
            contentDescription = "Game menu"
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(dp(44), dp(44), Gravity.TOP or Gravity.START).apply {
                leftMargin = dp(8)
                topMargin = dp(8)
            }
            setOnClickListener { openMenu() }
        }
        root.addView(menuButton)

        menuOverlay = layoutInflater.inflate(R.layout.view_game_menu, root, false).apply {
            visibility = View.GONE
            findViewById<MaterialButton>(R.id.menuResume).setOnClickListener { closeMenu() }
            findViewById<MaterialButton>(R.id.menuSaveStates).setOnClickListener { showSaveStatesDialog() }
            findViewById<MaterialButton>(R.id.menuGeometry).setOnClickListener { showGeometryDialog() }
            findViewById<MaterialButton>(R.id.menuAutoSave).setOnClickListener { showAutoSaveDialog() }
            findViewById<MaterialButton>(R.id.menuExit).setOnClickListener {
                SLog.d(TAG, "GAME_MENU exit")
                finish()
            }
        }
        root.addView(menuOverlay)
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
                if (menuOpen) {
                    menuOpen = false
                    menuOverlay?.visibility = View.GONE
                }
                menuButton?.visibility = View.GONE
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
        val coreFile = if (options.perspectiveCorrection)
            "libmednafen_psx_hw_libretro_android.so"
        else
            "libpcsx_rearmed_libretro_android.so"
        val corePath = File(applicationInfo.nativeLibraryDir, coreFile).absolutePath
        val systemDir = File(filesDir, "psx/system").apply { mkdirs() }
        val saveDir = File(filesDir, "psx/saves").apply { mkdirs() }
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
                    runOnUiThread {
                        menuButton?.visibility = View.GONE
                        showError(message)
                    }
                }
                override fun onReady() {
                    SLog.d(TAG, "GAME_READY")
                    runOnUiThread {
                        status.visibility = View.GONE
                        menuButton?.visibility = View.VISIBLE
                        Toast.makeText(this@GameActivity, "Game started", Toast.LENGTH_SHORT).show()
                    }
                }
            },
            options.aspectMode,
            options.filterMode,
            options.dithering,
            options.enhancedResolution,
            options.frameskip,
            options.perspectiveCorrection
        )
        if (!ok) {
            nativeStarted = false
            menuButton?.visibility = View.GONE
            showError("Native emulator failed to start")
        } else {
            PsxNative.setGeometry(options.geometryScale, options.geometryOffsetX, options.geometryOffsetY)
            autoSavePath?.let { PsxNative.setAutoSave(it, options.autoSave, options.autoSaveIntervalMinutes * 60_000) }
            updateMenuLabels()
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

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun openMenu() {
        if (menuOpen || !nativeStarted) return
        menuOpen = true
        menuOverlay?.visibility = View.VISIBLE
        menuButton?.visibility = View.GONE
        retroTouch.visibility = View.INVISIBLE
        PsxNative.setPaused(true)
        updateMenuLabels()
        SLog.d(TAG, "GAME_MENU open")
    }

    private fun closeMenu() {
        if (!menuOpen) return
        menuOpen = false
        saveDialog?.dismiss()
        saveDialog = null
        menuOverlay?.visibility = View.GONE
        menuButton?.visibility = if (nativeStarted) View.VISIBLE else View.GONE
        retroTouch.visibility = View.VISIBLE
        if (nativeStarted) PsxNative.setPaused(false)
        SLog.d(TAG, "GAME_MENU close")
    }

    private fun updateMenuLabels() {
        menuOverlay?.findViewById<TextView>(R.id.menuGameTitle)?.text = gameName
        menuOverlay?.findViewById<MaterialButton>(R.id.menuAutoSave)?.text =
            if (options.autoSave) "Auto-save: every ${options.autoSaveIntervalMinutes} min"
            else "Auto-save: off"
    }

    private fun applyAutoSave() {
        autoSavePath?.let {
            PsxNative.setAutoSave(it, options.autoSave, options.autoSaveIntervalMinutes * 60_000)
        }
    }

    private fun dialogButton(text: String, onClick: () -> Unit): MaterialButton =
        MaterialButton(this).apply {
            this.text = text
            textSize = 12f
            setTextColor(Color.WHITE)
            minWidth = 0
            minimumWidth = 0
            minHeight = 0
            minimumHeight = 0
            setPadding(dp(12), dp(4), dp(12), dp(4))
            backgroundTintList = ColorStateList.valueOf(Color.parseColor("#313131"))
            setOnClickListener { onClick() }
        }

    private fun showSaveStatesDialog() {
        val dir = stateDir ?: return
        saveDialog?.dismiss()
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(8), dp(16), dp(8))
        }
        for (slot in 0..GameSaves.MAX_SLOT) {
            val file = GameSaves.file(dir, slot)
            val exists = file.exists()
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, dp(8), 0, dp(8))
            }
            row.addView(TextView(this).apply {
                text = GameSaves.label(slot)
                setTextColor(Color.parseColor("#202020"))
                textSize = 15f
                setTypeface(typeface, android.graphics.Typeface.BOLD)
            })
            row.addView(TextView(this).apply {
                text = GameSaves.describe(file)
                setTextColor(Color.parseColor("#666666"))
                textSize = 12f
                setPadding(0, dp(2), 0, dp(4))
            })
            val buttons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            if (slot != GameSaves.AUTO_SLOT) {
                buttons.addView(dialogButton("Save") { saveSlot(dir, slot) })
            }
            if (exists) {
                buttons.addView(dialogButton("Load") { loadSlot(file) })
                buttons.addView(dialogButton("Delete") { deleteSlot(file) })
            }
            row.addView(buttons)
            container.addView(row)
            container.addView(View(this).apply {
                setBackgroundColor(Color.parseColor("#DDDDDD"))
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1)
            })
        }
        val scroll = ScrollView(this).apply { addView(container) }
        saveDialog = AlertDialog.Builder(this)
            .setTitle("Save states")
            .setView(scroll)
            .setNegativeButton("Close", null)
            .show()
    }

    private fun saveSlot(dir: File, slot: Int) {
        val file = GameSaves.file(dir, slot)
        if (!file.exists()) {
            doSaveState(file)
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Overwrite ${GameSaves.label(slot)}?")
            .setMessage(GameSaves.describe(file))
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save") { _, _ -> doSaveState(file) }
            .show()
    }

    private fun doSaveState(file: File) {
        val ok = PsxNative.saveState(file.absolutePath)
        SLog.d(TAG, "GAME_STATE save path=${file.absolutePath} result=$ok")
        Toast.makeText(this, if (ok) "State saved" else "Save state failed", Toast.LENGTH_SHORT).show()
        saveDialog?.dismiss()
        saveDialog = null
        if (menuOpen) showSaveStatesDialog()
    }

    private fun loadSlot(file: File) {
        val ok = PsxNative.loadState(file.absolutePath)
        SLog.d(TAG, "GAME_STATE load path=${file.absolutePath} result=$ok")
        Toast.makeText(this, if (ok) "State loaded" else "Load state failed", Toast.LENGTH_SHORT).show()
        if (ok) {
            saveDialog?.dismiss()
            saveDialog = null
            closeMenu()
        }
    }

    private fun deleteSlot(file: File) {
        val ok = file.delete()
        SLog.d(TAG, "GAME_STATE delete path=${file.absolutePath} result=$ok")
        Toast.makeText(this, if (ok) "State deleted" else "Delete failed", Toast.LENGTH_SHORT).show()
        saveDialog?.dismiss()
        saveDialog = null
        if (menuOpen) showSaveStatesDialog()
    }

    private fun showAutoSaveDialog() {
        val values = intArrayOf(0, 1, 3, 5, 10)
        val labels = arrayOf("Off", "Every 1 minute", "Every 3 minutes", "Every 5 minutes", "Every 10 minutes")
        var checked = 0
        if (options.autoSave) {
            checked = values.indexOf(options.autoSaveIntervalMinutes).takeIf { it > 0 } ?: 2
        }
        AlertDialog.Builder(this)
            .setTitle("Auto-save")
            .setSingleChoiceItems(labels, checked) { dialog, which ->
                options = if (which == 0) {
                    options.copy(autoSave = false)
                } else {
                    options.copy(autoSave = true, autoSaveIntervalMinutes = values[which])
                }
                PsxSettingsStore.save(this, options)
                applyAutoSave()
                updateMenuLabels()
                SLog.d(TAG, "GAME_MENU autosave $options")
                dialog.dismiss()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun showGeometryDialog() {
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), dp(8))
        }
        val scaleLabel = TextView(this)
        val xLabel = TextView(this)
        val yLabel = TextView(this)
        val scaleBar = SeekBar(this).apply {
            max = 40
            progress = (options.geometryScale - 80).coerceIn(0, 40)
        }
        val xBar = SeekBar(this).apply {
            max = 40
            progress = (options.geometryOffsetX + 20).coerceIn(0, 40)
        }
        val yBar = SeekBar(this).apply {
            max = 40
            progress = (options.geometryOffsetY + 20).coerceIn(0, 40)
        }
        fun updateGeometry() {
            val scale = 80 + scaleBar.progress
            val offsetX = xBar.progress - 20
            val offsetY = yBar.progress - 20
            scaleLabel.text = "Scale: $scale%"
            xLabel.text = "Horizontal offset: ${if (offsetX > 0) "+" else ""}$offsetX%"
            yLabel.text = "Vertical offset: ${if (offsetY > 0) "+" else ""}$offsetY%"
            options = options.copy(geometryScale = scale, geometryOffsetX = offsetX, geometryOffsetY = offsetY)
            PsxSettingsStore.save(this, options)
            if (nativeStarted) PsxNative.setGeometry(scale, offsetX, offsetY)
        }
        val listener = object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) { updateGeometry() }
            override fun onStartTrackingTouch(seekBar: SeekBar?) {}
            override fun onStopTrackingTouch(seekBar: SeekBar?) {}
        }
        scaleBar.setOnSeekBarChangeListener(listener)
        xBar.setOnSeekBarChangeListener(listener)
        yBar.setOnSeekBarChangeListener(listener)
        panel.addView(scaleLabel)
        panel.addView(scaleBar)
        panel.addView(xLabel)
        panel.addView(xBar)
        panel.addView(yLabel)
        panel.addView(yBar)
        panel.addView(TextView(this).apply {
            text = "Changes apply live. Negative offsets move the image up/left."
            setTextColor(Color.parseColor("#666666"))
            textSize = 12f
            setPadding(0, dp(8), 0, 0)
        })
        updateGeometry()
        AlertDialog.Builder(this)
            .setTitle("Screen geometry")
            .setView(panel)
            .setNegativeButton("Close", null)
            .show()
    }

    override fun onResume() {
        super.onResume()
        if (nativeStarted && !menuOpen) PsxNative.setPaused(false)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (menuOpen) {
            closeMenu()
            return
        }
        if (nativeStarted) {
            openMenu()
            return
        }
        @Suppress("DEPRECATION")
        super.onBackPressed()
    }

    override fun onPause() {
        if (nativeStarted) PsxNative.setPaused(true)
        super.onPause()
    }

    override fun onDestroy() {
        SLog.d(TAG, "GAME_ACTIVITY destroy")
        saveDialog?.dismiss()
        saveDialog = null
        fpsHandler.removeCallbacks(fpsRunnable)
        menuOverlay?.visibility = View.GONE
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
