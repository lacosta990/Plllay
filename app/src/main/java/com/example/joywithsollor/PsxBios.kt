package com.example.joywithsollor

import android.content.Context
import android.net.Uri
import java.io.File

/** BIOS files are optional; the core falls back to HLE BIOS when the directory is empty. */
object PsxBios {
    fun dir(context: Context): File =
        File(context.filesDir, "psx/system").apply { mkdirs() }

    fun installed(context: Context): List<String> =
        dir(context).listFiles()?.map { it.name }?.sorted() ?: emptyList()

    fun import(context: Context, uri: Uri, displayName: String): File {
        val out = File(dir(context), displayName.replace('/', '_').ifBlank { "bios.bin" })
        val input = context.contentResolver.openInputStream(uri)
            ?: throw IllegalStateException("Cannot open BIOS file")
        input.use { ins -> out.outputStream().use { os -> ins.copyTo(os) } }
        return out
    }
}
