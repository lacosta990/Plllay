package com.example.joywithsollor

import android.content.Context
import android.net.Uri
import java.security.MessageDigest

/** Shared helpers for PS1 disc images. */
object GameFiles {
    private val extensions = listOf(".cue", ".chd", ".iso", ".pbp", ".bin", ".img")

    fun chooseMainName(names: List<String>): String {
        for (ext in extensions) {
            val found = names.firstOrNull { it.endsWith(ext, ignoreCase = true) }
            if (found != null) return found
        }
        return names.firstOrNull().orEmpty()
    }

    fun titleFromName(mainName: String): String {
        val base = mainName.substringBeforeLast('.', mainName)
        return base.replace('_', ' ').trim().ifBlank { mainName }
    }

    fun gameKey(uris: List<String>, mainName: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val input = uris.sorted().joinToString("|") + "|" + mainName
        val bytes = digest.digest(input.toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { String.format("%02x", it) }
    }

    fun persistReadPermission(context: Context, uri: Uri) {
        try {
            context.contentResolver.takePersistableUriPermission(
                uri, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
        } catch (_: Throwable) {
        }
    }
}
