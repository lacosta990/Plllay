package com.example.joywithsollor

import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Rect
import android.graphics.RenderEffect
import android.graphics.Shader
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.PixelCopy
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.core.graphics.toColorInt
import androidx.core.view.WindowCompat
import androidx.fragment.app.Fragment
import androidx.lifecycle.ViewModelProvider
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoView
import org.mozilla.geckoview.MediaSession

class MainFragment : Fragment() {

    private var geckoView: GeckoView? = null
    private var contentView: View? = null
    private var videoMarker: View? = null
    private var geckoResizeScheduled = false
    private var geckoBoundsScheduled = false
    private var geckoBoundsToken = 0
    private var urlInput: EditText? = null
    private var favButton: ImageButton? = null
    private var pinButton: ImageButton? = null
    private var localFilesButton: ImageButton? = null
    private var lastScrubSendAt: Long = 0L
    private var scrubWasInertia: Boolean = false
    private var scrubGestureSeq: Long = 0L
    private var scrubHeartbeatRunnable: Runnable? = null
    private var lastVelLogAt: Long = 0L
    private val scrubSamples = ArrayDeque<Pair<Double, Long>>()
    private var gestureStartedAt: Long = 0L
    private var gestureStartPos: Double = 0.0
    /** Последняя найденная аватарка сообщества (ВК) на странице. */
    private var lastAvatar: String = ""
    private var urlBar: View? = null
    private var videoArea: View? = null
    private var navBar: View? = null
    private var controlBar: View? = null
    private var controlSpacer: View? = null
    private var navSpacer: View? = null
    private var backButton: ImageButton? = null
    private var tabsButton: ImageButton? = null
    private var addTabButton: ImageButton? = null
    private var scrubberButton: ImageButton? = null
    private var reloadButton: ImageButton? = null
    private var barsToggleButton: ImageButton? = null
    private var barsRestoreButton: ImageButton? = null
    private var scrubModeButton: ImageButton? = null
    private var playPanelOverlay: View? = null
    private var playPanelTimecodeField: View? = null
    private var playPanelTimecodeName: TextView? = null
    private var playPanelNextTc: TextView? = null
    private var playPanelMute: ImageButton? = null
    private var playPanelRatio: TextView? = null
    private var playPanelPlay: ImageButton? = null
    private var playPanelRewind: TextView? = null
    private var playPanelForward: TextView? = null
    private var playPanelQuality: TextView? = null
    private var playPanelFullscreen: ImageButton? = null
    private var playPanelElapsed: TextView? = null
    private var playPanelRemaining: TextView? = null
    private var playPanelProgress: SeekBarView? = null
    private var playPanelRatioIndex = 0
    private var playPanelTcSec: List<Double> = emptyList()
    private var playPanelTcTexts: List<String> = emptyList()
    private var playPanelDur: Double = 0.0
    private var playPanelPos: Double = 0.0
    private val playPanelRatios = listOf("16:9", "4:3", "5:4")

    private var controlPlay: ImageButton? = null
    private var controlRewind: ImageButton? = null
    private var controlForward: ImageButton? = null
    private var controlMute: ImageButton? = null
    private var controlFullscreen: ImageButton? = null
    private var controlFit: ImageButton? = null
    private var controlZoom: ImageButton? = null
    private var scrubberView: ScrubberView? = null
    private var videoProgress: VideoProgressView? = null
    private var seekBar: SeekBarView? = null
    private var seekTimes: View? = null
    private var seekElapsed: TextView? = null
    private var seekRemaining: TextView? = null
    private var mainRow: android.widget.LinearLayout? = null
    private var swipeLayer: SwipeLayerView? = null
    private var swipeAccum: Double = 0.0
    private val SWIPE_MIN_PX = 60f
    private val TAP_MAX_PX = 24f
    private var seekBarLastPlaying: Boolean? = null
    private var draggingSeekBar = false
    private var pendingSeekFrac: Double? = null
    /** Цель перемотки: держим маркер, пока плеер не подтвердит. */
    private var targetSeekFrac: Double? = null
    private var targetSeekAt: Long = 0L
    private var scrubberInstantMode: Boolean = false

    /** Пока скраббер тянется/крутится — двигаем полосы за ним (без запросов). */
    private val syncBarsRunnable = object : Runnable {
        override fun run() {
            val s = scrubberView ?: return
            val dur = s.duration
            if (dur > 0.0) {
                val frac = (s.position / dur).coerceIn(0.0, 1.0)
                seekBar?.progress = frac
                videoProgress?.progress = frac
                updateSeekTimes(dur, frac * dur)
            }
            if (s.isInteracting) view?.postOnAnimation(this)
        }
    }
    /** Иконки синхронизируем со страницей только в этих случаях. */
    private var allowPausedSync = true
    private var allowMutedSync = true
    /** Иконки уже получили стартовое состояние для этого видео. */
    private var iconsInit = false
    /** До этого момента оверлеи не показываем (ждём перестройку раскладки). */
    private var overlaysShowAt: Long = 0L
    /** Единый флаг стороны: true — бары и скраббер слева. */
    private var barsOnLeft = false
    /** До этого момента оверлеи не показываем: раскладка ещё перестраивается. */
    private var seekBarFaded = false
    private var seekBarFadeScheduled = false
    private var clearFaded = false
    private var clearFadeScheduled = false
    /** Пользователь держит палец на полосе или скраббере — таймер не идёт. */
    private var barInteracting = false

    /** Выбор локального файла: регистрация обязана быть до onStart. */
    private val pickLocalFile = registerForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            try {
                requireContext().contentResolver.takePersistableUriPermission(
                    uri, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            } catch (e: Throwable) {}
            val name = LocalPlayerFragment.displayName(requireContext(), uri)
            (activity as? MainActivity)?.runtime?.let {
                viewModel.createLocalTab(uri.toString(), name, it)
            }
        }
    }
    /** Активен зум: остальные элементы и жесты заблокированы. */
    private var zoomActive = false
    private var zoomDownX = 0f
    private var zoomDownY = 0f
    private var zoomMoved = false
    private var zoomBaseTx = 0f
    private var crashed: Boolean = false
    private val pageStartedAt = mutableMapOf<Long, Long>()
    private var lastProbeTabId: Long = -1L
    private var lastProbeAt: Long = 0L
    private var recoveringTabId: Long = -1L
    private var recoveringAt: Long = 0L
    private var progressOverlay: View? = null
    private var scrubberOverlay: View? = null
    private var fsOverlay: View? = null
    private var fsScrim: View? = null
    private var fsControlBar: View? = null

    private lateinit var viewModel: TabsViewModel
    private var boundSession: GeckoSession? = null
    private var backCallback: OnBackPressedCallback? = null

    private var isPageFullscreen = false
    private var fsEnteredAt: Long = 0L
    private var isBarsHidden = false
    private var controlsFaded = false
    private var videoPaused: Boolean? = null
    private var videoMuted: Boolean? = null

    // Оптимистичное состояние: иконка меняется сразу, а подтверждение
    // от плеера ждём до 1.2 с, чтобы не мигала на рассинхроне.
    private var pendingPaused: Boolean? = null
    private var pendingMuted: Boolean? = null
    private var pendingPausedUntil: Long = 0L
    private var pendingMutedUntil: Long = 0L
    private var mismatchPaused: Boolean? = null
    private var mismatchMuted: Boolean? = null

    private val isLandscape: Boolean
        get() = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE

    companion object {
        private const val TAG = "Sollor"
        private const val KEY_HIDDEN = "sollor_bars_hidden"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        isBarsHidden = savedInstanceState?.getBoolean(KEY_HIDDEN, false) ?: false
        (activity as? MainActivity)?.onVideoError = { msg ->
            SLog.w(TAG, "video: " + msg)   // без системных уведомлений
            if (msg.contains("Receiving end does not exist") ||
                msg.contains("Could not establish connection")) {
                view?.post {
                    if (isAdded && isResumed) recoverDeadActiveTab()
                }
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(KEY_HIDDEN, isBarsHidden)
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, saved: Bundle?): View =
        FrameLayout(requireContext()).apply { setBackgroundColor(0xFF17171A.toInt()) }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        viewModel = ViewModelProvider(requireActivity()).get(TabsViewModel::class.java)
        inflateContent(view as FrameLayout)

        viewModel.activeIndex.observe(viewLifecycleOwner) { bind(it, false) }
        viewModel.closeTick.observe(viewLifecycleOwner) { bind(viewModel.activeIndex.value ?: 0, true) }
        // начальное состояние пина/избранного (после возврата back из табов и т.п.)
        refreshPinned()
        refreshFavorites()
    }

    override fun onResume() {
        super.onResume()
        view?.postDelayed({
            if (isAdded && isResumed) probeActiveTabIfStale(force = true)
        }, 900L)
    }

    override fun onStop() {
        if (rateHoldActive || rateHoldLatched) {
            rateHoldActive = false
            rateHoldLatched = false
            rateBadge?.hide()
            sendVideo("rate_hold_end")
        }
        super.onStop()
    }

    override fun onDestroyView() {
        rateHoldActive = false
        rateHoldLatched = false
        rateBadge?.hide()
        rateBadge = null
        (activity as? MainActivity)?.onVideoError = null
        backCallback?.remove()
        backCallback = null
        boundSession = null
        // View этого фрагмента уничтожается (например, при открытии табов).
        // GeckoView жил в root этой view; при возврате нужен новый GeckoView,
        // иначе старый окажется detached и новые вкладки будут пустыми.
        geckoView = null
        contentView = null
        videoMarker = null
        geckoBoundsScheduled = false
        geckoResizeScheduled = false
        geckoBoundsToken++
        super.onDestroyView()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val root = view as? FrameLayout ?: return
        // Firefox-модель: при повороте не пересоздаём chrome и не двигаем
        // GeckoView; меняем только ориентацию/размеры существующих view.
        if (geckoView == null || contentView == null || geckoView?.parent !== root) {
            val reusedGecko = inflateContent(root)
            bind(viewModel.activeIndex.value ?: 0, !reusedGecko)
        } else {
            applyResponsiveLayout()
            applyBars()
            renderIcons()
            updatePlayPanelVisibility()
        }
        if (isPageFullscreen && prefs.getBoolean("cover", false)) {
            coverVideoId = ""
            view?.postDelayed({ if (isPageFullscreen) sendVideo("cover_on") }, 180)
        }
        logUi("configChanged")
        view?.postDelayed({
            if (!isAdded) return@postDelayed
            applyOverlayLayout()
            logUi("configRelayout gv=${geckoView?.width}x${geckoView?.height}")
        }, 120)
    }

    /** Коалесцирует промежуточные layout-проходы и применяет только финальные границы. */
    private fun scheduleGeckoBoundsSync() {
        if (geckoBoundsScheduled) return
        geckoBoundsScheduled = true
        val token = ++geckoBoundsToken
        view?.postDelayed({
            if (token != geckoBoundsToken) return@postDelayed
            geckoBoundsScheduled = false
            syncGeckoBounds()
        }, 60L)
    }

    /** Ставит постоянный GeckoView ровно под слот видео в актуальной разметке. */
    private fun syncGeckoBounds() {
        val root = view as? FrameLayout ?: return
        val marker = videoMarker ?: return
        val gv = geckoView ?: return
        if (marker.width <= 0 || marker.height <= 0) return
        val ml = IntArray(2)
        val rl = IntArray(2)
        marker.getLocationInWindow(ml)
        root.getLocationInWindow(rl)
        val x = ml[0] - rl[0]
        val y = ml[1] - rl[1]
        val lp = gv.layoutParams as? FrameLayout.LayoutParams
            ?: FrameLayout.LayoutParams(marker.width, marker.height)
        if (lp.width == marker.width && lp.height == marker.height &&
            lp.leftMargin == x && lp.topMargin == y && lp.gravity == (Gravity.TOP or Gravity.LEFT)) return
        lp.width = marker.width
        lp.height = marker.height
        lp.leftMargin = x
        lp.topMargin = y
        lp.gravity = Gravity.TOP or Gravity.LEFT
        gv.layoutParams = lp
    }

    private fun inflateContent(root: FrameLayout): Boolean {
        rateBadge?.hide()
        rateBadge = RateHoldBadge(requireActivity())

        // GeckoView живёт непосредственно в root и НЕ пересоздаётся при
        // переинфляции portrait/landscape. Иначе SurfaceView пересоздаёт
        // поверхность, и YouTube останавливает/пересоздаёт видео.
        contentView?.let { root.removeView(it) }
        contentView = null
        val oldGecko = geckoView
        val reusedGecko = oldGecko != null && oldGecko.parent === root
        if (!reusedGecko) {
            // Старый GeckoView мог остаться в уже уничтоженной root-view
            // после возврата с табов. Его нельзя переиспользовать в новом root.
            if (oldGecko != null) {
                (oldGecko.parent as? ViewGroup)?.removeView(oldGecko)
            }
            geckoView = GeckoView(requireContext()).apply {
                setBackgroundColor(0xFF17171A.toInt())
            }
            root.addView(geckoView, 0, FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT))
        }

        val content = layoutInflater.inflate(R.layout.fragment_main, root, false)
        contentView = content
        content.background = null
        content.findViewById<View>(R.id.mainRow)?.background = null
        root.addView(content)

        val placeholder = content.findViewById<View>(R.id.geckoSlot)
        videoMarker = placeholder
        placeholder?.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> scheduleGeckoBoundsSync() }
        geckoView?.setBackgroundColor(0xFF17171A.toInt())
        // Скругления веб-контейнера: без тени и elevation
        geckoView?.outlineProvider = object : android.view.ViewOutlineProvider() {
            override fun getOutline(v: android.view.View, outline: android.graphics.Outline) {
                outline.setRoundRect(0, 0, v.width, v.height, 24f)
            }
        }
        geckoView?.clipToOutline = true
        geckoView?.elevation = 0f
        urlInput = content.findViewById(R.id.urlInput)
        favButton = content.findViewById(R.id.favButton)
        pinButton = content.findViewById(R.id.pinButton)
        localFilesButton = content.findViewById(R.id.localFilesButton)
        pinButton?.setOnClickListener {
            val pin = Pinned.get(requireContext()) ?: return@setOnClickListener
            (activity as? MainActivity)?.showBrowserNow()
            viewModel.createTab(pin.url, (activity as? MainActivity)?.runtime ?: return@setOnClickListener)
        }
        // Текст адреса: 50% прозрачности, когда поле не в фокусе
        urlInput?.setOnFocusChangeListener { _, hasFocus ->
            urlInput?.setTextColor(if (hasFocus) 0xFFFFFFFF.toInt() else 0x80FFFFFF.toInt())
        }
        // начальный цвет — по фактическому состоянию фокуса
        urlInput?.setTextColor(if (urlInput?.hasFocus() == true) 0xFFFFFFFF.toInt() else 0x80FFFFFF.toInt())
        favButton?.setOnClickListener {
            val cur = viewModel.getActiveTab()?.url.orEmpty()
            if (cur.isNotBlank() && !cur.startsWith("about:")) {
                val added = Favorites.toggle(requireContext(), cur, viewModel.getActiveTab()?.title.orEmpty())
                SLog.d(TAG, "FAV toggle url=$cur added=$added")
                refreshFavorites()
                android.widget.Toast.makeText(requireContext(),
                    if (added) "В избранное" else "Из избранного",
                    android.widget.Toast.LENGTH_SHORT).show()
            }
        }
        favButton?.setOnLongClickListener {
            val tab = viewModel.getActiveTab()
            val cur = tab?.url.orEmpty()
            if (cur.isNotBlank() && Favorites.containsNorm(requireContext(), cur)) {
                val icon = currentAvatar()
                Pinned.set(requireContext(), cur, tab?.title.orEmpty(), icon)
                refreshPinned()
                SLog.d(TAG, "FAV long press -> pin url=$cur")
                android.widget.Toast.makeText(requireContext(), "Закреплено", android.widget.Toast.LENGTH_SHORT).show()
            }
            true
        }
        urlBar = content.findViewById(R.id.urlBar)
        videoArea = content.findViewById(R.id.videoArea)
        navBar = content.findViewById(R.id.navBar)
        controlBar = content.findViewById(R.id.controlBar)
        controlSpacer = content.findViewById(R.id.controlSpacer)
        navSpacer = content.findViewById(R.id.navSpacer)
        backButton = content.findViewById(R.id.backButton)
        tabsButton = content.findViewById(R.id.tabsButton)
        addTabButton = content.findViewById(R.id.addTabButton)
        scrubberButton = content.findViewById(R.id.scrubberSideButton)
        reloadButton = content.findViewById(R.id.reloadScriptsButton)
        barsToggleButton = content.findViewById(R.id.barsToggleButton)
        barsRestoreButton = content.findViewById(R.id.barsRestoreButton)
        scrubModeButton = content.findViewById(R.id.scrubModeButton)

        playPanelOverlay = content.findViewById(R.id.playPanelOverlay)
        playPanelTimecodeField = content.findViewById(R.id.playPanelTimecodeField)
        playPanelTimecodeName = content.findViewById(R.id.playPanelTimecodeName)
        playPanelNextTc = content.findViewById(R.id.playPanelNextTc)
        playPanelMute = content.findViewById(R.id.playPanelMute)
        playPanelRatio = content.findViewById(R.id.playPanelRatio)
        playPanelPlay = content.findViewById(R.id.playPanelPlay)
        playPanelRewind = content.findViewById(R.id.playPanelRewind)
        playPanelForward = content.findViewById(R.id.playPanelForward)
        playPanelQuality = content.findViewById(R.id.playPanelQuality)
        playPanelFullscreen = content.findViewById(R.id.playPanelFullscreen)
        playPanelElapsed = content.findViewById(R.id.playPanelElapsed)
        playPanelRemaining = content.findViewById(R.id.playPanelRemaining)
        playPanelProgress = content.findViewById(R.id.playPanelProgress)

        controlPlay = content.findViewById(R.id.controlPlay)
        controlRewind = content.findViewById(R.id.controlRewind)
        controlForward = content.findViewById(R.id.controlForward)
        controlMute = content.findViewById(R.id.controlMute)
        controlFullscreen = content.findViewById(R.id.controlFullscreen)
        controlFit = content.findViewById(R.id.controlFit)
        controlZoom = content.findViewById(R.id.controlZoom)
        scrubberView = content.findViewById(R.id.scrubberView)
        scrubModeButton?.setOnClickListener { setScrubberInstantMode(!scrubberInstantMode) }
        scrubberView?.useFastSlowFast = true
        scrubberView?.profileMaxDurationSec = 2.0f
        videoProgress = content.findViewById(R.id.videoProgress)
        seekBar = content.findViewById(R.id.seekBar)
        seekTimes = content.findViewById(R.id.seekTimes)
        seekElapsed = content.findViewById(R.id.seekElapsed)
        seekRemaining = content.findViewById(R.id.seekRemaining)
        seekTimes?.layoutDirection = View.LAYOUT_DIRECTION_LTR
        swipeLayer = content.findViewById(R.id.swipeLayer)
        // Жесты ловим на самом GeckoView: слой-оверлей не отрисовывался
        var touchDownX = 0f
        var touchDownY = 0f
        var swipeActive = false
        geckoView?.setOnTouchListener { _, ev ->
            if (zoomActive) return@setOnTouchListener true
            if (!isPageFullscreen) return@setOnTouchListener false
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    touchDownX = ev.x; touchDownY = ev.y; swipeActive = false
                    false
                }
                android.view.MotionEvent.ACTION_UP -> {
                    val dx = ev.x - touchDownX
                    val dy = ev.y - touchDownY
                    if (Math.abs(dx) > SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy)) {
                        val dir = if (dx < 0) 1 else -1   // влево — следующая метка
                        SLog.d(TAG, "gesture swipe dir=$dir dx=$dx")
                        (requireActivity() as? MainActivity)
                            let { sendVideoValue("timecode", dir.toFloat()) }
                        true
                    } else if (Math.abs(dx) < TAP_MAX_PX && Math.abs(dy) < TAP_MAX_PX) {
                        SLog.d(TAG, "gesture tap")
                        onVideoTap()
                        sendVideo("play-pause")
                        true
                    } else false
                }
                else -> false
            }
        }

        swipeLayer?.onTap = {
            onVideoTap()
            // явный признак, что слой жив: пауза/воспроизведение
            if (isPageFullscreen) sendVideo("play-pause")
            SLog.d(TAG, "swipe layer tap -> pause toggle")
        }
        swipeLayer?.onSwipeStart = {
            swipeAccum = 0.0
            SLog.d(TAG, "swipe start")
        }
        swipeLayer?.onSwipeMove = { /* направление определим на отпускании */ }
        swipeLayer?.onSwipeEnd = { totalFrac ->
            if (isPageFullscreen) {
                val dir = if (totalFrac < 0f) 1 else -1   // влево — следующая метка
                SLog.d(TAG, "swipe end dir=$dir frac=$totalFrac")
                (requireActivity() as? MainActivity)
                    let { sendVideoValue("timecode", dir.toFloat()) }
            }
            swipeAccum = 0.0
        }
        mainRow = content.findViewById(R.id.mainRow)
        // Любое изменение размеров области видео → пересчёт оверлея.
        // Единственный надёжный триггер: не зависит от списка событий.
        videoArea?.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, or_, ob ->
            if (l != ol || t != ot || r != or_ || b != ob) applyOverlayLayout()
        }
        // разметка новая — прошлый кэш иконок недействителен
        lastIconState = null
        (content as? android.view.ViewGroup)?.clipChildren = false
        scrubberOverlay = content.findViewById(R.id.scrubberOverlay)
        (scrubberOverlay as? android.view.ViewGroup)?.clipChildren = false
        fsScrim = content.findViewById(R.id.fsScrim)
        fsControlBar = content.findViewById(R.id.fsControlBar)
        content.findViewById<ImageButton>(R.id.fsPlay)?.setOnClickListener { sendVideo("play-pause") }
        content.findViewById<ImageButton>(R.id.fsForward)?.setOnClickListener { sendVideoValue("forward", 30f) }
        bindRateHold(content.findViewById(R.id.fsForward), content.findViewById(R.id.fsPlay))
        content.findViewById<ImageButton>(R.id.fsRewind)?.setOnClickListener { sendVideo("rewind") }
        content.findViewById<ImageButton>(R.id.fsCover)?.setOnClickListener { toggleCover() }
        content.findViewById<ImageButton>(R.id.fsFullscreen)?.setOnClickListener {
            if (isPageFullscreen) exitFullscreenNative() else sendVideo("fullscreen")
        }


        // Зум: нажал и держишь → 1.5×, отпустил → назад
        fun bindZoom(btn: ImageButton?) {
            btn?.setOnTouchListener { _, ev ->
                when (ev.actionMasked) {
                    android.view.MotionEvent.ACTION_DOWN -> {
                        SLog.d(TAG, "ZOOM down, send zoom")
                        zoomDownX = ev.rawX
                        zoomDownY = ev.rawY
                        zoomMoved = false
                        zoomActive = true
                        val act = requireActivity() as? MainActivity
                        // Как и pan/release — адресуем владельцу видео, а не
                        // «активной вкладке» (она может быть уже другой).
                        sendVideoValue("zoom", 1.5f)
                        // В clear view места для пальца в сторону баров нет:
                        // стартуем уже смещёнными в противоположную сторону.
                        zoomBaseTx = 0f
                        if (isLandscape && isBarsHidden) {
                            val startTx = if (barsOnLeft) 18.75f else -18.75f
                            zoomBaseTx = startTx
                            sendVideoValue("zoom_pan_x", startTx)
                        }
                        setControlsEnabled(false)
                        true
                    }
                    android.view.MotionEvent.ACTION_MOVE -> {
                        val dx = ev.rawX - zoomDownX
                        val dy = ev.rawY - zoomDownY
                        if (Math.abs(dx) > 4f || Math.abs(dy) > 4f) zoomMoved = true
                        val w = (scrubberOverlay?.width ?: 0).coerceAtLeast(1).toFloat()
                        val h = (scrubberOverlay?.height ?: 0).coerceAtLeast(1).toFloat()
                        // scale 1.5 → максимум 25% размера; горизонталь — 75% от него
                        val tx = (zoomBaseTx - dx / w * 200f).coerceIn(-18.75f, 18.75f)
                        val ty = (-dy / h * 100f).coerceIn(-25f, 25f)
                        val act = requireActivity() as? MainActivity
                        sendVideoValue("zoom_pan_x", tx)
                        sendVideoValue("zoom_pan_y", ty)
                        true
                    }
                    android.view.MotionEvent.ACTION_UP,
                    android.view.MotionEvent.ACTION_CANCEL -> {
                        SLog.d(TAG, "ZOOM up, reset")
                        zoomActive = false
                        (requireActivity() as? MainActivity)
                            ?.let { sendVideoValue("zoom", 0f) }
                        setControlsEnabled(true)
                        true
                    }
                    else -> true
                }
            }
        }
        bindZoom(content.findViewById(R.id.controlZoom))
        bindZoom(content.findViewById(R.id.fsZoom))

        backButton?.setOnClickListener {
            (requireActivity() as? MainActivity)?.goBackInActiveTab()
            view?.postDelayed({ updateBack() }, 150)
        }
        addTabButton?.setOnClickListener {
            forcePortraitIfFsLandscape()
            (requireActivity() as? MainActivity)?.createNewTab()
        }
        // «папка»: сразу системный выбор файла (лаунчер зарегистрирован в поле класса)
        content.findViewById<ImageButton>(R.id.localFilesButton)?.setOnClickListener {
            pickLocalFile.launch(arrayOf("video/*"))
        }

        tabsButton?.setOnClickListener {
            (requireActivity() as? MainActivity)?.openTabs()
        }
        scrubberButton?.setOnClickListener {
            val newSideLeft = !barsOnLeft
            barsOnLeft = newSideLeft
            scrubberView?.sideLeft = newSideLeft
            updateSideIcon()
            prefs.edit().putBoolean("scrubber_left", newSideLeft).apply()
            // В портрете бары снизу — двигается ТОЛЬКО скраббер
            if (isLandscape) {
                // направление меняем ВНУТРИ анимации, иначе раскладка прыгает сразу
                animateBarsToSide(newSideLeft)
            } else {
                applyOverlayLayout()
            }
            applyFsOverlay()
        applyControlTint()
            // сообщаем странице, чтобы её скраббер (если включён) тоже переехал
            (requireActivity() as? MainActivity)?.toggleScrubberSide()
        }
        reloadButton?.setOnLongClickListener {
            // долгое нажатие — скачать/обновить скрипты
            if ((requireActivity() as? MainActivity)?.reloadScripts() != true)
                SLog.w(TAG, "extension not ready")
            true
        }
        reloadButton?.setOnClickListener {
            // короткое нажатие — обновить страницу, даже если она упала
            val activity = requireActivity() as? MainActivity ?: return@setOnClickListener
            val idx = viewModel.activeIndex.value ?: 0
            if (crashed || boundSession == null) {
                if (viewModel.recreateTab(idx, activity.runtime)) {
                    boundSession = null
                    bind(idx, true)
                }
            } else {
                boundSession?.reload()
                probeActiveTabIfStale(force = true)
            }
        }
        barsToggleButton?.setOnClickListener { setBarsStage(1) }
        barsRestoreButton?.setOnClickListener { setBarsStage(0) }

        playPanelPlay?.setOnClickListener { sendVideo("play-pause") }
        playPanelRewind?.setOnClickListener { sendVideoValue("rewind", 15f) }
        playPanelForward?.setOnClickListener { sendVideoValue("forward", 15f) }
        bindRateHold(playPanelForward, playPanelPlay)
        playPanelQuality?.setOnClickListener { sendVideo("vk_quality") }
        playPanelFullscreen?.setOnClickListener {
            sendVideo("vk_fs_prepare")
            view?.postDelayed({ dispatchNativeTap(80f, 80f) }, 140L)
        }
        playPanelTimecodeField?.setOnClickListener { sendVideo("vk_timecodes") }
        playPanelNextTc?.text = if (isRussianLocale()) "Далее" else "Next"
        playPanelMute?.setOnClickListener { sendVideo("mute") }
        playPanelNextTc?.setOnClickListener {
            val dur = playPanelDur
            val next = playPanelTcSec.firstOrNull { it > playPanelPos + 0.5 }
            if (dur > 0.0 && next != null) {
                sendVideoValue("seek_frac", (next / dur).toFloat())
            }
        }
        playPanelRatio?.setOnClickListener {
            playPanelRatioIndex = (playPanelRatioIndex + 1) % playPanelRatios.size
            playPanelRatio?.text = playPanelRatios[playPanelRatioIndex]
            sendVideoValue("vk_ratio", playPanelRatioIndex.toFloat())
        }
        playPanelProgress?.onSeek = { frac, up ->
            if (up) sendVideoValue("seek_frac", frac.toFloat())
        }

        controlPlay?.setOnClickListener { traceTap("controlPlay"); sendVideo("play-pause") }
        controlRewind?.setOnClickListener { SLog.d(TAG, "tap rewind"); sendVideo("rewind") }
        controlForward?.setOnClickListener { SLog.d(TAG, "tap forward"); sendVideoValue("forward", 30f) }
        bindRateHold(controlForward, controlPlay)
        controlMute?.setOnClickListener { SLog.d(TAG, "tap mute"); sendVideo("mute") }
        controlFullscreen?.setOnClickListener {
            SLog.d(TAG, "tap fullscreen")
            // Только настоящий Fullscreen API сайта; адресуем владельцу видео.
            if (isPageFullscreen) exitFullscreenNative() else sendVideo("fullscreen")
        }
        controlFit?.setOnClickListener { toggleCover() }

        barsOnLeft = prefs.getBoolean("scrubber_left", false)
        scrubberView?.sideLeft = barsOnLeft
        updateSideIcon()
        renderIcons()

        scrubberView?.seekDuringInertia = true
        scrubberView?.onSeekStart = {
            lastScrubMode = ""
            barInteracting = true
            // первый scrub_target жеста отправляем сразу, без ожидания 100мс
            lastScrubSendAt = 0L
            scrubGestureSeq++
            scrubSamples.clear()
            scrubSamples.add(gestureStartPos.let { (scrubberView?.position ?: 0.0) to System.currentTimeMillis() })
            gestureStartedAt = System.currentTimeMillis()
            gestureStartPos = scrubberView?.position ?: 0.0
            scrubWasInertia = false
            SLog.d(TAG, "SCRUB start id=" + scrubGestureSeq + " pos=" + gestureStartPos)
            if (!scrubberInstantMode) {
                startScrubHeartbeat()
                sendVideoValue("scrub_begin", scrubGestureSeq.toFloat())
            } else {
                stopScrubHeartbeat()
            }
            targetSeekFrac = null
            view?.postOnAnimation(syncBarsRunnable)
            scrubberOverlay?.visibility = View.VISIBLE
            if (isBarsHidden && !clearFaded) scheduleFadeTimers(videoPaused == false)
        }
        scrubberView?.onSeek = { time ->
            // только визуально: полосы двигаются за скраббером, плеер не дёргаем
            val dur = scrubberView?.duration ?: 0.0
            if (dur > 0.0) {
                updateSeekTimes(dur, time)
                val frac = (time / dur).coerceIn(0.0, 1.0)
                seekBar?.progress = frac
                videoProgress?.progress = frac
                pendingSeekFrac = frac
                // Живое превью: вперёд — rate, назад — seek. Скорость цели
                // считаем здесь (натив), страница только исполняет.
                val nowMs = System.currentTimeMillis()
                val inInertia = scrubberView?.inInertia == true
                if (inInertia != scrubWasInertia) {
                    scrubWasInertia = inInertia
                    lastScrubSendAt = 0L
                    if (inInertia) stopScrubHeartbeat()
                }
                // Скорость — по скользящему окну 200мс; время удержания не учитываем.
                var vel = 0.0
                if (inInertia) {
                    vel = (scrubberView?.inertiaVelocitySecPerSec ?: 0.0).coerceIn(-40.0, 40.0)
                } else {
                    if (scrubSamples.isNotEmpty() && nowMs - scrubSamples.last().second > 250L) {
                        scrubSamples.clear()   // был idle/удержание — baseline заново
                    }
                    scrubSamples.add(time to nowMs)
                    while (scrubSamples.size > 2 && nowMs - scrubSamples.first().second > 200L) {
                        scrubSamples.removeFirst()
                    }
                    if (scrubSamples.size >= 2) {
                        val first = scrubSamples.first(); val last = scrubSamples.last()
                        val dt = (last.second - first.second) / 1000.0
                        if (dt > 0.0) vel = ((last.first - first.first) / dt).coerceIn(-40.0, 40.0)
                    }
                }
                if (nowMs - lastVelLogAt > 300L) {
                    lastVelLogAt = nowMs
                    SLog.d(TAG, "SCRUB vel id=" + scrubGestureSeq + " samples=" + scrubSamples.size +
                            " vel=" + String.format("%.2f", vel) + " inertia=" + inInertia)
                }
                // Как в 11.63: target 40мс и нативная скорость для инерции.
                if (!scrubberInstantMode && nowMs - lastScrubSendAt >= 40) {
                    lastScrubSendAt = nowMs
                    val act = requireActivity() as? MainActivity
                    val actName = if (inInertia) "scrub_target_i" else "scrub_target"
                    act?.sendTabCommand(actName, frac.toFloat(), -1L, -1, vel.toFloat())
                }
            }
        }
        scrubberView?.onSeekEnd = {
            barInteracting = false
            stopScrubHeartbeat()
            scrubSamples.clear()
            SLog.d(TAG, "SCRUB end id=" + scrubGestureSeq)
            val endPos = scrubberView?.position ?: 0.0
            run {
                val now = System.currentTimeMillis()
                val dur = scrubberView?.duration ?: 0.0
                val dtMs = now - gestureStartedAt
                val deltaSec = endPos - gestureStartPos
                val speed = if (dtMs > 0) deltaSec / (dtMs / 1000.0) else 0.0
                SLog.d(TAG, "GESTURE dur=" + dtMs + "ms delta=" + String.format("%.1f", deltaSec) +
                        "s speed=" + String.format("%.1f", speed) + "s/s durVideo=" + String.format("%.0f", dur))
            }
            if (scrubberInstantMode) {
                val frac = pendingSeekFrac
                if (frac != null && (scrubberView?.duration ?: 0.0) > 0.0) {
                    targetSeekFrac = frac
                    targetSeekAt = System.currentTimeMillis()
                    SLog.d(TAG, "instant seek commit=$frac")
                    (requireActivity() as? MainActivity)
                        ?.let { sendVideoValue("seek_frac", frac.toFloat()) }
                }
                pendingSeekFrac = null
            }
            // Rate-превью: финальный seek решает page по buffered.
            val ratePreview = !scrubberInstantMode && (lastScrubMode == "rate" ||
                (lastScrubMode.isEmpty() && endPos > gestureStartPos))
            val frac = pendingSeekFrac
            if (ratePreview) {
                if (frac != null) sendVideoValue("scrub_end", frac.toFloat()) else sendVideo("scrub_end")
                SLog.d(TAG, "rate preview end mode=" + lastScrubMode +
                        " endPos=" + String.format("%.2f", endPos) +
                        " frac=" + (frac?.let { String.format("%.3f", it) } ?: "-"))
                scrubberView?.cancelExpectedSeek()
                targetSeekFrac = null
                targetSeekAt = 0L
            } else if (!scrubberInstantMode) {
                sendVideo("scrub_end")
                if (frac != null && (scrubberView?.duration ?: 0.0) > 0.0) {
                    targetSeekFrac = frac
                    targetSeekAt = System.currentTimeMillis()
                    SLog.d(TAG, "seek_frac commit=$frac")
                    (requireActivity() as? MainActivity)
                        ?.let { sendVideoValue("seek_frac", frac.toFloat()) }
                }
            }
            pendingSeekFrac = null
        }

        // Горизонтальная полоса: перемотка одним запросом на отпускании
        seekBar?.onSeek = { frac, final ->
            val dur = scrubberView?.duration ?: 0.0
            updateSeekTimes(dur, frac * dur)
            barInteracting = !final
            if (!final) {
                // пока тянешь полосу — таймер прозрачности не идёт
                cancelFadeTimers()
                targetSeekFrac = null
                if (!(isBarsHidden && clearFaded)) {
                    seekBarFaded = false
                    renderOverlays()
                }
            } else {
            targetSeekFrac = frac
            targetSeekAt = System.currentTimeMillis()
            if (!(isBarsHidden && clearFaded)) {
                seekBarFaded = false
                renderOverlays()
            }
            // таймер НЕ запускаем: отсчёт начнётся, когда плеер реально поедет
            cancelFadeTimers()
            (requireActivity() as? MainActivity)
                ?.let { sendVideoValue("seek_frac", frac.toFloat()) }
            SLog.d(TAG, "seek commit frac=$frac")
            }
        }

        urlInput?.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_GO) { loadUrl(); true } else false
        }

        applyResponsiveLayout()
        renderIcons()
        applyBars()
        // При переинфляции с тем же GeckoView сессию заново не ставим:
        // setSession на YouTube запускает пересоздание плеера и паузу.
        if (!reusedGecko) {
            viewModel.getActiveTab()?.let { geckoView?.setSession(it.session) }
        }
        scheduleGeckoBoundsSync()
        return reusedGecko
    }

    private val prefs by lazy {
        requireContext().getSharedPreferences("sollor", android.content.Context.MODE_PRIVATE)
    }
    private var coverApplied = false
    private var coverVideoId = ""
    private var coverBeforeHide = false
    private var coverBeforeFullscreen: Boolean? = null

    /** Данные о видео из страницы: позиция, длительность, прямоугольник. */

    // ===== Автозатухание контролов в фулскрине =====
    // Горизонтальная полоса гаснет сама (обычный фулскрин)
    private val fadeSeekBarRunnable = Runnable {
        seekBarFadeScheduled = false
        seekBarFaded = true
        renderOverlays()
    }
    // Clear view: гаснут все три вместе
    private val fadeClearRunnable = Runnable {
        clearFadeScheduled = false
        clearFaded = true
        renderOverlays()
    }

    private fun cancelFadeTimers() {
        view?.removeCallbacks(fadeSeekBarRunnable)
        view?.removeCallbacks(fadeClearRunnable)
        seekBarFadeScheduled = false
        clearFadeScheduled = false
    }

    /** Полный возврат видимости (тап по видео). */
    private fun revealAll() {
        cancelFadeTimers()
        seekBarFaded = false
        clearFaded = false
        controlsFaded = false
        renderOverlays()
    }

    /** Отсчёт таймера ухода заново от текущего момента. */
    private fun scheduleFadeTimers(playing: Boolean) {
        if (!isPageFullscreen || !playing) return
        cancelFadeTimers()
        if (isBarsHidden) {
            if (!clearFaded) {
                clearFadeScheduled = true
                view?.postDelayed(fadeClearRunnable, 3000)
            }
        } else if (!seekBarFaded) {
            seekBarFadeScheduled = true
            view?.postDelayed(fadeSeekBarRunnable, 3000)
        }
    }

    private fun controlTargets(): List<View?> = listOf(
        fsControlBar, fsScrim, seekBar
    )

    /** Единая отрисовка состояния оверлеев. */
    private fun renderOverlays() {
        val fs = isPageFullscreen && System.currentTimeMillis() >= overlaysShowAt
        val clear = isBarsHidden
        // обычный фулскрин: скраббер и вертикальный НЕ гаснут, горизонтальная — по своему таймеру
        // clear view: все три гаснут вместе
        scrubberOverlay?.alpha = when {
            !fs -> 0f
            clear -> if (clearFaded) 0.15f else 1f
            else -> 1f
        }
        progressOverlay?.alpha = when {
            !fs -> 0f
            clear -> if (clearFaded) 0.15f else 1f
            else -> 1f
        }
        seekBar?.alpha = when {
            !fs -> 0f
            clear -> if (clearFaded) 0.15f else 1f
            else -> if (seekBarFaded) 0.15f else 1f
        }
        seekTimes?.alpha = seekBar?.alpha ?: 0f
        // скрим и оверлейный бар — только ландскейп-clear-view
        val clearBar = fs && isLandscape && clear
        if (fsScrim?.visibility != (if (clearBar) View.VISIBLE else View.GONE))
            fsScrim?.visibility = if (clearBar) View.VISIBLE else View.GONE
        if (fsControlBar?.visibility != (if (clearBar) View.VISIBLE else View.GONE))
            fsControlBar?.visibility = if (clearBar) View.VISIBLE else View.GONE

        // видимость: только в фулскрине
        val v = if (fs) View.VISIBLE else View.GONE
        if (scrubberOverlay?.visibility != v) scrubberOverlay?.visibility = v
        if (progressOverlay?.visibility != v) progressOverlay?.visibility = v
        // applyBars при fs=true вызывает applyOverlayLayout, а не renderOverlays:
        // без явного VISIBLE оверлей остаётся GONE с прошлого выхода.
        if (fs) {
            if (scrubberOverlay?.visibility != View.VISIBLE) scrubberOverlay?.visibility = View.VISIBLE
            if (progressOverlay?.visibility != View.VISIBLE) progressOverlay?.visibility = View.VISIBLE
        }
    }

    /** Полный возврат видимости и отсчёт таймеров заново. */
    private fun revealControls(playing: Boolean) {
        revealAll()
        scheduleFadeTimers(playing)
    }


    /** Иконка кнопки стороны: стрелка указывает, куда уйдёт панель. */
    private fun updateSideIcon() {
        view?.findViewById<ImageButton>(R.id.scrubberSideButton)?.setImageResource(
            if (barsOnLeft) R.drawable.ic_left_side_24px else R.drawable.ic_right_side_24px
        )
    }

    private fun updateControlsFade(paused: Boolean?, buffering: Boolean, seeking: Boolean = false) {
        if (!isPageFullscreen) {
            cancelFadeTimers()
            seekBarFaded = false
            clearFaded = false
            renderOverlays()
            return
        }
        if (barInteracting) {
            // пока палец на элементе — вообще не считаем время
            cancelFadeTimers()
            return
        }
        if (buffering || seeking || paused == true) {
            // пауза/буферизация: прозрачность НЕ меняется, отсчёт останавливается
            cancelFadeTimers()
        } else if (!seekBarFadeScheduled && !clearFadeScheduled) {
            // играет: отсчёт начинается заново
            scheduleFadeTimers(true)
        }
    }

    // ===== Горизонтальный прогресс в фулскрине =====



    /** Тап по видео: показываем или прячем только прогресс. */
    fun onVideoTap() {
        if (!isPageFullscreen) return
        val playing = videoPaused == false
        traceTap("video")
        // тап всегда показывает горизонтальную полосу
        seekBar?.visibility = View.VISIBLE
        logUi("tap")
        revealControls(playing)
    }

    private fun isVkVideoUrl(url: String): Boolean {
        val u = url.lowercase()
        return u.contains("vkvideo.ru/video-") || u.contains("vk.com/video-")
    }

    private fun updatePlayPanelVisibility() {
        val o = playPanelOverlay ?: return
        val show = !isPageFullscreen && !isLandscape &&
            isVkVideoUrl(viewModel.getActiveTab()?.url.orEmpty())
        if (!show) {
            o.visibility = View.GONE
            o.alpha = 1f
            return
        }
        val d = resources.displayMetrics.density
        val bottom = if (isBarsHidden) (16 + 48 + 8) * d else 24 * d
        (o.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
            val target = bottom.toInt()
            if (lp.bottomMargin != target) {
                lp.bottomMargin = target
                o.layoutParams = lp
            }
        }
        o.alpha = 1f
        if (o.visibility != View.VISIBLE) {
            o.visibility = View.VISIBLE
        }
    }

    /**
     * Настоящий touch в GeckoView: нужен только для входа в fullscreen по
     * нативному button. Браузер разрешает requestFullscreen лишь из
     * короткого user gesture; message из расширения таким не является.
     * Палец попадает в tiny transparent trigger на странице.
     */
    private fun dispatchNativeTap(x: Float, y: Float) {
        val gv = geckoView ?: return
        val now = SystemClock.uptimeMillis()
        val down = MotionEvent.obtain(now, now, MotionEvent.ACTION_DOWN, x, y, 0)
        val up = MotionEvent.obtain(now, now + 30, MotionEvent.ACTION_UP, x, y, 0)
        try {
            gv.dispatchTouchEvent(down)
            gv.dispatchTouchEvent(up)
        } catch (e: Throwable) {
        } finally {
            down.recycle()
            up.recycle()
        }
    }

    private fun isRussianLocale(): Boolean {
        return try {
            val lang = if (Build.VERSION.SDK_INT >= 24)
                resources.configuration.locales[0].language else resources.configuration.locale.language
            lang.equals("ru", ignoreCase = true)
        } catch (e: Throwable) { false }
    }

    private fun updatePlayPanelState(
        duration: Double,
        position: Double,
        paused: Boolean?,
        muted: Boolean?,
        ratio: String,
        buffered: Double,
        timecodes: org.json.JSONArray?
    ) {
        val dur = if (duration.isFinite() && duration > 0.0) duration else 0.0
        val pos = if (dur > 0.0) position.coerceIn(0.0, dur) else 0.0
        playPanelDur = dur
        playPanelPos = pos
        playPanelElapsed?.text = TimeFormat.format(pos)
        playPanelRemaining?.text = if (dur > 0.0) "-" + TimeFormat.format(dur - pos) else "-0:00"
        playPanelProgress?.progress = if (dur > 0.0) (pos / dur).coerceIn(0.0, 1.0) else 0.0
        playPanelProgress?.buffered = if (dur > 0.0) buffered.coerceIn(0.0, 1.0) else 0.0
        val marks = ArrayList<Float>()
        val tcs = ArrayList<Double>()
        val tct = ArrayList<String>()
        if (dur > 0.0 && timecodes != null) {
            for (i in 0 until timecodes.length()) {
                val item = timecodes.opt(i)
                val sec = if (item is org.json.JSONObject) {
                    item.optDouble("time", -1.0)
                } else {
                    timecodes.optDouble(i, -1.0)
                }
                val label = if (item is org.json.JSONObject) item.optString("text", "") else ""
                if (sec >= 0.0 && sec <= dur) {
                    tcs.add(sec)
                    tct.add(label)
                    marks.add((sec / dur).toFloat().coerceIn(0f, 1f))
                }
            }
        }
        playPanelTcSec = tcs
        playPanelTcTexts = tct
        playPanelProgress?.markers = marks
        val tcPlaceholder = if (isRussianLocale()) "Таймкоды" else "Timecodes"
        var currentTcName = ""
        for (i in tcs.indices) {
            if (tcs[i] <= pos + 0.5 && tct.getOrElse(i) { "" }.isNotBlank()) currentTcName = tct[i]
        }
        if (currentTcName.isBlank() && tcs.isNotEmpty()) {
            currentTcName = tct.firstOrNull { it.isNotBlank() } ?: ""
        }
        playPanelTimecodeName?.text = if (tcs.isNotEmpty()) {
            currentTcName.ifBlank { tcPlaceholder }
        } else {
            tcPlaceholder
        }
        playPanelTimecodeField?.let { field ->
            val enabled = tcs.isNotEmpty()
            field.isEnabled = enabled
            field.alpha = if (enabled) 1f else 0.35f
        }
        playPanelNextTc?.let { btn ->
            val hasNext = dur > 0.0 && tcs.any { it > pos + 0.5 }
            btn.isEnabled = hasNext
            btn.alpha = if (hasNext) 1f else 0.35f
        }
        if (muted != null) {
            playPanelMute?.setImageResource(
                if (muted) R.drawable.ic_volume_off_material_24px else R.drawable.ic_volume_up_material_24px
            )
        }
        if (paused != null) {
            playPanelPlay?.setImageResource(
                if (paused) R.drawable.ic_play_arrow_24px else R.drawable.ic_pause_24px
            )
        }
        if (ratio.isNotBlank()) {
            val idx = playPanelRatios.indexOf(ratio)
            if (idx >= 0) {
                playPanelRatioIndex = idx
                playPanelRatio?.text = playPanelRatios[idx]
            }
        }
    }

    private fun updateSeekTimes(duration: Double, position: Double) {
        val dur = if (duration.isFinite() && duration > 0.0) duration else 0.0
        val pos = if (dur > 0.0) position.coerceIn(0.0, dur) else 0.0
        seekElapsed?.text = TimeFormat.format(pos)
        seekRemaining?.text = if (dur > 0.0) "-" + TimeFormat.format(dur - pos) else "-0:00"
    }

    private fun updateSeekBar(duration: Double, position: Double, paused: Boolean?, buffering: Boolean) {
        val sb = seekBar ?: return
        val stateFrac = if (duration > 0) position / duration else 0.0
        val shownFrac = targetSeekFrac
            ?: (if (draggingSeekBar) sb.progress else pendingSeekFrac ?: stateFrac)
        updateSeekTimes(duration, shownFrac * duration)
        val target = targetSeekFrac
        if (target != null) {
            val near = Math.abs(stateFrac - target) <= 0.01
            val expired = System.currentTimeMillis() - targetSeekAt > 1200L
            SLog.d(TAG, "SEEKHOLD target=$target state=$stateFrac near=$near expired=$expired")
            if (near || expired) {
                targetSeekFrac = null
            } else {
                sb.progress = target
                return
            }
        }
        val pending = pendingSeekFrac
        if (draggingSeekBar) {
            // пользователь ведёт полосу — состояние не должно её откатывать
        } else if (pending != null && Math.abs(stateFrac - pending) > 0.02) {
            // ждём подтверждения перемотки, старое положение не рисуем
        } else {
            pendingSeekFrac = null
            sb.progress = stateFrac
        }
    }


    /** Скраббер в фулскрине: учитываем ширину видимых колонок (бар/навбар). */


    private fun applyOverlayLayout() {
        if (!isAdded || view == null) return
        val sv = scrubberView ?: return
        val d = resources.displayMetrics.density
        fun dp(v: Int) = (v * d).toInt()

        // Контейнер оверлеев всегда LTR: END = справа, START = слева.
        // Никаких формул и зависимостей от направления баров.
        scrubberOverlay?.layoutDirection = View.LAYOUT_DIRECTION_LTR

        val clear = isBarsHidden
        val left = barsOnLeft
        val hg = if (left) Gravity.START else Gravity.END

        val off = if (clear) dp(60) else 0
        val btnSize = dp(32)
        val btnBottom = dp(8)
        val containerH = scrubberOverlay?.height ?: view?.height ?: 0
        (sv.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
            lp.width = dp(160)
            lp.height = if (containerH > 0) (containerH - btnSize - btnBottom).coerceAtLeast(dp(120))
                        else ViewGroup.LayoutParams.MATCH_PARENT
            lp.gravity = hg or Gravity.TOP
            // в clear view скраббер не должен накладываться на оверлейный бар (56dp + 4dp)
            lp.leftMargin = if (left) off else 0
            lp.rightMargin = if (left) 0 else off
            sv.layoutParams = lp
        }
        (scrubModeButton?.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
            lp.width = btnSize
            lp.height = btnSize
            lp.gravity = Gravity.BOTTOM or hg
            lp.bottomMargin = btnBottom
            lp.leftMargin = if (left) off else 0
            lp.rightMargin = if (left) 0 else off
            scrubModeButton?.layoutParams = lp
        }
        sv.sideLeft = left

        (videoProgress?.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
            lp.width = dp(4)
            lp.height = ViewGroup.LayoutParams.MATCH_PARENT
            lp.gravity = hg or Gravity.TOP
            lp.leftMargin = 0
            lp.rightMargin = 0
            videoProgress?.layoutParams = lp
        }

        fsControlBar?.let { cb ->
            val lp = cb.layoutParams as? android.view.ViewGroup.MarginLayoutParams
            if (lp != null) {
                lp.marginStart = if (left) dp(4) else 0
                lp.marginEnd = if (left) 0 else dp(4)
                cb.layoutParams = lp
            }
        }

        fsScrim?.let { sc ->
            val lp = sc.layoutParams as? FrameLayout.LayoutParams
            if (lp != null) {
                lp.gravity = hg or Gravity.TOP
                sc.layoutParams = lp
            }
        }

        // Полоса: явные числа, сторона меняется местами
        val seekNear = dp(60)
        val seekFar = if (clear) dp(152) else dp(96)
        (seekBar?.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
            lp.width = ViewGroup.LayoutParams.MATCH_PARENT
            lp.height = dp(48)
            lp.gravity = Gravity.START or Gravity.BOTTOM
            lp.leftMargin = if (left) seekFar else seekNear
            lp.rightMargin = if (left) seekNear else seekFar
            lp.topMargin = 0
            lp.bottomMargin = dp(24)
            seekBar?.layoutParams = lp
        }

        (seekTimes?.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
            lp.width = ViewGroup.LayoutParams.MATCH_PARENT
            lp.height = dp(18)
            lp.gravity = Gravity.START or Gravity.BOTTOM
            lp.leftMargin = if (left) seekFar else seekNear
            lp.rightMargin = if (left) seekNear else seekFar
            lp.topMargin = 0
            lp.bottomMargin = dp(8)
            seekTimes?.layoutParams = lp
        }

        val showBar = isPageFullscreen && isLandscape && clear
        fsScrim?.visibility = if (showBar) View.VISIBLE else View.GONE
        fsControlBar?.visibility = if (showBar) View.VISIBLE else View.GONE

        renderOverlays()
        sv.resume()
        SLog.d(TAG, "POS cont=${scrubberOverlay?.left},${scrubberOverlay?.top},${scrubberOverlay?.width}x${scrubberOverlay?.height} " +
                "sv=${sv.left},${sv.top},${sv.width}x${sv.height} " +
                "seek=${seekBar?.left},${seekBar?.top},${seekBar?.width}x${seekBar?.height} " +
                "left=$left clear=$clear")
    }


    /** Блокировка управляющих элементов на время зума. */
    private fun setControlsEnabled(on: Boolean) {
        val root = view ?: return
        intArrayOf(
            R.id.controlPlay, R.id.controlForward, R.id.controlRewind,
            R.id.controlMute, R.id.controlFullscreen, R.id.controlFit,
            R.id.fsPlay, R.id.fsForward, R.id.fsRewind,
            R.id.fsCover, R.id.fsFullscreen
        ).forEach { id ->
            root.findViewById<android.view.View>(id)?.isEnabled = on
        }
        scrubberView?.isEnabled = on
        seekBar?.isEnabled = on
    }

    fun currentAvatar(): String = lastAvatar.ifBlank { com.example.joywithsollor.MainActivity.lastAvatar }

    fun onVideoInfo(json: org.json.JSONObject, tabId: Long = -1L, frameId: Int = -1) {
        val sv = scrubberView ?: return
        val overlay = scrubberOverlay ?: return

        val now = System.currentTimeMillis()
        val ownerStale = now - ownerSeenAt > 4000

        // Внутри одного фрейма тоже может быть несколько <video>:
        // держимся одного элемента, иначе позиция и флаги скачут.
        val videoId = json.optString("videoId", "")
        if (videoId.isNotEmpty()) {
            val incomingPaused = json.optBoolean("paused", true)
            if (ownerVideoId.isEmpty() || ownerStale) {
                iconsInit = false
                allowPausedSync = true
                allowMutedSync = true
                ownerVideoId = videoId
                ownerPaused = incomingPaused
                pendingPaused = null
                pendingMuted = null
                mismatchPaused = null
                mismatchMuted = null
            } else if (videoId != ownerVideoId) {
                val incomingDur = json.optDouble("duration", 0.0)
                // Переключаемся, если наш элемент пустой (без длительности),
                // а этот — настоящее видео, либо если этот играет, а наш стоит
                // НЕ переключаемся только потому, что «этот играет, а наш на паузе»:
                // на странице бывает несколько <video> (превью/реклама/основное).
                // Меняем владельца только если у нас ещё нет нормального видео.
                if (incomingDur > 1.0 && ownerDuration <= 1.0) {
                    allowPausedSync = true
                    allowMutedSync = true
                    ownerVideoId = videoId
                    ownerPaused = incomingPaused
                    pendingPaused = null
                    pendingMuted = null
                    mismatchPaused = null
                    mismatchMuted = null
                } else {
                    return
                }
            } else {
                ownerPaused = incomingPaused
                ownerDuration = json.optDouble("duration", 0.0)
            }
        }
        ownerSeenAt = now
        lastInfoAt = now

        // преролл и превью: нулевая/микроскопическая длительность не должна
        // обнулять шкалу, если у нас уже есть нормальная
        val duration = json.optDouble("duration", 0.0)
        if (duration <= 1.0 && (scrubberView?.duration ?: 0.0) > 1.0) return
        SLog.d(TAG, "VIDEO_INFO tab=" + tabId + " frame=" + frameId + " vid=" + videoId +
                " dur=" + duration + " pos=" + json.optDouble("position", 0.0) +
                " paused=" + json.optBoolean("paused", false) +
                " muted=" + json.optBoolean("muted", false) +
                " owner=" + ownerVideoId + "/" + ownerPaused)
        // YouTube при fullscreen/повороте может подменить video-элемент.
        // Повторяем cover для нового owner-видео, иначе object-fit теряется.
        if (isPageFullscreen && prefs.getBoolean("cover", false) &&
            ownerVideoId.isNotEmpty() && ownerVideoId != coverVideoId) {
            coverVideoId = ownerVideoId
            coverApplied = true
            sendVideo("cover_on")
        }
        val infoMode = json.optString("mode", "")
        if (infoMode.isNotEmpty()) lastScrubMode = infoMode
        scrubberView?.mseInertia = json.optBoolean("mse", false) || videoId.startsWith("blob:")
        val orient = json.optJSONObject("orientation")
        if (orient != null) {
            val key = orient.toString()
            if (key != lastOrientProbeKey) {
                lastOrientProbeKey = key
                SLog.d(TAG, "ORIENT_PROBE tab=" + tabId + " frame=" + frameId +
                        " calls=" + orient.optInt("lockCalls", 0) +
                        " result=" + orient.optString("result", "") +
                        " target=" + orient.optString("lastTarget", "") +
                        " rejected=" + orient.optString("lastRejected", "") +
                        " size=" + orient.optInt("videoWidth", 0) + "x" + orient.optInt("videoHeight", 0))
            }
        }
        if (orient != null) {
            maybeApplyOrientationFallback(orient)
        }
        if (duration > 1.0 && !coverApplied && prefs.getBoolean("cover", false)) {
            coverApplied = true
            sendVideo("cover_on")
        }
        val position = json.optDouble("position", 0.0)
        updatePlayPanelState(
            duration,
            position,
            if (json.has("paused")) json.optBoolean("paused") else null,
            if (json.has("muted")) json.optBoolean("muted") else null,
            json.optString("ratio", ""),
            json.optDouble("bufferedFrac", 0.0),
            json.optJSONArray("timecodes")
        )
        updatePlayPanelVisibility()
        sv.duration = if (duration.isFinite()) duration else 0.0
        if (position.isFinite()) sv.onPlayerPosition(position)
        // Вертикальная полоска обновляется на КАЖДОМ пакете состояния,
        // иначе она показывает значение, застывшее на момент пересчёта геометрии.
        videoProgress?.progress =
            if (duration > 1.0 && position.isFinite()) (position / duration).coerceIn(0.0, 1.0) else 0.0
        videoProgress?.buffered =
            if (duration > 1.0) json.optDouble("bufferedFrac", 0.0).coerceIn(0.0, 1.0) else 0.0

        val nowMs = System.currentTimeMillis()
        renderOverlays()
        val seekingNow = json.optBoolean("seeking", false)
        // Иконки берём со страницы только при первом пакете для этого видео
        // (вход в фулскрин, смена видео) или когда ждём подтверждения своего нажатия.
        val pausedAllowed = !iconsInit || pendingPaused != null
        val mutedAllowed = !iconsInit || pendingMuted != null
        val paused = if (json.has("paused")) json.optBoolean("paused") else null
        // Пока плеер перематывает, не трогаем иконки play/mute:
        // страница присылает промежуточные состояния (пауза/выкл. звук),
        // из-за которых иконки мигали.
        if (seekingNow) {
            val rate0 = json.optDouble("rate", 1.0).toFloat()
            val buffering0 = json.optBoolean("buffering", false)
            sv.onPlayerFlags(paused == false, buffering0, rate0, true)
            updateSeekBar(duration, position, paused, buffering0)
            return
        }
        if (paused != null && pausedAllowed) {
            val pend = pendingPaused
            if (pend != null && paused == pend) {
                pendingPaused = null
                videoPaused = paused
                renderIcons()
            } else if (pend == null || nowMs > pendingPausedUntil || mismatchPaused == paused) {
                // Несовпавшее состояние приняли дважды — значит страница права
                pendingPaused = null
                mismatchPaused = null
                videoPaused = paused
                renderIcons()
            } else {
                mismatchPaused = paused
            }
        }
        val muted = if (json.has("muted")) json.optBoolean("muted") else null
        if (muted != null && mutedAllowed) {
            val pend = pendingMuted
            if (pend != null && muted == pend) {
                pendingMuted = null
                videoMuted = muted
                renderIcons()
            } else if (pend == null || nowMs > pendingMutedUntil || mismatchMuted == muted) {
                pendingMuted = null
                mismatchMuted = null
                videoMuted = muted
                renderIcons()
            } else {
                mismatchMuted = muted
            }
        }
        iconsInit = true
        val rate = json.optDouble("rate", 1.0).toFloat()
        val buffering = json.optBoolean("buffering", false)
        val seekingFlag = json.optBoolean("seeking", false)
        sv.onPlayerFlags(paused == false, buffering, rate, seekingFlag)
        updateSeekBar(duration, position, paused, buffering)
        updateControlsFade(paused, buffering, seekingNow)

        if (isPageFullscreen) {
            renderOverlays()
            return
        }
    }

    /** Play/pause — из MediaSession как источник истины; page остаётся fallback. */
    private fun applyMediaSessionPaused(paused: Boolean, source: String) {
        val changed = videoPaused != paused
        videoPaused = paused
        pendingPaused = null
        pendingPausedUntil = 0L
        mismatchPaused = null
        renderIcons()
        SLog.d(TAG, "MEDIA state applied " + source + " paused=" + paused +
                " changed=" + changed)
    }

    /** Нативный MediaSession-путь: размеры видео без page-probe/порта. */
    private fun maybeApplyMediaSessionOrientation() {
        if (!isPageFullscreen || !mediaSessionFullscreen) return
        if (orientationSiteRequested || orientationFallbackApplied) return
        if (mediaSessionW <= 0 || mediaSessionH <= 0) return
        val token = ++mediaOrientationToken
        view?.postDelayed({
            if (token != mediaOrientationToken || !isPageFullscreen ||
                orientationSiteRequested || orientationFallbackApplied) return@postDelayed
            val act = activity as? MainActivity
            val lockAge = System.currentTimeMillis() - (act?.lastSiteOrientationAt ?: 0L)
            if (lockAge < 800L) {
                orientationSiteRequested = true
                return@postDelayed
            }
            val landscape = mediaSessionW >= mediaSessionH
            orientationFallbackApplied = true
            SLog.d(TAG, "MEDIA_FALLBACK size=" + mediaSessionW + "x" + mediaSessionH +
                    " -> " + if (landscape) "landscape" else "portrait")
            act?.setFallbackOrientationActive(true)
            act?.applyFullscreenOrientation(if (landscape) "landscape" else "portrait")
        }, 250L)
    }

    /** Fallback, если сайт не запросил ориентацию (как браузерный плеер). */
    private fun maybeApplyOrientationFallback(orient: org.json.JSONObject) {
        if (!isPageFullscreen || orientationSiteRequested || orientationFallbackApplied) return
        val result = orient.optString("result", "")
        val accepted = orient.optInt("accepted", 0)
        val rejected = orient.optInt("rejected", 0)
        val lastResult = orient.optString("lastResult", "")
        val siteRequest = result == "site" &&
            (accepted > 0 || (rejected == 0 && lastResult != "rejected"))
        if (siteRequest) {
            orientationSiteRequested = true
            return
        }
        val rejectedOnly = result == "site" && accepted == 0 && (rejected > 0 || lastResult == "rejected")
        if (result != "none" && !rejectedOnly) return
        val w = orient.optInt("videoWidth", 0)
        val h = orient.optInt("videoHeight", 0)
        if (w <= 0 || h <= 0) return
        orientationFallbackApplied = true
        val landscape = w >= h
        SLog.d(TAG, "ORIENT_FALLBACK result=" + result + " size=" + w + "x" + h +
                " -> " + if (landscape) "landscape" else "portrait")
        val act = activity as? MainActivity
        act?.setFallbackOrientationActive(true)
        act?.applyFullscreenOrientation(if (landscape) "landscape" else "portrait")
    }

    fun onPageScroll(scrolling: Boolean) { /* прокрутка больше не влияет на оверлеи */ }

    /** Полноэкранное состояние пришло со страницы (или от Gecko). */
    fun setPageFullscreen(fs: Boolean) {
        if (isPageFullscreen == fs) {
            // Даже если состояние то же — при выходе гарантированно возвращаем
            // родной интерфейс плеера (иначе после рассинхрона он остаётся скрыт).
            if (!fs) sendVideo("show_player_ui")
            return
        }
        // Выход из фулскрина в clear view должен возвращать ОБЫЧНЫЙ режим.
        if (!fs && isBarsHidden) {
            isBarsHidden = false
        }
        isPageFullscreen = fs
        if (fs) setScrubberInstantMode(false)
        iconsInit = false
        pendingPaused = null
        pendingMuted = null
        mismatchPaused = null
        mismatchMuted = null
        logUi("fullscreen=$fs")
        sendVideo(if (fs) "hide_player_ui" else "show_player_ui")
        if (fs) {
            // Страница могла ещё не успеть выставить document.fullscreenElement —
            // повторяем скрытие после первого кадра фулскрина.
            view?.postDelayed({ if (isPageFullscreen) sendVideo("hide_player_ui") }, 250)
            view?.postDelayed({ if (isPageFullscreen) sendVideo("hide_player_ui") }, 700)
        }
        fsEnteredAt = if (fs) System.currentTimeMillis() else 0L
        onFullscreenChanged(fs)
        applyBars()
        updatePlayPanelVisibility()
        if (fs) applyOverlayLayout() else renderOverlays()
        view?.post { pulseGeckoResize() }
    }

    /** Выход из фулскрина: вернуть cover, раскладку и метрики портрета. */
    private fun restoreAfterFullscreen() {
        isBarsHidden = false
        setBarsStage(0)
        val cover = prefs.getBoolean("cover", false)
        sendVideo(if (cover) "cover_on" else "cover_off")
        view?.post {
            applyBars()
            pulseGeckoResize()
        }
        view?.postDelayed({
            applyBars()
            renderOverlays()
            pulseGeckoResize()
        }, 300L)
    }

    /** Ландскейп вверх ногами: зеркалим колонки, чтобы бары были под другую руку. */

    private var sideAnimating = false

    /** Бары уезжают за край и выезжают с другой стороны. */

    private fun dumpSide(tag: String) {
        val d = resources.displayMetrics.density
        fun r(v: android.view.View?): String {
            v ?: return "null"
            return "x=${v.x.toInt()},w=${v.width},tx=${v.translationX.toInt()},a=${v.alpha}"
        }
        SLog.d(TAG, "SIDE[$tag] dir=${mainRow?.layoutDirection} row=${r(mainRow)} " +
                "url=${r(urlBar)} cb=${r(controlBar)} nav=${r(navBar)} " +
                "ov=${r(scrubberOverlay)} sv=${r(scrubberView)} seek=${r(seekBar)} " +
                "mirror=${barsOnLeft} land=$isLandscape fs=$isPageFullscreen hidden=$isBarsHidden")
    }

    private fun animateBarsToSide(newSideLeft: Boolean) {
        val root = view ?: return
        val video = videoArea ?: return
        if (sideAnimating) return
        sideAnimating = true
        dumpSide("start")

        val barsOnLeftNow = mainRow?.layoutDirection == View.LAYOUT_DIRECTION_RTL
        val bars = listOfNotNull(controlBar, navBar)
        val distance = (bars.firstOrNull()?.width ?: (root.width / 6)).toFloat().coerceAtLeast(80f)
        val oldVideoX = if (isLandscape) video.x else null

        // 1. бары уезжают в свою сторону
        bars.forEach { bar ->
            bar.animate().translationX(if (barsOnLeftNow) -distance else distance)
                .alpha(0f).setDuration(150L).start()
        }

        root.postDelayed({
            applyBars()
            dumpSide("afterLayout")

            // 2. видео перетекает без скачка: ставим сдвиг до первого кадра
            if (isLandscape && oldVideoX != null) {
                val vto = root.viewTreeObserver
                vto.addOnPreDrawListener(object : android.view.ViewTreeObserver.OnPreDrawListener {
                    override fun onPreDraw(): Boolean {
                        vto.removeOnPreDrawListener(this)
                        val shift = oldVideoX - video.x
                        if (shift != 0f) {
                            video.translationX = shift
                            video.animate().translationX(0f).setDuration(260L)
                                .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                        }
                        return true
                    }
                })
            }

            root.post {
                // 3. бары въезжают с новой стороны
                val nowLeft = mainRow?.layoutDirection == View.LAYOUT_DIRECTION_RTL
                listOfNotNull(controlBar, navBar).forEach { bar ->
                    bar.translationX = if (nowLeft) -distance else distance
                    bar.alpha = 0f
                    bar.animate().translationX(0f)
                        .alpha(if (controlsFaded) 0.15f else 1f)
                        .setDuration(200L).start()
                }
                applyOverlayLayout()

                root.postDelayed({
                    controlBar?.translationX = 0f
                    navBar?.translationX = 0f
                    video.translationX = 0f
                    sideAnimating = false
                    applyBars()
                    applyOverlayLayout()
                    dumpSide("final")
                }, 240)
            }
        }, 160)
    }

    private fun applyLandscapeMirror() {
        val row = mainRow ?: return
        val rotation = try {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                requireActivity().display?.rotation ?: android.view.Surface.ROTATION_0
            } else {
                @Suppress("DEPRECATION")
                (requireActivity().windowManager.defaultDisplay).rotation
            }
        } catch (e: Throwable) { android.view.Surface.ROTATION_0 }

        val flipped180 = isLandscape && rotation == android.view.Surface.ROTATION_180
        // Бары уходят на сторону скраббера; переворот на 180 меняет сторону
        val mirror = isLandscape && (flipped180 != barsOnLeft)
        row.layoutDirection = if (mirror) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        // страница и поле адреса остаются слева-направо независимо от зеркала
        geckoView?.layoutDirection = View.LAYOUT_DIRECTION_LTR
        urlInput?.layoutDirection = View.LAYOUT_DIRECTION_LTR
    }

    private fun setScrubberInstantMode(instant: Boolean) {
        scrubberInstantMode = instant
        scrubberView?.instantMode = instant
        scrubModeButton?.setImageResource(
            if (instant) R.drawable.ic_keyboard_double_arrow_down_24px
            else R.drawable.ic_swipe_vertical_24px
        )
        scrubModeButton?.contentDescription =
            if (instant) "Instant seek" else "Inertia scroll"
    }

    /** 0 — обычный вид, 1 — скрыто всё. */
    private fun setBarsStage(stage: Int) {
        val target = if (stage == 1) 1 else 0
        val prev = if (isBarsHidden) 1 else 0
        if (prev == target) return

        if (target == 0) {
            prefs.edit().putBoolean("cover", coverBeforeHide).apply()
            coverApplied = coverBeforeHide
            sendVideo(if (coverBeforeHide) "cover_on" else "cover_off")
        } else {
            coverBeforeHide = prefs.getBoolean("cover", false)
            prefs.edit().putBoolean("cover", true).apply()
            coverApplied = true
            sendVideo("cover_on")
        }

        isBarsHidden = target == 1
        logUi("stage=$target")
        applyBars()
        updatePlayPanelVisibility()
        renderIcons()
        if (target == 1) revealControls(videoPaused == false) else revealControls(false)
    }

    /** Firefox-подобно: одна разметка, положение баров меняется без переинфляции. */
    private fun applyResponsiveLayout() {
        val row = mainRow ?: return
        val land = isLandscape
        val d = resources.displayMetrics.density
        fun dp(v: Int) = (v * d).toInt()

        row.orientation = if (land) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        (videoArea?.layoutParams as? LinearLayout.LayoutParams)?.let { lp ->
            if (land) {
                lp.width = 0
                lp.height = ViewGroup.LayoutParams.MATCH_PARENT
            } else {
                lp.width = ViewGroup.LayoutParams.MATCH_PARENT
                lp.height = 0
            }
            lp.weight = 1f
            videoArea?.layoutParams = lp
        }

        val cb = controlBar as? LinearLayout
        (cb?.layoutParams as? LinearLayout.LayoutParams)?.let { lp ->
            if (land) {
                lp.width = dp(64)
                lp.height = ViewGroup.LayoutParams.MATCH_PARENT
                lp.weight = 0f
                cb.orientation = LinearLayout.VERTICAL
                cb.gravity = Gravity.TOP
                cb.setPadding(dp(4), dp(4), dp(4), dp(4))
            } else {
                lp.width = ViewGroup.LayoutParams.MATCH_PARENT
                lp.height = dp(64)
                lp.weight = 0f
                cb.orientation = LinearLayout.HORIZONTAL
                cb.gravity = Gravity.CENTER_VERTICAL
                cb.setPadding(dp(4), 0, dp(4), 0)
            }
            cb.layoutParams = lp
        }
        if (cb != null) {
            reorderChildren(cb, if (land) listOf(
                controlPlay, controlForward, controlRewind, controlZoom,
                controlFit, controlFullscreen, controlMute, controlSpacer
            ) else listOf(
                controlFit, controlMute, controlSpacer, controlFullscreen,
                controlForward, controlRewind, controlPlay, controlZoom
            ))
            listOf(controlPlay, controlForward, controlRewind, controlZoom,
                controlFit, controlFullscreen, controlMute).forEach {
                setBottomMargin(it, if (land) dp(4) else 0)
            }
            controlSpacer?.visibility = if (land) View.GONE else View.VISIBLE
            if (controlSpacer != null) {
                val lp = controlSpacer?.layoutParams as? LinearLayout.LayoutParams
                if (lp != null) {
                    if (land) {
                        lp.width = 1
                        lp.height = 0
                    } else {
                        lp.width = 0
                        lp.height = 1
                    }
                    lp.weight = 1f
                    controlSpacer?.layoutParams = lp
                }
            }
            controlZoom?.visibility = if (land) View.VISIBLE else View.GONE
        }

        val nb = navBar as? LinearLayout
        (nb?.layoutParams as? LinearLayout.LayoutParams)?.let { lp ->
            if (land) {
                lp.width = dp(56)
                lp.height = ViewGroup.LayoutParams.MATCH_PARENT
                lp.weight = 0f
                nb.orientation = LinearLayout.VERTICAL
                nb.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
                nb.setPadding(dp(4), dp(4), dp(4), dp(4))
            } else {
                lp.width = ViewGroup.LayoutParams.MATCH_PARENT
                lp.height = dp(64)
                lp.weight = 0f
                nb.orientation = LinearLayout.HORIZONTAL
                nb.gravity = Gravity.CENTER_VERTICAL
                nb.setPadding(dp(4), 0, dp(4), 0)
            }
            nb.layoutParams = lp
        }
        if (nb != null) {
            reorderChildren(nb, if (land) listOf(
                scrubberButton, backButton, addTabButton, localFilesButton,
                tabsButton, navSpacer, barsToggleButton, reloadButton, pinButton
            ) else listOf(
                scrubberButton, reloadButton, barsToggleButton, navSpacer,
                backButton, addTabButton, tabsButton, pinButton, localFilesButton
            ))
            listOf(scrubberButton, backButton, addTabButton, tabsButton,
                reloadButton, pinButton, localFilesButton).forEach {
                setBottomMargin(it, if (land) dp(4) else 0)
            }
            setBottomMargin(barsToggleButton, if (land) dp(8) else 0)
            reloadButton?.visibility = if (land) View.GONE else View.VISIBLE
            localFilesButton?.visibility = View.GONE
            navSpacer?.let { sp ->
                val lp = sp.layoutParams as? LinearLayout.LayoutParams
                if (lp != null) {
                    if (land) {
                        lp.width = 1
                        lp.height = 0
                    } else {
                        lp.width = 0
                        lp.height = 1
                    }
                    lp.weight = 1f
                    sp.layoutParams = lp
                }
            }
        }
        scheduleGeckoBoundsSync()
    }

    private fun reorderChildren(container: LinearLayout, order: List<View?>) {
        container.removeAllViews()
        order.forEach { v ->
            if (v != null) {
                (v.parent as? ViewGroup)?.removeView(v)
                container.addView(v)
            }
        }
    }

    private fun setBottomMargin(v: View?, margin: Int) {
        if (v == null) return
        val lp = v.layoutParams as? LinearLayout.LayoutParams ?: return
        if (lp.bottomMargin != margin) {
            lp.bottomMargin = margin
            v.layoutParams = lp
        }
    }

    /**
     * Намеренно без padding-трюка 0/1: он давал лишние surface-размеры
     * 1837/1079 и рвал вход в fullscreen. Просто один финальный sync.
     */
    private fun pulseGeckoResize() {
        val gv = geckoView ?: return
        if (geckoResizeScheduled) return
        geckoResizeScheduled = true
        gv.post {
            geckoResizeScheduled = false
            scheduleGeckoBoundsSync()
            applyOverlayLayout()
            SLog.d(TAG, "geo h=" + gv.height + " top=" + gv.top +
                    " root=" + (view?.height ?: 0) + " fs=" + isPageFullscreen)
        }
    }

    /** Вход/выход из фулскрина: включаем cover, на выходе возвращаем как было. */
    /** Выход из фулскрина с возвратом в портрет (если остались в ландскейпе). */
    private fun exitFullscreenToPortrait() {
        runCatching {
            (requireActivity() as? MainActivity)?.applyFullscreenOrientation("portrait")
        }
    }

    private fun onFullscreenChanged(fs: Boolean) {
        // В фулскрине разрешаем контенту заходить в область выреза (камеры/статусбара),
        // иначе окно сжимается и видео не доходит до края экрана.
        runCatching {
            val act = requireActivity()
            val attrs = act.window.attributes
            attrs.layoutInDisplayCutoutMode =
                if (fs) android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                else android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT
            act.window.attributes = attrs
        }
        if (fs) {
            coverVideoId = ""
            if (coverBeforeFullscreen == null) {
                coverBeforeFullscreen = prefs.getBoolean("cover", false)
                prefs.edit().putBoolean("cover", true).apply()
                coverApplied = false
                sendVideo("cover_on")
            }
        } else {
            coverVideoId = ""
            val prev = coverBeforeFullscreen
            coverBeforeFullscreen = null
            if (prev != null) {
                prefs.edit().putBoolean("cover", prev).apply()
                coverApplied = prev
                sendVideo(if (prev) "cover_on" else "cover_off")
            }
        }
        renderIcons()
        pulseGeckoResize()
    }


    /** Единая строка состояния интерфейса — для отслеживания. */

    /** Трассировка сценария нажатия: что видим до и после действия. */
    private fun traceTap(action: String) {
        SLog.d(TAG, "TRACE tap=$action fs=$isPageFullscreen hidden=$isBarsHidden " +
                "paused=$videoPaused muted=$videoMuted " +
                "pendingPaused=$pendingPaused pendingMuted=$pendingMuted " +
                "seek=${seekBar?.visibility}/a${seekBar?.alpha} " +
                "scr=${scrubberOverlay?.visibility}/a${scrubberOverlay?.alpha} " +
                "ctrl=${controlBar?.visibility}/a${controlBar?.alpha} " +
                "clearFaded=$clearFaded seekFaded=$seekBarFaded")
    }

    private fun logUi(where: String) {
        if (!isAdded) return
        SLog.d(TAG, "UI[$where] fs=$isPageFullscreen hidden=$isBarsHidden land=$isLandscape " +
                "gv=${geckoView?.width}x${geckoView?.height} " +
                "scr=${scrubberOverlay?.visibility}/a${scrubberOverlay?.alpha} " +
                "ctrl=${controlBar?.visibility} nav=${navBar?.visibility} url=${urlBar?.visibility} " +
                "dur=${scrubberView?.duration} pos=${scrubberView?.position} " +
                "paused=$videoPaused muted=$videoMuted")
    }

    private fun applyBars() {
        if (isPageFullscreen) applyOverlayLayout() else renderOverlays()
        val hidden = isBarsHidden
        val fs = isPageFullscreen
        val land = isLandscape

        // Вне фулскрина ничего нашего на экране быть не должно:
        // иначе после выхода/перелистывания остаются скраббер и прогресс.
        if (!fs) {
            scrubberOverlay?.visibility = View.GONE
            progressOverlay?.visibility = View.GONE
            seekBar?.visibility = View.GONE
            swipeLayer?.visibility = View.GONE
        } else {
            scrubberOverlay?.visibility = View.VISIBLE
            progressOverlay?.visibility = View.VISIBLE
            // При выходе из фулскрина полоса пряталась; при повторном входе
            // её нужно явно вернуть, иначе она остаётся GONE.
            seekBar?.visibility = View.VISIBLE
            seekTimes?.visibility = View.VISIBLE
        }

        // Разметка одна на обе ориентации: urlBar — только адресная строка.
        // В landscape её, как и в прежнем layout-land, не показываем.
        val showUrl = !land && !hidden && !fs
        urlBar?.visibility = if (showUrl) View.VISIBLE else View.GONE
        urlInput?.visibility = if (showUrl) View.VISIBLE else View.GONE

        val hideBars = hidden
        navBar?.visibility = if (hideBars) View.GONE else View.VISIBLE
        controlBar?.visibility = if (!hideBars && fs) View.VISIBLE else View.GONE
        // Прозрачными становятся только скраббер, вертикальный прогресс и подложка.
        // Бары и их расположение не меняются.
        urlBar?.alpha = 1f
        navBar?.alpha = 1f
        controlBar?.alpha = 1f
        geckoView?.alpha = 1f

        barsToggleButton?.visibility = if (hidden) View.INVISIBLE else View.VISIBLE
        barsRestoreButton?.let { btn ->
            btn.visibility = if (hidden) View.VISIBLE else View.GONE
            btn.alpha = 1f
            (btn.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
                val d = resources.displayMetrics.density
                val sideLeft = scrubberView?.sideLeft == true
                if (land) {
                    lp.gravity = if (sideLeft) Gravity.BOTTOM or Gravity.START
                                 else Gravity.BOTTOM or Gravity.END
                    lp.bottomMargin = (8 * d).toInt()
                    lp.leftMargin = (4 * d).toInt()
                    lp.rightMargin = (4 * d).toInt()
                    lp.topMargin = 0
                } else {
                    // портрет: внизу по центру
                    lp.gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                    lp.topMargin = 0
                    lp.leftMargin = 0
                    lp.rightMargin = 0
                    lp.bottomMargin = (16 * d).toInt()
                }
                btn.layoutParams = lp
            }
            btn.bringToFront()
        }

        applyStatusBar()
        applyFsOverlay()
        if (!fs) {
            scrubberOverlay?.visibility = View.GONE
            progressOverlay?.visibility = View.GONE
        }
        if (!sideAnimating) {
            controlBar?.translationX = 0f
            navBar?.translationX = 0f
            urlBar?.translationX = 0f
        }
        applyLandscapeMirror()
        applyControlTint()
        renderIcons()
        applyOverlayLayout()
        logUi("applyBars")
    }

    /**
     * Статус-бар:
     *  - ландскейп-фулскрин: скрыт полностью;
     *  - портрет-фулскрин: чёрный, иконки убраны;
     *  - иначе: чёрный с иконками.
     * decorFitsSystemWindows не трогаем — GeckoView не растягивается.
     */
    /** Оверлей контрол-бара в фулскрине-ландскейпе при скрытых барах. */
    private fun applyFsOverlay() {
        val show = isLandscape && isPageFullscreen && isBarsHidden
        fsOverlay?.visibility = if (show) View.VISIBLE else View.GONE
        fsOverlay?.alpha = 1f
        if (!show) return

        val d = resources.displayMetrics.density
        val barWidth = (64 * d).toInt()
        val bar = fsControlBar ?: return
        val scrim = fsScrim ?: return

        val leftSide = scrubberView?.sideLeft == true
        val lp = bar.layoutParams as? FrameLayout.LayoutParams ?: return
        lp.gravity = if (leftSide) Gravity.START else Gravity.END
        lp.leftMargin = 0
        lp.rightMargin = 0
        bar.layoutParams = lp

        val scrimLp = scrim.layoutParams as? FrameLayout.LayoutParams ?: return
        scrimLp.gravity = if (leftSide) Gravity.START else Gravity.END
        val measuredBar = bar.width.takeIf { it > 0 } ?: (56 * d).toInt()
        scrimLp.width = measuredBar + (4 * d).toInt()
        scrim.layoutParams = scrimLp

        // Подложка: полная прозрачность внутрь, 50% чёрного у края
        val colors = if (leftSide)
            intArrayOf(0x80000000.toInt(), 0x00000000)
        else
            intArrayOf(0x00000000, 0x80000000.toInt())
        scrim.background = android.graphics.drawable.GradientDrawable(
            android.graphics.drawable.GradientDrawable.Orientation.LEFT_RIGHT, colors
        )
    }

    private fun applyStatusBar() {
        val window = activity?.window ?: return
        window.statusBarColor = "#000000".toColorInt()
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false

        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.R) return
        val insets = window.insetsController ?: return

        // Ландскейп-фулскрин: убираем и статус-бар, и системный nav-бар.
        // Clearview: нижний системный бар не нужен.
        // Портрет-фулскрин без clearview: нижний бар оставляем для жестов.
        val hideStatus = isPageFullscreen || isBarsHidden
        val hideNav = (isPageFullscreen && isLandscape) || isBarsHidden

        if (hideStatus) insets.hide(WindowInsets.Type.statusBars())
        else insets.show(WindowInsets.Type.statusBars())

        if (hideNav) insets.hide(WindowInsets.Type.navigationBars())
        else insets.show(WindowInsets.Type.navigationBars())
    }

    private var lastActiveTabId: Long = -1L

    // Владелец состояния: одна пара (вкладка, фрейм)
    private var ownerSeenAt: Long = 0L
    private var ownerVideoId: String = ""
    private var ownerPaused: Boolean = true
    private var ownerDuration: Double = 0.0
    private var lastInfoAt: Long = 0L
    private var lastOrientProbeKey: String = ""
    private var orientationFallbackApplied: Boolean = false
    private var orientationSiteRequested: Boolean = false
    private var lastScrubMode: String = ""
    private var rateHoldActive: Boolean = false
    private var rateHoldLatched: Boolean = false
    private var rateBadge: RateHoldBadge? = null
    private var mediaSessionFullscreen: Boolean = false
    private var mediaSessionW: Int = 0
    private var mediaSessionH: Int = 0
    private var mediaOrientationToken: Int = 0
    private var lastMediaStateLogAt: Long = 0L
    private var lastMediaMetadataLogAt: Long = 0L

    private fun pausePreviousTab() {
        if (lastActiveTabId >= 0) sendVideo("pause")
    }

    private fun startScrubHeartbeat() {
        stopScrubHeartbeat()
        val r = object : Runnable {
            override fun run() {
                sendVideoValue("scrub_heartbeat", scrubGestureSeq.toFloat())
                view?.postDelayed(this, 400L)
            }
        }
        scrubHeartbeatRunnable = r
        view?.postDelayed(r, 400L)
    }

    private fun stopScrubHeartbeat() {
        scrubHeartbeatRunnable?.let { view?.removeCallbacks(it) }
        scrubHeartbeatRunnable = null
    }

    private fun activeTabIdForCommands(): Long = viewModel.getActiveTab()?.id ?: -1L

    private fun sendVideoValue(action: String, value: Float) {
        val act = activity as? MainActivity ?: return
        act.sendTabCommand(action, value, -1L, -1)
    }

    /** Выход из фулскрина на уровне Gecko (без JS). */
    private fun exitFullscreenNative() {
        val session = geckoView?.session ?: viewModel.getActiveTab()?.session
        if (session != null) {
            SLog.d(TAG, "exitFullScreen native")
            session.exitFullScreen()
        }
    }


    private fun showCurtain() {
        val v = view ?: return
        v.findViewById<android.view.View>(R.id.geckoCurtain)?.visibility = android.view.View.VISIBLE
        v.postDelayed({
            v.findViewById<android.view.View>(R.id.geckoCurtain)?.visibility = android.view.View.GONE
        }, 1500L)
    }

    private fun bind(index: Int, force: Boolean) {
        val tab = viewModel.tabs.value?.getOrNull(index) ?: return
        // Активна ровно одна сессия: текущая. Остальные спят, чтобы не
        // декодировать видео и не слать состояние. Делаем это на каждом
        // bind, иначе после смены вкладки можно остаться с «белой» сессией.
        viewModel.tabs.value.orEmpty().forEach { t ->
            val active = t.session === tab.session
            t.session.setActive(active)
            // GeckoView не обновляет tab.active/onActivated сам: это обязан
            // сделать хост через WebExtensionController. Без этого команды
            // расширения не знают активную вкладку и уходят в никуда.
            (activity as? MainActivity)?.runtime?.webExtensionController
                ?.setTabActive(t.session, active)
        }
        if (tab.id != lastActiveTabId) {
            if (rateHoldActive || rateHoldLatched) endRateHold()
            // Выводим страницу из фулскрина ДО переключения, иначе при
            // возврате плеер будет в фулскрине, а интерфейс — с адресной строкой.
            if (isPageFullscreen) {
                // Выходим на уровне Gecko; onFullScreen обновит флаг и UI.
                exitFullscreenNative()
            }
            if (isBarsHidden) setBarsStage(0)
            showCurtain()
            pendingPaused = null
            pendingMuted = null
            mismatchPaused = null
            mismatchMuted = null
            pausePreviousTab()
            lastActiveTabId = tab.id
            // Скреббер не должен показывать данные прошлой вкладки
            scrubberOverlay?.visibility = View.INVISIBLE
            scrubberView?.duration = 0.0
            ownerVideoId = ""
        }
        if (force || boundSession !== tab.session) {
            // Сначала отвязываем прошлую сессию: иначе её последний кадр
            // остаётся на поверхности и «просвечивает» поверх новой вкладки.
            if (boundSession != null && boundSession !== tab.session) {
                // Гасим вью на кадр: без этого последний кадр прошлой вкладки
                // остаётся на поверхности и просвечивает поверх новой.
                geckoView?.visibility = View.INVISIBLE
                geckoView?.postDelayed({ geckoView?.visibility = View.VISIBLE }, 60)
            }
            geckoView?.setSession(tab.session)
            attachDelegates(tab.session, tab.id)
            boundSession = tab.session
            installBack()
        }
        val shown = if (tab.url == "about:blank") "" else tab.url
        if (urlInput?.hasFocus() != true) urlInput?.setText(shown)
        // разметка могла быть пересоздана (поворот/фулскрин) — вернуть иконки
        refreshPinned()
        refreshFavorites()
        if (!isPageFullscreen) sendVideo("show_player_ui")
        updateBack()
        updatePlayPanelVisibility()
        view?.postDelayed({
            if (isAdded && isResumed) probeActiveTabIfStale(force = false)
        }, 700L)
    }

    private fun installBack() {
        backCallback?.remove()
        val cb = object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // В фулскрине первый «назад» возвращает интерфейс с адресной строкой
                if (isPageFullscreen) { exitFullscreenNative(); return }
                val s = viewModel.getActiveTab()?.session
                if (s != null && GeckoSessionHelper.canGoBack(s)) s.goBack()
                else { isEnabled = false; activity?.onBackPressedDispatcher?.onBackPressed() }
            }
        }
        requireActivity().onBackPressedDispatcher.addCallback(viewLifecycleOwner, cb)
        backCallback = cb
        updateBack()
    }

    private fun updateBack() {
        val can = viewModel.getActiveTab()?.session?.let { GeckoSessionHelper.canGoBack(it) } == true
        backButton?.isEnabled = can
        backCallback?.isEnabled = can
    }

    private fun hideKeyboard() {
        try {
            val imm = requireActivity().getSystemService(android.content.Context.INPUT_METHOD_SERVICE)
                    as android.view.inputmethod.InputMethodManager
            val token = urlInput?.windowToken ?: requireView().windowToken
            imm.hideSoftInputFromWindow(token, 0)
        } catch (e: Exception) { }
    }

    /** Обновляет состояние сердца в урлбаре. */
    fun refreshFavorites() {
        val cur = viewModel.getActiveTab()?.url.orEmpty()
        val inFav = cur.isNotBlank() && Favorites.containsNorm(requireContext(), cur)
        favButton?.setImageResource(if (inFav) R.drawable.ic_fav_filled_24px else R.drawable.ic_fav_24px)
    }

    /** Показ кнопки пина в навбаре (48dp, иконка 28dp). */
    fun refreshPinned() {
        val btn = pinButton ?: return
        val pin = Pinned.get(requireContext())
        if (pin == null) {
            btn.visibility = android.view.View.GONE
            return
        }
        btn.visibility = android.view.View.VISIBLE
        // круглая обрезка иконки, как у избранного
        btn.outlineProvider = object : android.view.ViewOutlineProvider() {
            override fun getOutline(v: android.view.View, o: android.graphics.Outline) {
                o.setOval(0, 0, v.width, v.height)
            }
        }
        btn.clipToOutline = true
        // иконка 28dp: кнопка 48 + padding 10
        if (pin.iconUrl.isNotBlank()) {
            Favicons.loadDirect(requireContext(), pin.iconUrl, btn, pin.title)
        } else {
            Favicons.load(requireContext(), pin.url, btn, pin.title)
        }
    }

    private fun loadUrl() {
        val text = urlInput?.text?.toString()?.trim().orEmpty()
        if (text.isEmpty()) return
        // Своя схема plllay:// — команда приложению, а не адрес страницы
        if (text.startsWith("plllay://", ignoreCase = true)) {
            SLog.d(TAG, "LOAD deeplink from urlbar: " + text)
            (activity as? MainActivity)?.handleDeepLinkUri(android.net.Uri.parse(text))
            urlInput?.setText("")
            urlInput?.clearFocus()
            hideKeyboard()
            return
        }
        val full = if (text.startsWith("http") || text.startsWith("about:")) text else "https://$text"
        SLog.d(TAG, "LOAD url=" + full + " tab=" + (viewModel.getActiveTab()?.id ?: -1))
        val session = viewModel.getActiveTab()?.session
        session?.setActive(true)
        session?.loadUri(full)
        viewModel.updateTabInfo(viewModel.activeIndex.value ?: 0, null, full)
        urlInput?.clearFocus()
        hideKeyboard()
    }

    private fun attachDelegates(session: GeckoSession, tabId: Long) {
        session.permissionDelegate = object : GeckoSession.PermissionDelegate {
            override fun onContentPermissionRequest(
                session: GeckoSession,
                perm: GeckoSession.PermissionDelegate.ContentPermission
            ): GeckoResult<Int> {
                return when (perm.permission) {
                    GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE,
                    GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE ->
                        GeckoResult.fromValue(GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW)
                    else -> super.onContentPermissionRequest(session, perm)
                        ?: GeckoResult.fromValue(GeckoSession.PermissionDelegate.ContentPermission.VALUE_PROMPT)
                }
            }
        }
        session.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(s: GeckoSession, url: String) {
                SLog.d(TAG, "PAGE_START tab=" + tabId + " url=" + url)
                pageStartedAt[tabId] = SystemClock.elapsedRealtime()
                if (isActive(tabId)) {
                    scrubberOverlay?.visibility = View.GONE
                    progressOverlay?.visibility = View.GONE
                    scrubberView?.duration = 0.0
                    lastInfoAt = 0L
                    lastOrientProbeKey = ""
                    orientationFallbackApplied = false
                    orientationSiteRequested = false
                    lastScrubMode = ""
                    scrubberView?.mseInertia = false
                    mediaSessionFullscreen = false
                    mediaSessionW = 0
                    mediaSessionH = 0
                    mediaOrientationToken++
                    (activity as? MainActivity)?.setFallbackOrientationActive(false)
                    (activity as? MainActivity)?.resetSiteOrientationLock()
                    // новая страница — новый видеоэлемент
                    ownerDuration = 0.0
                    ownerVideoId = ""
                    ownerPaused = true
                    ownerSeenAt = 0L
                }
                if (url == "about:blank") return
                if (isActive(tabId)) { setUrl(tabId, url); updateField(url) }
            }
            override fun onPageStop(s: GeckoSession, success: Boolean) {
                crashed = !success
                view?.post {
                    reloadButton?.setImageResource(
                        R.drawable.ic_refresh_24px
                    )
                }
                updateBack()
            }
        }

        session.setMediaSessionDelegate(object : MediaSession.Delegate {
            override fun onFullscreen(
                s: GeckoSession,
                mediaSession: MediaSession,
                fullscreen: Boolean,
                metadata: MediaSession.ElementMetadata?
            ) {
                val mw = metadata?.width ?: 0L
                val mh = metadata?.height ?: 0L
                SLog.d(TAG, "MEDIA_FULLSCREEN fs=" + fullscreen +
                        " w=" + mw + " h=" + mh +
                        " dur=" + String.format("%.1f", metadata?.duration ?: 0.0) +
                        " src=" + ((metadata?.source ?: "").take(90)))
                view?.post {
                    mediaSessionFullscreen = fullscreen
                    if (fullscreen) {
                        mediaSessionW = mw.toInt()
                        mediaSessionH = mh.toInt()
                        maybeApplyMediaSessionOrientation()
                    } else {
                        mediaSessionW = 0
                        mediaSessionH = 0
                        mediaOrientationToken++
                    }
                }
            }

            override fun onActivated(s: GeckoSession, mediaSession: MediaSession) {
                SLog.d(TAG, "MEDIA_ACTIVATED active=" + mediaSession.isActive +
                        " iconPaused=" + videoPaused + " iconMuted=" + videoMuted)
            }

            override fun onDeactivated(s: GeckoSession, mediaSession: MediaSession) {
                SLog.d(TAG, "MEDIA_DEACTIVATED iconPaused=" + videoPaused + " iconMuted=" + videoMuted)
            }

            override fun onPlay(s: GeckoSession, mediaSession: MediaSession) {
                SLog.d(TAG, "MEDIA_PLAY active=" + mediaSession.isActive +
                        " iconPausedBefore=" + videoPaused + " iconMuted=" + videoMuted)
                view?.post { applyMediaSessionPaused(false, "MEDIA_PLAY") }
            }

            override fun onPause(s: GeckoSession, mediaSession: MediaSession) {
                SLog.d(TAG, "MEDIA_PAUSE active=" + mediaSession.isActive +
                        " iconPausedBefore=" + videoPaused + " iconMuted=" + videoMuted)
                view?.post { applyMediaSessionPaused(true, "MEDIA_PAUSE") }
            }

            override fun onStop(s: GeckoSession, mediaSession: MediaSession) {
                SLog.d(TAG, "MEDIA_STOP active=" + mediaSession.isActive +
                        " iconPausedBefore=" + videoPaused + " iconMuted=" + videoMuted)
                view?.post { applyMediaSessionPaused(true, "MEDIA_STOP") }
            }

            override fun onPositionState(
                s: GeckoSession,
                mediaSession: MediaSession,
                state: MediaSession.PositionState
            ) {
                val now = System.currentTimeMillis()
                if (now - lastMediaStateLogAt > 1500L) {
                    lastMediaStateLogAt = now
                    SLog.d(TAG, "MEDIA_POSITION pos=" + String.format("%.2f", state.position) +
                            " dur=" + String.format("%.1f", state.duration) +
                            " rate=" + String.format("%.2f", state.playbackRate) +
                            " active=" + mediaSession.isActive)
                }
            }

            override fun onMetadata(
                s: GeckoSession,
                mediaSession: MediaSession,
                metadata: MediaSession.Metadata
            ) {
                val now = System.currentTimeMillis()
                if (now - lastMediaMetadataLogAt > 3000L) {
                    lastMediaMetadataLogAt = now
                    SLog.d(TAG, "MEDIA_METADATA title=" + metadata.title + " artist=" + metadata.artist)
                }
            }
        })

        session.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onCrash(s: GeckoSession) {
                SLog.w(TAG, "content process crashed, reloading tab")
                crashed = true
                view?.post { reloadButton?.setImageResource(R.drawable.ic_refresh_24px) }
                s.reload()
            }
        }

        session.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onNewSession(s: GeckoSession, uri: String): GeckoResult<GeckoSession> {
                SLog.d(TAG, "NEW_SESSION uri=" + uri + " fromTab=" + tabId)
                val activity = requireActivity() as? MainActivity
                return if (activity == null) {
                    GeckoResult.fromValue(null)
                } else {
                    // Возвращаем НОВУЮ сессию из onNewSession: если вернуть null,
                    // Gecko загружает адрес ещё и в исходной вкладке — отсюда две копии.
                    // Важно: сессию НЕ открываем — Gecko откроет её сам,
                    // иначе падает с «Must use an unopened GeckoSession instance».
                    val session = GeckoSession()
                    activity.viewModel.addTabWithSession(session, uri)
                    GeckoResult.fromValue(session)
                }
            }

            override fun onLocationChange(
                s: GeckoSession,
                url: String?,
                perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>,
                hasUserInteraction: Boolean
            ) {
                if (url != null && url != "about:blank" && isActive(tabId)) {
                    setUrl(tabId, url); updateField(url)
                }
            }

            override fun onCanGoBack(s: GeckoSession, canGoBack: Boolean) {
                GeckoSessionHelper.onCanGoBackChanged(s, canGoBack)
                if (isActive(tabId)) updateBack()
            }

            override fun onCanGoForward(s: GeckoSession, canGoForward: Boolean) { }
        }

        session.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onCrash(s: GeckoSession) {
                SLog.w(TAG, "content process crashed, recreating tab")
                crashed = true
                view?.post {
                    reloadButton?.setImageResource(R.drawable.ic_refresh_24px)
                    if (isActive(tabId)) {
                        val act = activity as? MainActivity ?: return@post
                        val i = viewModel.tabs.value?.indexOfFirst { it.id == tabId } ?: -1
                        if (i >= 0 && viewModel.recreateTab(i, act.runtime)) {
                            boundSession = null
                            bind(i, true)
                        }
                    }
                }
            }

            override fun onFullScreen(s: GeckoSession, fullScreen: Boolean) {
                // Единственный источник истины: сигнал GeckoView.
                view?.post {
                    setPageFullscreen(fullScreen)
                    val act = requireActivity() as? MainActivity
                    if (fullScreen) {
                        orientationFallbackApplied = false
                        orientationSiteRequested = false
                        lastOrientProbeKey = ""
                        act?.setFallbackOrientationActive(false)
                        act?.startFullscreenOrientationSensor()
                    } else {
                        orientationFallbackApplied = false
                        orientationSiteRequested = false
                        act?.setFallbackOrientationActive(false)
                        act?.applyFullscreenOrientation("portrait") // жёстко портрет
                    }
                }
            }

            override fun onFirstComposite(s: GeckoSession) {
                view?.findViewById<android.view.View>(R.id.geckoCurtain)?.visibility =
                    android.view.View.GONE
            }

            override fun onTitleChange(s: GeckoSession, title: String?) {
                val i = viewModel.tabs.value?.indexOfFirst { it.id == tabId } ?: -1
                if (i >= 0 && !title.isNullOrBlank()) viewModel.updateTabInfo(i, title, null)
            }
        }
    }

    private fun isActive(tabId: Long) = viewModel.getActiveTab()?.id == tabId

    private fun setUrl(tabId: Long, url: String) {
        val i = viewModel.tabs.value?.indexOfFirst { it.id == tabId } ?: -1
        if (i >= 0) viewModel.updateTabInfo(i, null, url)
    }

    private fun updateField(url: String) {
        if (urlInput?.hasFocus() != true) urlInput?.setText(url)
        refreshFavorites()
        refreshPinned()
        updatePlayPanelVisibility()
    }

    /** В фулскрин-ландскейпе новые вкладки открываем уже в портрете. */
    private fun forcePortraitIfFsLandscape() {
        if (isLandscape && isPageFullscreen) {
            requireActivity().requestedOrientation =
                android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        }
    }

    /** Удержание forward: x2; если отпустить вне кнопки — скорость остаётся x2. */
    private fun bindRateHold(button: View?, playButton: ImageButton?) {
        if (button == null) return
        button.setOnLongClickListener {
            if (rateHoldActive) return@setOnLongClickListener true
            rateHoldActive = true
            rateHoldLatched = false
            SLog.d(TAG, "RATE_HOLD start 2 (fixed)")
            rateBadge?.show(playButton) { if (rateHoldActive && rateHoldLatched) endRateHold() }
            sendVideoValue("rate_hold_start", 2f)
            true
        }
        button.setOnTouchListener { v, event ->
            when (event.actionMasked) {
                android.view.MotionEvent.ACTION_UP -> {
                    if (rateHoldActive && !rateHoldLatched) {
                        val inside = event.x >= 0f && event.y >= 0f &&
                            event.x <= v.width && event.y <= v.height
                        if (inside) {
                            endRateHold()
                        } else {
                            rateHoldLatched = true
                            SLog.d(TAG, "RATE_HOLD latch (released outside)")
                        }
                    }
                }
                android.view.MotionEvent.ACTION_CANCEL -> {
                    if (rateHoldActive && !rateHoldLatched) endRateHold()
                }
            }
            false
        }
    }

    private fun endRateHold() {
        if (!rateHoldActive && !rateHoldLatched) return
        rateHoldActive = false
        rateHoldLatched = false
        rateBadge?.hide()
        SLog.d(TAG, "RATE_HOLD end")
        sendVideo("rate_hold_end")
    }

    /** Проверяет, жив ли content-script активной вкладки; зомби-сессию пересоздаёт. */
    private fun probeActiveTabIfStale(force: Boolean) {
        if (!isAdded || !isResumed) return
        val tab = viewModel.getActiveTab() ?: return
        if (tab.isLocal) return
        val startedAt = pageStartedAt[tab.id] ?: return
        val now = SystemClock.elapsedRealtime()
        if (!force && now - startedAt < 4000L) return
        if (lastProbeTabId == tab.id && now - lastProbeAt < 2500L) return
        lastProbeTabId = tab.id
        lastProbeAt = now
        sendVideo("ping")
    }

    private fun recoverDeadActiveTab() {
        if (!isAdded || !isResumed) return
        val act = requireActivity() as? MainActivity ?: return
        val idx = viewModel.activeIndex.value ?: return
        val tab = viewModel.getActiveTab() ?: return
        if (tab.isLocal) return
        val now = SystemClock.elapsedRealtime()
        if (recoveringTabId == tab.id && now - recoveringAt < 8000L) return
        recoveringTabId = tab.id
        recoveringAt = now
        pageStartedAt.remove(tab.id)
        SLog.w(TAG, "TAB_RECOVER id=" + tab.id + " url=" + tab.url)
        if (viewModel.recreateTab(idx, act.runtime)) {
            boundSession = null
            bind(idx, true)
        } else {
            recoveringTabId = -1L
        }
    }

    private fun sendVideo(action: String) {
        if (action == "play-pause" && rateHoldLatched) {
            endRateHold()
            return
        }
        traceTap("send:$action")
        when (action) {
            "play-pause" -> {
                allowPausedSync = true
                val next = (videoPaused ?: false).not()
                videoPaused = next
                pendingPaused = next
                pendingPausedUntil = System.currentTimeMillis() + 400L
                if (next) scrubberView?.onPlayerFlags(false, false, 1f, false)  // пауза: стоп сразу
                renderIcons()
            }
            "mute" -> {
                allowMutedSync = true
                val next = (videoMuted ?: false).not()
                videoMuted = next
                pendingMuted = next
                pendingMutedUntil = System.currentTimeMillis() + 400L
                renderIcons()
            }
        }
        val ok = (requireActivity() as? MainActivity)
            ?.sendVideoCommand(action) ?: false
        if (!ok) SLog.w(TAG, "extension not ready: " + action)
        logUi("sendVideo $action")
    }

    fun onVideoState(paused: Boolean?, muted: Boolean?) {
        paused?.let { videoPaused = it }
        muted?.let { videoMuted = it }
        renderIcons()
    }

    private var lastLoggedPaused: Boolean? = null
    private var lastLoggedMuted: Boolean? = null

    private fun logIconState() {
        if (lastLoggedPaused != videoPaused || lastLoggedMuted != videoMuted) {
            lastLoggedPaused = videoPaused
            lastLoggedMuted = videoMuted
            SLog.d(TAG, "ICON paused=$videoPaused muted=$videoMuted")
        }
    }

    private fun applyControlTint() {
        val tint = if (isBarsHidden) 0xBFFFFFFF.toInt()
                   else requireContext().getColor(R.color.icon_tint)
        val list = android.content.res.ColorStateList.valueOf(tint)
        val content = view ?: return
        listOf(
            R.id.controlPlay, R.id.controlRewind, R.id.controlForward,
            R.id.controlMute, R.id.controlFullscreen, R.id.controlFit,
            R.id.fsPlay, R.id.fsRewind, R.id.fsForward,
            R.id.fsCover, R.id.fsFullscreen, R.id.fsZoom, R.id.scrubModeButton
        ).forEach { id -> (content.findViewById<ImageButton>(id))?.imageTintList = list }
    }

    private data class IconState(
        val paused: Boolean?, val muted: Boolean?, val cover: Boolean, val fullscreen: Boolean
    )
    private var lastIconState: IconState? = null

    private fun toggleCover() {
        val now = !prefs.getBoolean("cover", false)
        prefs.edit().putBoolean("cover", now).apply()
        coverApplied = now
        coverVideoId = ""
        sendVideo(if (now) "cover_on" else "cover_off")
        renderIcons()
        pulseGeckoResize()
    }

    private fun renderIcons() {
        val coverOn = prefs.getBoolean("cover", false)
        val state = IconState(videoPaused, videoMuted, coverOn, isPageFullscreen)
        if (state == lastIconState) return          // ничего не изменилось — не трогаем вью
        lastIconState = state

        SLog.d(TAG, "ICON render paused=${state.paused} muted=${state.muted} fs=${state.fullscreen}")
        val playIcon = if (state.paused == false) R.drawable.ic_pause_24px else R.drawable.ic_play_arrow_24px
        val muteIcon = if (state.muted == true) R.drawable.ic_volume_off_24px else R.drawable.ic_volume_up_24px
        val fsIcon = if (state.fullscreen) R.drawable.ic_fullscreen_exit_24px else R.drawable.ic_fullscreen_24px
        val fitIcon = if (state.cover) R.drawable.ic_cover_on_24px else R.drawable.ic_cover_off_24px

        controlPlay?.setImageResource(playIcon)
        controlMute?.setImageResource(muteIcon)
        controlFullscreen?.setImageResource(fsIcon)
        controlFit?.setImageResource(fitIcon)

        val v = view
        if (v != null) {
            v.findViewById<ImageButton>(R.id.fsPlay)?.setImageResource(playIcon)
            v.findViewById<ImageButton>(R.id.fsFullscreen)?.setImageResource(fsIcon)
        }
    }

}
