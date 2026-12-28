package com.example.joywithsollor

import android.content.Intent
import android.content.pm.ActivityInfo
import android.os.Bundle
import android.util.Log
import android.view.WindowManager
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.graphics.toColorInt
import androidx.core.view.WindowCompat
import androidx.lifecycle.ViewModelProvider
import org.json.JSONObject
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebExtensionController

class MainActivity : AppCompatActivity() {

    lateinit var runtime: GeckoRuntime
    lateinit var viewModel: TabsViewModel

    private var sollorPort: WebExtension.Port? = null
    private val pendingPortCommands = ArrayDeque<JSONObject>()
    private var lastPortAckAt: Long = 0L
    private var resumeProbeToken: Int = 0
    private val portHeartbeatHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private var portHeartbeatRunning = false
    private val portHeartbeatRunnable = object : Runnable {
        override fun run() {
            try {
                val p = sollorPort
                if (p != null) {
                    val hb = JSONObject()
                    hb.put("type", "HEARTBEAT")
                    p.postMessage(hb)
                    SLog.d(TAG, "PORT heartbeat")
                }
            } catch (e: Throwable) {}
            portHeartbeatHandler.postDelayed(this, 3000L)
        }
    }
    var onVideoError: ((String) -> Unit)? = null

    private fun queuePortCommand(msg: JSONObject, reason: String): Boolean {
        if (pendingPortCommands.size >= 64) {
            SLog.w(TAG, "PORT queue full, drop " + reason)
            return false
        }
        pendingPortCommands.addLast(msg)
        SLog.d(TAG, "PORT queued " + reason)
        return true
    }

    private fun flushPendingPortCommands() {
        val port = sollorPort ?: return
        while (pendingPortCommands.isNotEmpty()) {
            val msg = pendingPortCommands.first()
            try {
                port.postMessage(msg)
                pendingPortCommands.removeFirst()
                SLog.d(TAG, "PORT replay " + msg.optString("action", msg.optString("type")))
            } catch (e: Throwable) {
                SLog.w(TAG, "PORT replay failed: " + e.message)
                return
            }
        }
    }

    private fun dropPortAndReconnect(reason: String) {
        SLog.w(TAG, "PORT drop and reconnect: " + reason)
        val top = sollorPort
        sollorPort = null
        resumeProbeToken++
        try { top?.disconnect() } catch (e: Throwable) {}
        registerSollorExtension()
    }

    /** Отправить команду конкретной вкладке (или активной, если tabId < 0). */
    fun sendTabCommand(action: String, value: Float?, tabId: Long, frameId: Int = -1, value2: Float? = null): Boolean {
        val msg = JSONObject().apply {
            put("type", "TOGGLE_VIDEO")
            put("action", action)
            if (value != null) put("value", value.toDouble())
            if (value2 != null) put("value2", value2.toDouble())
            if (tabId >= 0) put("tabId", tabId)
            if (frameId >= 0) put("frameId", frameId)
        }
        val port = sollorPort
        if (port == null) {
            // Скраб-команды в очереди не имеют смысла: их таргеты уже устарели.
            if (action.startsWith("scrub_")) return false
            return queuePortCommand(msg, action)
        }
        return try {
            port.postMessage(msg)
            true
        } catch (e: Throwable) {
            sollorPort = null
            if (!action.startsWith("scrub_")) queuePortCommand(msg, action)
            false
        }
    }

    companion object {
        /** Последняя найденная аватарка сообщества (ВК) — из любого фрейма/вкладки. */
        @Volatile var lastAvatar: String = ""
        private var sharedRuntime: GeckoRuntime? = null

        private const val TAG = "Sollor"
        private const val EXTENSION_ID = "sollor@example.com"
        private const val EXTENSION_URI = "resource://android/assets/extensions/sollor/"
    }

    override fun onDestroy() {
        portHeartbeatRunning = false
        portHeartbeatHandler.removeCallbacks(portHeartbeatRunnable)
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
    }

    override fun onResume() {
        super.onResume()
        validatePortOnResume()
    }

    private fun validatePortOnResume() {
        val port = sollorPort
        if (port == null) {
            SLog.d(TAG, "extension port lost - reconnecting")
            registerSollorExtension()
            return
        }
        val sentAt = System.currentTimeMillis()
        val token = ++resumeProbeToken
        try {
            val hb = JSONObject()
            hb.put("type", "HEARTBEAT")
            port.postMessage(hb)
            SLog.d(TAG, "PORT resume probe")
        } catch (e: Throwable) {
            dropPortAndReconnect("resume probe send error: " + e.message)
            return
        }
        portHeartbeatHandler.postDelayed({
            if (token == resumeProbeToken && sollorPort != null && lastPortAckAt < sentAt) {
                dropPortAndReconnect("resume probe timeout")
            }
        }, 1500L)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SLog.d(TAG, "ACTIVITY_CREATE savedInstanceState=" + (savedInstanceState != null))
        setContentView(R.layout.activity_main)

        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(0xFF000000.toInt()))
        window.statusBarColor = "#000000".toColorInt()
        window.navigationBarColor = "#17171A".toColorInt()
        val ic = WindowCompat.getInsetsController(window, window.decorView)
        ic.isAppearanceLightStatusBars = false
        ic.isAppearanceLightNavigationBars = false

        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
            val attrs = window.attributes
            attrs.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT
            window.attributes = attrs
        }

        // Префы GeckoView применяются только через конфиг-файл (arguments
        // с --setpref не работают).
        val gvConfig = java.io.File(filesDir, "geckoview-config.yaml")
        runCatching {
            gvConfig.writeText(
                "prefs:\n" +
                "  dom.screenorientation.allow-lock: true\n" +
                "  media.videocontrols.enabled: false\n" +
                "  media.videocontrols.always.enabled: false\n" +
                "  media.autoplay.default: 0\n" +
                "  media.autoplay.blocking_policy: 0\n"
            )
        }
        val settingsBuilder = GeckoRuntimeSettings.Builder()
            .consoleOutput(BuildConfig.DEBUG)
            .configFilePath(gvConfig.absolutePath)
        if (BuildConfig.DEBUG) {
            // Только для отладки: иначе смешанный контент без предупреждений.
            settingsBuilder.allowInsecureConnections(GeckoRuntimeSettings.ALLOW_ALL)
        }
        val settings = settingsBuilder
            .preferredColorScheme(GeckoRuntimeSettings.COLOR_SCHEME_DARK)
            .build()
        trimCaches()
        val shared = sharedRuntime
        runtime = if (shared != null) shared else GeckoRuntime.create(this, settings).also { sharedRuntime = it }
        // Нативный OrientationDelegate (как в Firefox): сайт просит
        // screen.orientation.lock -> GeckoRuntime спрашивает приложение.
        runtime.orientationController.setDelegate(object : org.mozilla.geckoview.OrientationController.OrientationDelegate {
            override fun onOrientationLock(orientation: Int): org.mozilla.geckoview.GeckoResult<org.mozilla.geckoview.AllowOrDeny> {
                SLog.d(TAG, "ORIENT_LOCK native=$orientation local=" + localPlayerActive() +
                        " tabs=" + tabsOrientationActive())
                if (localPlayerActive() || tabsOrientationActive()) return org.mozilla.geckoview.GeckoResult.allow()
                lastSiteOrientationAt = System.currentTimeMillis()
                fallbackOrientationActive = false
                runOnUiThread { applyGeckoOrientation(orientation) }
                return org.mozilla.geckoview.GeckoResult.allow()
            }
            override fun onOrientationUnlock() {
                SLog.d(TAG, "ORIENT_UNLOCK native fallback=" + fallbackOrientationActive +
                        " local=" + localPlayerActive() + " tabs=" + tabsOrientationActive())
                if (localPlayerActive() || tabsOrientationActive()) return
                if (fallbackOrientationActive) {
                    SLog.d(TAG, "ORIENT_UNLOCK ignored (fallback orientation)")
                    return
                }
                runOnUiThread { applyFullscreenOrientation("portrait") }
            }
        })
        registerSollorExtension()
        if (!portHeartbeatRunning) {
            portHeartbeatRunning = true
            portHeartbeatHandler.postDelayed(portHeartbeatRunnable, 3000L)
        }

        viewModel = ViewModelProvider(this).get(TabsViewModel::class.java)
        viewModel.initFirstTab(runtime)
        supportFragmentManager.addOnBackStackChangedListener {
            if (supportFragmentManager.findFragmentByTag("tabs") == null) {
                tabsOrientationLocked = false
            }
        }
        viewModel.onTabsEmpty = { viewModel.createTab(TabsViewModel.HOME_URL, runtime) }
        viewModel.newTabUrl = getSharedPreferences("browser", 0)
            .getString("new_tab_url", null) ?: viewModel.newTabUrl
        handleDeepLink(intent)

        // Постоянные экраны: веб живёт всегда, плеер добавляется один раз и скрывается.
        viewModel.activeIndex.observe(this) { idx ->
            val tab = viewModel.tabs.value?.getOrNull(idx) ?: return@observe
            val fm = supportFragmentManager
            val web = fm.findFragmentByTag("web") as? MainFragment
            var lp = fm.findFragmentByTag("lp") as? LocalPlayerFragment
            if (tab.isLocal) {
                val created = lp == null
                if (lp == null) {
                    lp = LocalPlayerFragment.create(android.net.Uri.parse(tab.localUri))
                } else {
                    lp.resumeOrientation()
                }
                // Сначала показываем плеер, потом просим ориентацию: иначе веб успевает
                // применить portrait, пока fragment ещё hidden.
                fm.beginTransaction().apply {
                    if (created) add(R.id.fragmentContainer, lp, "lp") else show(lp)
                    web?.let { hide(it) }
                }.commitNowAllowingStateLoss()
                if (!created) lp?.openUri(android.net.Uri.parse(tab.localUri), false)
            } else {
                val showWeb = {
                    lp?.leaveLocalFullscreen()
                    fm.beginTransaction().apply {
                        lp?.let { hide(it) }
                        web?.let { show(it) }
                    }.commitNowAllowingStateLoss()
                }
                if (lp != null && !lp.isHidden) {
                    lp.suspendOrientationForExit()
                    requestPortraitThen(showWeb)
                } else {
                    showWeb()
                }
            }
        }

        if (savedInstanceState == null) {
            supportFragmentManager.beginTransaction()
                .replace(R.id.fragmentContainer, MainFragment(), "web")
                .commit()
        }

        logRoundedCorners()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (supportFragmentManager.backStackEntryCount > 0) {
                    supportFragmentManager.popBackStack()
                } else {
                    val session = viewModel.getActiveTab()?.session
                    if (session != null && GeckoSessionHelper.canGoBack(session)) {
                        session.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })
    }

    private fun registerSollorExtension() {
        runtime.webExtensionController.ensureBuiltIn(EXTENSION_URI, EXTENSION_ID)
            .accept({ ext ->
                if (ext == null) {
                    Log.e(TAG, "Extension failed to load")
                    return@accept
                }
                val portDelegate = object : WebExtension.PortDelegate {
                    override fun onPortMessage(message: Any, port: WebExtension.Port) {
                        handlePortMessage(message)
                    }
                    override fun onDisconnect(port: WebExtension.Port) {
                        if (port == sollorPort) sollorPort = null
                    }
                }
                val msgDelegate = object : WebExtension.MessageDelegate {
                    override fun onConnect(port: WebExtension.Port) {
                        sollorPort = port
                        lastPortAckAt = System.currentTimeMillis()
                        port.setDelegate(portDelegate)
                        SLog.d(TAG, "Extension port connected")
                        flushPendingPortCommands()
                    }
                    override fun onMessage(
                        nativeApp: String,
                        message: Any,
                        sender: WebExtension.MessageSender
                    ): GeckoResult<Any>? {
                        handlePortMessage(message)
                        return null
                    }
                }
                ext.setMessageDelegate(msgDelegate, "browser")
            }, { error -> Log.e(TAG, "Extension error: ${error?.message}") })
    }

    /** Логирует системные радиусы скруглений экрана и инсеты (для диагностики углов). */
    /** Обработка plllay://… из внешних приложений и ссылок. */
    private fun handleDeepLink(intent: android.content.Intent?) {
        handleDeepLinkUri(intent?.data)
    }

    /** Разбор plllay://… (вызывается и из адресной строки). */
    fun handleDeepLinkUri(uri: android.net.Uri?) {
        // plllay:// — отладочная/тестовая команда, в release не работает.
        if (!BuildConfig.DEBUG) return
        if (uri == null) return
        if (uri.scheme != "plllay") return
        val action = uri.host ?: return
        val url = uri.getQueryParameter("url")
        val prefs = getSharedPreferences("browser", 0)
        when (action.lowercase()) {
            "set" -> {
                val target = if (url.isNullOrBlank()) "https://google.com" else url
                prefs.edit().putString("new_tab_url", target).apply()
                viewModel?.newTabUrl = target
                SLog.d(TAG, "DEEPLINK set newTabUrl=$target")
                android.widget.Toast.makeText(this, "New tab: $target", android.widget.Toast.LENGTH_SHORT).show()
            }
            "fav" -> {
                if (!url.isNullOrBlank()) {
                    Favorites.add(this, url)
                    toastFav("Added to favorites")
                }
            }
            "unfav" -> {
                if (!url.isNullOrBlank()) {
                    Favorites.remove(this, url)
                    toastFav("Removed from favorites")
                }
            }
            "pin" -> {
                if (!url.isNullOrBlank()) {
                    val frag = supportFragmentManager.findFragmentById(R.id.fragmentContainer) as? MainFragment
                    val icon = (uri.getQueryParameter("icon") ?: "").ifBlank { frag?.currentAvatar().orEmpty() }
                    val title = uri.getQueryParameter("title") ?: ""
                    Pinned.set(this, url, title, icon)
                    SLog.d(TAG, "DEEPLINK pin url=$url icon=$icon")
                    notifyWeb("Pinned")
                }
            }
            "unpin" -> {
                Pinned.clear(this)
                SLog.d(TAG, "DEEPLINK unpin")
                notifyWeb("Unpinned")
            }
            else -> SLog.d(TAG, "DEEPLINK unknown action=$action")
        }
    }

    private fun notifyWeb(msg: String) {
        android.widget.Toast.makeText(this, msg, android.widget.Toast.LENGTH_SHORT).show()
        (supportFragmentManager.findFragmentById(R.id.fragmentContainer) as? MainFragment)?.refreshPinned()
    }

    private fun toastFav(msg: String) {
        android.widget.Toast.makeText(this, msg, android.widget.Toast.LENGTH_SHORT).show()
        (supportFragmentManager.findFragmentById(R.id.fragmentContainer) as? MainFragment)?.refreshFavorites()
    }

    /** Ограничивает разрастание кэшей: старые копии mpv и Gecko HTTP-кэш > 300 МБ. */
    private fun trimCaches() {
        runCatching {
            // остатки копий локальных видео
            cacheDir.listFiles()?.forEach { f ->
                if (f.name.startsWith("mpv_") && f.name.endsWith(".mp4")) f.delete()
            }
            // Gecko HTTP-кэш: удаляем содержимое cache2, если он разросся
            val prof = cacheDir.listFiles()?.firstOrNull { it.name.endsWith(".default") }
            val c2 = prof?.let { java.io.File(it, "cache2") }
            // Кэш Gecko НЕ чистим автоматически: удаление cache2 под работающим
            // рантаймом приводит к «чёрным» вкладкам и обрыву видео.
            if (c2 != null && c2.exists()) {
                var size = 0L
                c2.walkTopDown().forEach { if (it.isFile) size += it.length() }
                SLog.d(TAG, "cache2 size=" + (size / 1024 / 1024) + " MB")
            }
        }
    }

    private fun logRoundedCorners() {
        if (android.os.Build.VERSION.SDK_INT < 31) { SLog.d(TAG, "[INSETS] rounded corners: API < 31"); return }
        val v = window.decorView
        v.post {
            val ins = v.rootWindowInsets ?: return@post
            fun r(t: Int): Float = try {
                val c = ins.getRoundedCorner(t) ?: return -1f
                c.radius.toFloat()
            } catch (e: Throwable) { -1f }
            SLog.d(TAG, "[INSETS] rounded TL=${r(android.view.RoundedCorner.POSITION_TOP_LEFT)} " +
                    "TR=${r(android.view.RoundedCorner.POSITION_TOP_RIGHT)} " +
                    "BL=${r(android.view.RoundedCorner.POSITION_BOTTOM_LEFT)} " +
                    "BR=${r(android.view.RoundedCorner.POSITION_BOTTOM_RIGHT)} " +
                    "decor=${v.width}x${v.height} density=${resources.displayMetrics.density}")
        }
    }

    private var pendingPortraitAction: (() -> Unit)? = null
    private var tabsOrientationLocked = false

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        if (newConfig.orientation == android.content.res.Configuration.ORIENTATION_PORTRAIT) {
            val action = pendingPortraitAction ?: return
            pendingPortraitAction = null
            action()
        }
    }

    /** Выполнить переход только после реального применения portrait. */
    private fun requestPortraitThen(action: () -> Unit) {
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        if (resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_PORTRAIT) {
            action()
        } else {
            pendingPortraitAction = action
        }
    }

    /** Табы всегда portrait: их ориентация не должна меняться от веба/локального видео. */
    fun lockTabsPortrait() {
        tabsOrientationLocked = true
        if (requestedOrientation != ActivityInfo.SCREEN_ORIENTATION_PORTRAIT) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        }
    }

    private fun tabsOrientationActive(): Boolean =
        tabsOrientationLocked ||
            supportFragmentManager.findFragmentById(R.id.fragmentContainer) is TabsFragment

    /** Открыть экран табов: всегда сначала portrait, потом показываем табы. */
    fun openTabs() {
        tabsOrientationLocked = true
        (supportFragmentManager.findFragmentByTag("lp") as? LocalPlayerFragment)?.suspendOrientationForExit()
        requestPortraitThen {
            (supportFragmentManager.findFragmentByTag("lp") as? LocalPlayerFragment)?.leaveLocalFullscreen()
            supportFragmentManager.beginTransaction()
                .replace(R.id.fragmentContainer, TabsFragment(), "tabs")
                .addToBackStack(null)
                .commit()
        }
    }

    /** Выбор вкладки из экрана табов: сначала переключаем, потом закрываем табы. */
    fun selectTabFromTabs(pos: Int) {
        tabsOrientationLocked = false
        viewModel.switchTab(pos)
        supportFragmentManager.popBackStack()
    }

    /** Назад из локального видео: вернуться на веб-вкладку (или создать домашнюю). */
    fun backFromLocal() {
        (supportFragmentManager.findFragmentByTag("lp") as? LocalPlayerFragment)?.leaveLocalFullscreen()
        val tabs = viewModel.tabs.value.orEmpty()
        val idx = viewModel.activeIndex.value ?: 0
        val web = tabs.indexOfLast { !it.isLocal }
        if (web >= 0) {
            viewModel.switchTab(web)
        } else {
            viewModel.createTab(TabsViewModel.HOME_URL, runtime)
        }
    }

    /** Гарантированно показать браузер (закрыть экран табов, если он на экране). */
    fun showBrowserNow() {
        tabsOrientationLocked = false
        val fm = supportFragmentManager
        val cur = fm.findFragmentById(R.id.fragmentContainer)
        if (cur !is MainFragment) {
            fm.beginTransaction()
                .replace(R.id.fragmentContainer, MainFragment(), "web")
                .commitAllowingStateLoss()
        }
    }

    private fun handlePortMessage(message: Any) {
        val json = when (message) {
            is JSONObject -> message
            is Map<*, *> -> JSONObject().apply {
                message.forEach { (k, v) -> if (k != null) put(k.toString(), v) }
            }
            else -> return
        }

        when (json.optString("type")) {
            "HEARTBEAT_ACK" -> {
                lastPortAckAt = System.currentTimeMillis()
                SLog.d(TAG, "PORT heartbeat ack")
            }
            "PING" -> {
                try {
                    val pong = JSONObject()
                    pong.put("type", "PONG")
                    sollorPort?.postMessage(pong)
                } catch (e: Throwable) {}
            }
            "VIDEO_TAP" -> {
                runOnUiThread {
                    (supportFragmentManager.findFragmentById(R.id.fragmentContainer) as? MainFragment)
                        ?.onVideoTap()
                }
            }
            "VIDEO_SCROLL" -> {
                val scrolling = json.optBoolean("scrolling", false)
                runOnUiThread {
                    (supportFragmentManager.findFragmentById(R.id.fragmentContainer) as? MainFragment)
                        ?.onPageScroll(scrolling)
                }
            }
            "AVATAR" -> {
                val u = json.optString("url", "")
                if (u.isNotBlank() && u != lastAvatar) {
                    lastAvatar = u
                    SLog.d(TAG, "AVATAR " + u.take(90))
                    val pin = Pinned.get(this)
                    if (pin != null && pin.iconUrl.isBlank()) {
                        Pinned.set(this, pin.url, pin.title, u)
                        notifyWeb("")
                    }
                }
            }
            "VIDEO_INFO" -> {
                val tabId = json.optLong("tabId", -1L)
                val frameId = json.optInt("frameId", -1)
                val data = json.optJSONObject("data") ?: json
                runOnUiThread {
                    (supportFragmentManager.findFragmentById(R.id.fragmentContainer) as? MainFragment)
                        ?.onVideoInfo(data, tabId, frameId)
                }
            }
            "VIDEO_STATE" -> {
                if (json.has("error")) onVideoError?.invoke(json.optString("error"))
                else {
                    val st = json.optJSONObject("state")
                    val paused = if (st != null && st.has("paused")) st.optBoolean("paused") else null
                    val muted = if (st != null && st.has("muted")) st.optBoolean("muted") else null
                    (supportFragmentManager.findFragmentById(R.id.fragmentContainer) as? MainFragment)
                        ?.onVideoState(paused, muted)
                }
            }
        }
    }

    fun sendVideoValue(action: String, value: Float): Boolean {
        val msg = JSONObject().apply {
            put("type", "TOGGLE_VIDEO")
            put("action", action)
            put("value", value.toDouble())
        }
        val port = sollorPort
        if (port == null) {
            if (action.startsWith("scrub_")) return false
            return queuePortCommand(msg, action)
        }
        return try {
            port.postMessage(msg)
            true
        } catch (e: Throwable) {
            sollorPort = null
            if (!action.startsWith("scrub_")) queuePortCommand(msg, action)
            false
        }
    }

    fun sendVideoCommand(action: String): Boolean {
        val msg = JSONObject().apply {
            put("type", "TOGGLE_VIDEO")
            put("action", action)
        }
        val port = sollorPort
        if (port == null) {
            // Во время сна/фона командные кнопки не должны теряться:
            // откладываем до переподключения порта.
            return queuePortCommand(msg, action)
        }
        return try {
            port.postMessage(msg)
            true
        } catch (e: Throwable) {
            SLog.w(TAG, "PORT send failed: " + e.message)
            sollorPort = null
            onVideoError?.invoke("send error: ${e.message}")
            queuePortCommand(msg, action)
        }
    }

    fun toggleScrubberSide(): Boolean {
        val port = sollorPort ?: return false
        return try {
            port.postMessage(JSONObject().apply { put("type", "TOGGLE_SCRUBBER_SIDE") })
            true
        } catch (e: Throwable) { sollorPort = null; false }
    }

    fun reloadScripts(): Boolean {
        val port = sollorPort ?: return false
        return try {
            port.postMessage(JSONObject().apply { put("type", "RELOAD_SCRIPTS") })
            true
        } catch (e: Throwable) { sollorPort = null; false }
    }

    /** Единая точка смены ориентации в фулскрине + переворот по датчику. */
    private var fullscreenLandscape = false
    private var fallbackOrientationActive = false
    var lastSiteOrientationAt: Long = 0L
        private set
    private var orientListener: android.view.OrientationEventListener? = null

    private fun localPlayerActive(): Boolean {
        if (::viewModel.isInitialized && viewModel.getActiveTab()?.isLocal == true) return true
        val lp = supportFragmentManager.findFragmentByTag("lp") as? LocalPlayerFragment
        return lp != null && !lp.isHidden
    }

    private fun requestOrientationOnce(target: Int): Boolean {
        if (requestedOrientation == target) return false
        requestedOrientation = target
        return true
    }

    fun applyFullscreenOrientation(orientation: String?) {
        if (localPlayerActive() || tabsOrientationActive()) return
        when (orientation) {
            "landscape" -> {
                fullscreenLandscape = true
                requestOrientationOnce(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE)
                startOrientationSensor()
            }
            "portrait" -> {
                fullscreenLandscape = false
                stopOrientationSensor()
                requestOrientationOnce(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT)
            }
        }
    }

    fun setFallbackOrientationActive(active: Boolean) {
        fallbackOrientationActive = active
    }

    fun resetSiteOrientationLock() {
        lastSiteOrientationAt = 0L
    }

    /** Запрос ориентации от GeckoView (screen.orientation.lock на сайте). */
    fun applyGeckoOrientation(orientation: Int) {
        if (localPlayerActive() || tabsOrientationActive()) return
        when (orientation) {
            ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE,
            ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE,
            ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE,
            ActivityInfo.SCREEN_ORIENTATION_USER_LANDSCAPE -> {
                // Жёсткий ландскейп: SENSOR_LANDSCAPE при выключенном
                // автоповороте остаётся портретом. 180° делает наш сенсор.
                fullscreenLandscape = true
                requestOrientationOnce(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE)
                startOrientationSensor()
            }
            ActivityInfo.SCREEN_ORIENTATION_PORTRAIT,
            ActivityInfo.SCREEN_ORIENTATION_REVERSE_PORTRAIT,
            ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT,
            ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT -> {
                fullscreenLandscape = false
                stopOrientationSensor()
                requestOrientationOnce(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT)
            }
            else -> {
                requestOrientationOnce(orientation)
            }
        }
    }

    /** В фулскрине: только переворот 180°, саму ориентацию выбирает сайт/Gecko. */
    fun startFullscreenOrientationSensor() {
        fullscreenLandscape = true
        startOrientationSensor()
    }

    private fun startOrientationSensor() {
        if (orientListener == null) {
            orientListener = object : android.view.OrientationEventListener(this) {
                override fun onOrientationChanged(angle: Int) {
                    if (!fullscreenLandscape || angle == ORIENTATION_UNKNOWN) return
                    // ориентацию (портрет/ландскейп) выбирает сайт через Gecko;
                    // мы вмешиваемся только если он уже в ландскейпе.
                    if (resources.configuration.orientation != android.content.res.Configuration.ORIENTATION_LANDSCAPE) return
                    try {
                        // явный запрос игнорирует замок автоповорота
                        if (angle in 45..134) {
                            if (requestedOrientation != ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE)
                                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE
                        } else if (angle in 226..315) {
                            if (requestedOrientation != ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE)
                                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                        }
                    } catch (e: Throwable) {}
                }
            }
        }
        runCatching { orientListener?.enable() }
    }

    private fun stopOrientationSensor() {
        runCatching { orientListener?.disable() }
    }

    fun createNewTab() { viewModel.createTab(null, runtime) }

    fun goBackInActiveTab() {
        val session = viewModel.getActiveTab()?.session ?: return
        if (GeckoSessionHelper.canGoBack(session)) session.goBack()
        else viewModel.closeTab(viewModel.activeIndex.value ?: 0)
    }
}
