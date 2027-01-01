package com.example.joywithsollor

import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.button.MaterialButton
import com.google.android.material.switchmaterial.SwitchMaterial

/** Minimal PS1 settings. Options are stored in SharedPreferences and read by GameActivity. */
class PsxSettingsActivity : AppCompatActivity() {
    private var options = PsxOptions()
    private lateinit var container: LinearLayout
    private lateinit var biosStatus: TextView

    private val importBios = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            GameFiles.persistReadPermission(this, uri)
            val name = LocalPlayerFragment.displayName(this, uri)
            SLog.d("Sollor", "BIOS_PICK uri=$uri name=$name")
            Thread({
                try {
                    val out = PsxBios.import(this, uri, name)
                    SLog.d("Sollor", "BIOS_SAVED path=${out.absolutePath} size=${out.length()}")
                    runOnUiThread {
                        updateBiosStatus()
                        Toast.makeText(this, "BIOS saved: $name", Toast.LENGTH_SHORT).show()
                    }
                } catch (t: Throwable) {
                    SLog.w("Sollor", "BIOS_ERROR " + t.message)
                    runOnUiThread { Toast.makeText(this, "BIOS import failed", Toast.LENGTH_LONG).show() }
                }
            }, "BiosCopy").start()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_psx_settings)
        window.statusBarColor = Color.parseColor("#202020")
        window.navigationBarColor = Color.parseColor("#202020")
        options = PsxSettingsStore.load(this)
        container = findViewById(R.id.settingsContainer)
        biosStatus = TextView(this)
        findViewById<ImageButton>(R.id.settingsBack).setOnClickListener {
            SLog.d("Sollor", "SETTINGS back")
            finish()
        }
        buildUi()
        findViewById<MaterialButton>(R.id.settingsReset).setOnClickListener {
            AlertDialog.Builder(this)
                .setTitle("Reset PS1 settings?")
                .setMessage("Resolution, upscale filter, aspect, fast boot, auto-save, dithering, frameskip and FPS overlay return to defaults.")
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Reset") { _, _ ->
                    options = PsxOptions()
                    PsxSettingsStore.save(this, options)
                    SLog.d("Sollor", "SETTINGS reset")
                    recreate()
                }
                .show()
        }
        SLog.d("Sollor", "SETTINGS open $options")
    }

    private fun buildUi() {
        container.removeAllViews()
        addNote("Changes take effect the next time a game starts. PCSX-ReARMed is used by default; texture correction and 3x/4x resolution switch to Beetle PSX HW.")
        addSpinner(
            "Upscale resolution",
            "1x is native. 2x/3x/4x render 3D at a higher internal resolution and may be slower. 3x and 4x use Beetle PSX HW; restart required.",
            listOf("1x (Native)", "2x", "3x", "4x"), (options.resolutionScale - 1).coerceIn(0, 3)
        ) { index -> options = options.copy(resolutionScale = index + 1); save() }
        addSectionTitle("Texture correction")
        if (android.os.Process.is64Bit()) addSwitch(
            "Perspective-correct textures (PGXP)",
            "Uses the Beetle PSX HW core to remove affine texture warping. More accurate but slower than PCSX-ReARMed; restart the game to apply. Use Native 1x for the best FPS.",
            options.perspectiveCorrection
        ) { checked -> options = options.copy(perspectiveCorrection = checked); save() }
        else addNote("Perspective-correct textures (PGXP) require the arm64 build.")
        addSectionTitle("Startup")
        addSwitch(
            "Fast boot",
            "Skips the PS1 boot animation (the 3D cube) and the memory-card check. Usually safe, but some games may need it off.",
            options.fastBoot
        ) { checked -> options = options.copy(fastBoot = checked); save() }
        addSpinner(
            "Aspect ratio",
            "Auto follows the game's native aspect. Stretch fills the screen without letterboxing.",
            listOf("Auto", "4:3", "16:9", "Stretch"), options.aspectMode
        ) { index -> options = options.copy(aspectMode = index); save() }
        addSpinner(
            "Upscale filter",
            "Linear smooths pixels; Nearest keeps sharp pixel edges. This is the GL upscale filter, not internal rendering.",
            listOf("Linear", "Nearest"), options.filterMode
        ) { index -> options = options.copy(filterMode = index); save() }
        addSwitch(
            "Dithering",
            "PS1 dithering pattern. Disabled is faster and cleaner for most 3D games.",
            options.dithering
        ) { checked -> options = options.copy(dithering = checked); save() }
        addSwitch(
            "Frameskip",
            "Enable the core's auto frameskip to protect audio when a scene is too slow. May drop visual frames.",
            options.frameskip
        ) { checked -> options = options.copy(frameskip = checked); save() }
        addSwitch(
            "Show FPS",
            "Show the current emulator frame rate at the bottom of the game screen.",
            options.showFps
        ) { checked -> options = options.copy(showFps = checked); save() }

        addSwitch(
            "Auto-save",
            "Write a save state periodically and again when the game exits. The auto slot is separate from manual slots.",
            options.autoSave
        ) { checked -> options = options.copy(autoSave = checked); save() }
        addSpinner(
            "Auto-save interval",
            "How often the auto-save slot is refreshed while the game is running.",
            listOf("Every 1 minute", "Every 3 minutes", "Every 5 minutes", "Every 10 minutes"),
            when (options.autoSaveIntervalMinutes) { 1 -> 0; 5 -> 2; 10 -> 3; else -> 1 }
        ) { index ->
            options = options.copy(autoSaveIntervalMinutes = listOf(1, 3, 5, 10)[index])
            save()
        }

        addSectionTitle("BIOS")
        biosStatus = addStatus()
        updateBiosStatus()
        addButton("Import PS1 BIOS file", "Optional. The core uses HLE BIOS when no file is installed.") {
            SLog.d("Sollor", "BIOS_PICKER open")
            importBios.launch(arrayOf("*/*"))
        }
    }

    private fun save() {
        PsxSettingsStore.save(this, options)
        SLog.d("Sollor", "SETTINGS changed $options")
    }

    private fun updateBiosStatus() {
        val installed = PsxBios.installed(this)
        biosStatus.text = if (installed.isEmpty()) "No BIOS installed (HLE fallback)"
        else installed.joinToString("\n")
    }

    private fun addNote(text: String) {
        val view = TextView(this).apply {
            this.text = text
            setTextColor(Color.parseColor("#9AA0A6"))
            textSize = 12f
            setPadding(dp(4), dp(8), dp(4), dp(12))
        }
        container.addView(view)
    }

    private fun addSectionTitle(text: String) {
        val view = TextView(this).apply {
            this.text = text
            setTextColor(Color.WHITE)
            textSize = 16f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(dp(4), dp(16), dp(4), dp(6))
        }
        container.addView(view)
    }

    private fun addSpinner(
        title: String,
        summary: String,
        labels: List<String>,
        selected: Int,
        onChange: (Int) -> Unit
    ) {
        val row = row(title, summary)
        val spinner = Spinner(this).apply {
            adapter = ArrayAdapter(this@PsxSettingsActivity, R.layout.item_spinner_text, labels)
                .also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
            background = getDrawable(R.drawable.tab_card_bg)
            setPadding(dp(8), dp(2), dp(8), dp(2))
            setSelection(selected.coerceIn(0, labels.lastIndex), false)
            onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                    if (position != selected) onChange(position)
                }
                override fun onNothingSelected(parent: android.widget.AdapterView<*>?) {}
            }
        }
        row.addView(spinner, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(8) })
        container.addView(row)
        addDivider()
    }

    private fun addSwitch(title: String, summary: String, checked: Boolean, onChange: (Boolean) -> Unit) {
        val row = row(title, summary)
        val switch = SwitchMaterial(this).apply {
            isChecked = checked
            setOnCheckedChangeListener { _, value -> onChange(value) }
        }
        row.addView(switch)
        container.addView(row)
        addDivider()
    }

    private fun row(title: String, summary: String): LinearLayout {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(4), dp(10), dp(4), dp(10))
        }
        row.addView(TextView(this).apply {
            text = title
            setTextColor(Color.WHITE)
            textSize = 15f
        })
        row.addView(TextView(this).apply {
            text = summary
            setTextColor(Color.parseColor("#9AA0A6"))
            textSize = 12f
            setPadding(0, dp(3), 0, 0)
        })
        return row
    }

    private fun addStatus(): TextView {
        val view = TextView(this).apply {
            setTextColor(Color.parseColor("#C5C5CA"))
            textSize = 13f
            setPadding(dp(4), dp(4), dp(4), dp(8))
        }
        container.addView(view)
        return view
    }

    private fun addButton(title: String, summary: String, onClick: () -> Unit) {
        val row = row(title, summary)
        val button = MaterialButton(this).apply {
            text = "Import"
            setTextColor(Color.WHITE)
            backgroundTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#313131"))
            setOnClickListener { onClick() }
        }
        row.addView(button)
        container.addView(row)
        addDivider()
    }

    private fun addDivider() {
        val divider = View(this).apply {
            setBackgroundColor(Color.parseColor("#2A2A2E"))
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1)
        }
        container.addView(divider)
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
