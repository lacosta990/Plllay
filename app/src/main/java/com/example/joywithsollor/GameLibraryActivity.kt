package com.example.joywithsollor

import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageButton
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.floatingactionbutton.FloatingActionButton

/** Minimal local library for PS1 disc images. Images stay user-owned via persisted SAF URIs. */
class GameLibraryActivity : AppCompatActivity() {
    private lateinit var list: RecyclerView
    private lateinit var empty: TextView
    private lateinit var adapter: Adapter
    private var entries: MutableList<GameEntry> = ArrayList()

    private val addGames = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isNullOrEmpty()) return@registerForActivityResult
        val names = ArrayList<String>()
        for (uri in uris) {
            GameFiles.persistReadPermission(this, uri)
            names.add(LocalPlayerFragment.displayName(this, uri))
        }
        val main = GameFiles.chooseMainName(names)
        if (main.isEmpty()) {
            Toast.makeText(this, "Could not identify the game image", Toast.LENGTH_LONG).show()
            return@registerForActivityResult
        }
        val urisList = uris.map { it.toString() }
        val added = GameLibraryStore.add(this, urisList, main)
        SLog.d("Sollor", "GAME_LIBRARY add count=${uris.size} main=$main added=${added != null}")
        Toast.makeText(
            this,
            if (added != null) "Added: ${added.title}" else "Already in library",
            Toast.LENGTH_SHORT
        ).show()
        refresh()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_game_library)
        window.statusBarColor = android.graphics.Color.parseColor("#202020")
        window.navigationBarColor = android.graphics.Color.parseColor("#202020")

        list = findViewById(R.id.libraryList)
        empty = findViewById(R.id.libraryEmpty)
        list.layoutManager = LinearLayoutManager(this)
        adapter = Adapter()
        list.adapter = adapter

        findViewById<ImageButton>(R.id.libraryBack).setOnClickListener {
            SLog.d("Sollor", "GAME_LIBRARY back")
            finish()
        }
        findViewById<ImageButton>(R.id.librarySettings).setOnClickListener {
            SLog.d("Sollor", "GAME_LIBRARY settings")
            startActivity(Intent(this, PsxSettingsActivity::class.java))
        }
        findViewById<FloatingActionButton>(R.id.libraryAdd).setOnClickListener {
            SLog.d("Sollor", "GAME_LIBRARY add-click")
            addGames.launch(arrayOf("*/*"))
        }
        refresh()
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun refresh() {
        entries = GameLibraryStore.load(this)
        adapter.submit(entries)
        empty.visibility = if (entries.isEmpty()) View.VISIBLE else View.GONE
        list.visibility = if (entries.isEmpty()) View.GONE else View.VISIBLE
        SLog.d("Sollor", "GAME_LIBRARY refresh count=${entries.size}")
    }

    private fun launch(entry: GameEntry) {
        SLog.d("Sollor", "GAME_LIBRARY launch title=${entry.title} main=${entry.mainName}")
        GameActivity.start(this, ArrayList(entry.uris), entry.mainName)
    }

    private fun confirmRemove(entry: GameEntry) {
        AlertDialog.Builder(this)
            .setTitle("Remove from library?")
            .setMessage(entry.title)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Remove") { _, _ ->
                GameLibraryStore.remove(this, entry.id)
                val key = GameFiles.gameKey(entry.uris, entry.mainName)
                GameSaves.dir(this, key).deleteRecursively()
                GameSaves.dir(this, key + "_beetle").deleteRecursively()
                SLog.d("Sollor", "GAME_LIBRARY remove id=${entry.id}")
                refresh()
            }
            .show()
    }

    private inner class Adapter : RecyclerView.Adapter<Adapter.VH>() {
        private var items: List<GameEntry> = emptyList()

        fun submit(newItems: List<GameEntry>) {
            items = newItems
            notifyDataSetChanged()
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
            val view = LayoutInflater.from(parent.context)
                .inflate(R.layout.item_game, parent, false)
            return VH(view)
        }

        override fun onBindViewHolder(holder: VH, position: Int) {
            holder.bind(items[position])
        }

        override fun getItemCount(): Int = items.size

        inner class VH(view: View) : RecyclerView.ViewHolder(view) {
            private val title = view.findViewById<TextView>(R.id.gameTitle)
            private val subtitle = view.findViewById<TextView>(R.id.gameSubtitle)
            private val play = view.findViewById<ImageButton>(R.id.gamePlay)
            private val delete = view.findViewById<ImageButton>(R.id.gameDelete)

            fun bind(entry: GameEntry) {
                title.text = entry.title
                subtitle.text = "PS1 · " + entry.mainName
                itemView.setOnClickListener { launch(entry) }
                play.setOnClickListener { launch(entry) }
                delete.setOnClickListener { confirmRemove(entry) }
                itemView.setOnLongClickListener {
                    confirmRemove(entry)
                    true
                }
            }
        }
    }
}
