package com.example.joywithsollor

import android.content.Context
import java.io.File
import java.text.DateFormat
import java.util.Date

/** Per-game save-state files. Slot 0 is the automatic save, slots 1..5 are manual. */
object GameSaves {
    const val AUTO_SLOT = 0
    const val MAX_SLOT = 5

    fun dir(context: Context, gameKey: String): File =
        File(context.filesDir, "psx/states/$gameKey").apply { mkdirs() }

    fun file(stateDir: File, slot: Int): File =
        File(stateDir, if (slot == AUTO_SLOT) "auto.state" else "slot$slot.state")

    fun label(slot: Int): String =
        if (slot == AUTO_SLOT) "Auto-save" else "Slot $slot"

    fun describe(file: File): String {
        if (!file.exists()) return "Empty"
        val stamp = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT)
            .format(Date(file.lastModified()))
        val kb = (file.length() + 1023) / 1024
        return "$stamp · $kb KB"
    }
}
