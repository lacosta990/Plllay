package com.example.joywithsollor

import org.mozilla.geckoview.GeckoSession

data class Tab(
    val id: Long,
    val session: GeckoSession,
    var title: String = "New Tab",
    var url: String = "",
    /** true — локальный видеофайл (вкладка плеера). */
    var isLocal: Boolean = false,
    var localUri: String = "",
    var positionMs: Long = 0L,
    var paused: Boolean = false
)