package com.example.joywithsollor

import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.fragment.app.Fragment

/** Экран локальных файлов: выбор через SAF, список выбранных. */
class LocalFilesFragment : Fragment() {

    private var list: LinearLayout? = null

    private val picker = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        uris.forEach { uri ->
            try {
                requireContext().contentResolver.takePersistableUriPermission(
                    uri, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            } catch (e: Throwable) {}
            if (!PickedFiles.items.contains(uri)) PickedFiles.items.add(uri)
        }
        render()
    }

    override fun onCreateView(
        inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?
    ): View = inflater.inflate(R.layout.fragment_local_files, container, false)

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        list = view.findViewById(R.id.localList)
        view.findViewById<ImageButton>(R.id.openLocalFile).setOnClickListener {
            picker.launch(arrayOf("video/*"))
        }
        view.findViewById<View>(R.id.localTitle).setOnClickListener {
            (activity as? MainActivity)?.onBackPressed()
        }
        render()
    }

    private fun render() {
        val box = list ?: return
        box.removeAllViews()
        if (PickedFiles.items.isEmpty()) return
        PickedFiles.items.forEach { uri ->
            val tv = TextView(requireContext()).apply {
                text = displayName(uri)
                setTextColor(0xFFFFFFFF.toInt())
                textSize = 16f
                setPadding(24, 32, 24, 32)
                setOnClickListener { openPlayer(uri) }
            }
            box.addView(tv)
        }
    }

    private fun openPlayer(uri: Uri) {
        val fm = parentFragmentManager
        val existing = fm.findFragmentByTag("localPlayer") as? LocalPlayerFragment
        if (existing != null && existing.isAdded) {
            existing.openUri(uri)
            fm.beginTransaction().hide(this).show(existing).commit()
        } else {
            fm.beginTransaction()
                .hide(this)
                .add(R.id.fragmentContainer, LocalPlayerFragment.create(uri), "localPlayer")
                .addToBackStack(null)
                .commit()
        }
    }

    private fun displayName(uri: Uri): String {
        return try {
            requireContext().contentResolver.query(uri, null, null, null, null)?.use { c ->
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (c.moveToFirst() && idx >= 0) c.getString(idx) else uri.lastPathSegment ?: "video"
            } ?: (uri.lastPathSegment ?: "video")
        } catch (e: Throwable) { uri.lastPathSegment ?: "video" }
    }
}

/** Список выбранных файлов (на время сессии приложения). */
object PickedFiles {
    val items = mutableListOf<Uri>()

    /** Сохранённые позиции и пауза: uri -> (ms, paused). */
    val positions = mutableMapOf<String, Pair<Long, Boolean>>()
}
