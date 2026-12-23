package com.example.joywithsollor

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.os.SystemClock
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Нативный вертикальный скраббер.
 *
 * Плавность: собственный кадровый цикл (postOnAnimation) интерполирует позицию
 * между редкими синхронизациями с плеером. Перемотка отправляется не на каждое
 * движение пальца, а с дебаунсом 100 мс и финально — на отпускании.
 */
class ScrubberView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null
) : View(context, attrs) {

    private val density = resources.displayMetrics.density
    private fun dp(v: Float) = v * density

    // Геометрия
    private val visualWidthDp = 24f
    private val visualInsetDp = 8f
    private val tickWidthDp = 24f
    private val tickHeightDp = 2f
    private val markerWidthDp = 24f
    private val markerHeightDp = 3f
    private val padTopDp = 0f
    private val padBottomDp = 0f

    // Время
    private val syncIntervalMs = 1000L
    private val syncStaleMs = 1500L
    private val seekDebounceMs = 100L
    private val dragSeekThrottleMs = 40L
    private val expectedToleranceSec = 0.5
    private val expectedWindowMs = 1500L

    private val tickPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        alpha = 191 // ~75%
    }
    private val markerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF00E5FF.toInt()
        textSize = dp(12f)
    }
    private val pillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xD9000000.toInt() }
    private val pillRect = RectF()

    // Строка времени форматируется только при смене секунды
    /** Идёт перетаскивание или инерция — используется для визуальной синхронизации. */
    val isInteracting: Boolean get() = dragging || inertiaRunning

    private var labelSec = -1
    private var labelText = "0:00"
    private val markerRect = RectF()

    var duration: Double = 0.0
        set(value) { field = value.coerceAtLeast(0.0); invalidate() }

    /** Позиция, которую показывает скраббер (может быть интерполированной) */
    var position: Double = 0.0
        private set

    var rate: Float = 1f
    var playing: Boolean = false
    var buffering: Boolean = false
    var seeking: Boolean = false
    var sideLeft: Boolean = false
        set(value) { field = value; invalidate() }

    var pxPerSecond: Float = dp(12f)

    var seekImmediate: Boolean = false
    var fullTouch: Boolean = false

    /** Без инерции: двигаем полосу визуально, seek — один раз на отпускании. */
    var instantMode: Boolean = false

    /** true, пока лента докатывается по инерции. */
    val inInertia: Boolean get() = inertiaRunning
    /** Текущая скорость инерции в секундах видео на секунду. */
    val inertiaVelocitySecPerSec: Double get() = if (inertiaRunning) inertiaVelocity.toDouble() / pxPerSecond.toDouble() else 0.0
    /** Знаковая скорость target: >0 вперёд, <0 назад. */
    val targetVelocitySecPerSec: Double
        get() = when {
            inertiaRunning -> inertiaVelocity.toDouble() / pxPerSecond.toDouble()
            dragging -> dragVelocitySecPerSec
            else -> 0.0
        }

    /** Локальный плеер: перематывать и во время инерции, а не только в конце. */
    var seekDuringInertia: Boolean = false

    var onSeek: ((Double) -> Unit)? = null
    var onSeekStart: (() -> Unit)? = null
    var onSeekEnd: (() -> Unit)? = null

    private var dragging = false
    private var dragStartY = 0f
    private var dragStartPos = 0.0
    private var lastFrameAt = 0L
    private var lastSyncAt = 0L
    private var expectedSeek: Double? = null
    private var expectedUntil = 0L
    private var seekRunnable: Runnable? = null
    private var seekDirty = false
    private var lastSeekEmitAt = 0L

    // Инерция после свайпа
    private var velocityTracker: android.view.VelocityTracker? = null
    private var inertiaRunning = false
    private var inertiaVelocity = 0f
    private val inertiaFriction = 0.985445f     // обычный профиль: 10 с/с ≈ 4 с
    private val inertiaFrictionMse = 0.985445f   // для MSE — тот же профиль
    private val inertiaStopPxPerSec = pxPerSecond   // legacy-хелперы
    private val inertiaMinPxPerSec = 50f
    private val inertiaMaxPxPerSec = 15f * pxPerSecond        // legacy-хелперы
    private val inertiaMaxMsePxPerSec = 15f * pxPerSecond
    private val inertiaBackwardMaxPxPerSec = 5f * pxPerSecond
    /** Лимиты конкретного ScrubberView: web по умолчанию 8/8, local переопределяет. */
    var maxForwardSec: Float = 8f
    var maxBackwardSec: Float = 8f
    var stopSpeedSec: Float = 10f / pxPerSecond
    /** VK/MSE: тот же профиль. */
    var mseInertia: Boolean = false
    /** Web: fast-slow-fast профиль; local по умолчанию ordinary decay. */
    var useFastSlowFast: Boolean = false
    /** Желаемая T на максимальном броске (web = 2с); 0 — старая формула. */
    var profileMaxDurationSec: Float = 0f
    private var inertiaProfileActive = false
    private var profileStartAt = 0L
    private var profileStopAt = 0L
    private var profileDurationMs = 0L
    private var profileV0Px = 0f
    private var profileStopPx = 0f
    private var profileSign = 1f
    private var inertiaUniform = false
    private var inertiaUniformStopAt = 0L
    private var inertiaLate = false
    private var inertiaLateStartAt = 0L
    private var inertiaLateStopAt = 0L
    private var inertiaLateDurationMs = 0L
    private var inertiaLateV0Px = 0f
    var dragForwardMaxSec: Float = 8f                  // target при драге вперёд
    var dragBackwardMaxSec: Float = 8f                 // target при драге назад
    private var dragVelocitySecPerSec: Double = 0.0
    private var dragTargetPos = 0.0
    private var lastInertiaSeekAt = 0L
    private val inertiaSeekIntervalMs = 120L

    /** Вызывается из состояния плеера: позиция, время */
    fun cancelExpectedSeek() {
        expectedSeek = null
        expectedUntil = 0L
    }

    fun onPlayerPosition(sec: Double) {
        if (dragging || inertiaRunning) return
        val now = SystemClock.uptimeMillis()
        val exp = expectedSeek
        if (exp != null) {
            if (abs(sec - exp) <= expectedToleranceSec) {
                expectedSeek = null            // плеер догнал — доверяем ему
            } else if (buffering || seeking) {
                // перемотка на непробуференный участок: ждём, сколько нужно
                expectedUntil = now + 5000L
                return
            } else if (now < expectedUntil) {
                return
            } else {
                expectedSeek = null            // перемотка не удалась — берём как есть
            }
        }
        position = sec.coerceIn(0.0, if (duration > 0) duration else sec)
        lastSyncAt = now
        invalidate()
        scheduleFrame()   // цикл не должен умирать, если он остановился
    }

    fun onPlayerFlags(isPlaying: Boolean, isBuffering: Boolean, playbackRate: Float, isSeeking: Boolean = false) {
        playing = isPlaying
        buffering = isBuffering
        seeking = isSeeking
        rate = if (playbackRate > 0f) playbackRate else 1f
        lastSyncAt = SystemClock.uptimeMillis()
        scheduleFrame()
    }

    private fun startUniformMseInertia(clamped: Float, now: Long): Boolean {
        if (pxPerSecond <= 0f) return false
        val v0 = abs(clamped) / pxPerSecond
        if (v0 <= 0f) return false
        // VK: фиксированная скорость 9 с/с; максимальная дистанция как у 365
        // (18 с при 9×2с), длительность масштабируется по силе броска.
        val durationSec = 2.0 * v0 / 40.0
        if (durationSec < 0.05) return false
        val sign = if (clamped < 0f) 1f else -1f
        inertiaUniform = true
        inertiaUniformStopAt = now + (durationSec * 1000.0).toLong()
        inertiaVelocity = (sign * 9.0f * pxPerSecond).toFloat()
        android.util.Log.d("Sollor", "SCRUB inertia VK uniform speed=9.00 duration=" +
                String.format("%.2f", durationSec) + "s")
        return true
    }

    private fun startLateNormalInertia(clamped: Float, now: Long): Boolean {
        if (pxPerSecond <= 0f) return false
        val v0 = abs(clamped) / pxPerSecond
        val stop = inertiaStopPxPerSec / pxPerSecond
        if (v0 <= stop) return false
        val lambda = -60.0 * Math.log(inertiaFriction.toDouble())
        val oldT = Math.log((v0 / stop).toDouble()) / lambda
        val durationSec = oldT * 0.5
        if (durationSec < 0.05) return false
        inertiaLate = true
        inertiaLateStartAt = now
        inertiaLateDurationMs = (durationSec * 1000.0).toLong()
        inertiaLateStopAt = now + inertiaLateDurationMs
        inertiaLateV0Px = -clamped
        inertiaVelocity = -clamped
        android.util.Log.d("Sollor", "SCRUB inertia late shelf: T=" +
                String.format("%.2f", durationSec) + "s hold=50% p=4 v0=" +
                String.format("%.2f", v0))
        return true
    }

    private fun fastSlowFastQ(u: Double): Double {
        val x = u.coerceIn(0.0, 1.0)
        // Стыки: 12% и 78%; наклоны q: -3 → -0.35 → -2.5 (быстро-медленно-быстро).
        val seg = when {
            x <= 0.12 -> doubleArrayOf(0.0, 0.12, 1.0, 0.70, -3.0, -0.35)
            x <= 0.78 -> doubleArrayOf(0.12, 0.78, 0.70, 0.45, -0.35, -0.35)
            else -> doubleArrayOf(0.78, 1.0, 0.45, 0.0, -0.35, -2.5)
        }
        val a = seg[0]; val b = seg[1]; val q0 = seg[2]; val q1 = seg[3]
        val m0 = seg[4]; val m1 = seg[5]
        val h = b - a
        val t = ((x - a) / h).coerceIn(0.0, 1.0)
        val t2 = t * t
        val t3 = t2 * t
        val h00 = 2.0 * t3 - 3.0 * t2 + 1.0
        val h10 = t3 - 2.0 * t2 + t
        val h01 = -2.0 * t3 + 3.0 * t2
        val h11 = t3 - t2
        return h00 * q0 + h10 * h * m0 + h01 * q1 + h11 * h * m1
    }

    private val frameCallback = object : Runnable {
        override fun run() {
            val now = SystemClock.uptimeMillis()
            val dt = if (lastFrameAt == 0L) 0L else now - lastFrameAt
            lastFrameAt = now

            if (dragging) {
                val dtSec = (if (dt <= 0L) 16L else dt.coerceAtMost(50L)) / 1000.0
                val maxStep = if (instantMode) Double.MAX_VALUE
                    else (if (dragTargetPos >= position) dragForwardMaxSec else dragBackwardMaxSec) * dtSec
                if (dragTargetPos != position) {
                    val oldDragPos = position
                    position = (position + (dragTargetPos - position).coerceIn(-maxStep, maxStep))
                        .coerceIn(0.0, if (duration > 0) duration else position)
                    dragVelocitySecPerSec = if (dtSec > 0.0) (position - oldDragPos) / dtSec else 0.0
                    invalidate()
                    scheduleSeek()
                }
            }

            if (inertiaRunning && !dragging && duration > 0.0) {
                if (dt in 1..200) {
                    val dtSec = (dt.coerceAtMost(50L)) / 1000.0
                    if (inertiaLate) {
                        val elapsed = (now - inertiaLateStartAt) / 1000.0
                        val durSec = inertiaLateDurationMs / 1000.0
                        val u = (elapsed / durSec).coerceIn(0.0, 1.0)
                        val frac = if (u <= 0.5) 1.0 else {
                            val s = (u - 0.5) / 0.5
                            (1.0 - s * s * s * s).coerceAtLeast(0.0)
                        }
                        inertiaVelocity = (inertiaLateV0Px * frac).toFloat()
                    }
                    if (inertiaProfileActive) {
                        val elapsed = (now - profileStartAt) / 1000.0
                        val durSec = profileDurationMs / 1000.0
                        val u = (elapsed / durSec).coerceIn(0.0, 1.0)
                        val q = fastSlowFastQ(u)
                        inertiaVelocity = (profileSign * (profileStopPx + (profileV0Px - profileStopPx) * q)).toFloat()
                    }
                    position = (position + inertiaVelocity * dtSec / pxPerSecond)
                        .coerceIn(0.0, duration)
                    if (inertiaUniform) {
                        if (now >= inertiaUniformStopAt) inertiaVelocity = 0f
                    } else if (!inertiaLate && !inertiaProfileActive) {
                        inertiaVelocity *= Math.pow((if (mseInertia) inertiaFrictionMse else inertiaFriction).toDouble(), dtSec * 60.0).toFloat()
                    }
                    invalidate()
                    if (seekDuringInertia) {
                        expectedSeek = position
                        expectedUntil = SystemClock.uptimeMillis() + expectedWindowMs
                        onSeek?.invoke(position)
                    }
                    // В вебе во время инерции плеер не трогаем —
                }
                val stopNow = when {
                    inertiaUniform -> now >= inertiaUniformStopAt
                    inertiaLate -> now >= inertiaLateStopAt
                    inertiaProfileActive -> now >= profileStopAt
                    else -> abs(inertiaVelocity) < stopSpeedSec * pxPerSecond
                }
                if (stopNow) {
                    inertiaRunning = false
                    inertiaUniform = false
                    inertiaLate = false
                    inertiaProfileActive = false
                    inertiaVelocity = 0f
                    dragVelocitySecPerSec = 0.0
                    expectedSeek = position
                    expectedUntil = SystemClock.uptimeMillis() + expectedWindowMs
                    onSeek?.invoke(position)
                    onSeekEnd?.invoke()
                }
            }

            if (!dragging && duration > 0.0) {
                if (!inertiaRunning && playing && !buffering && dt in 1..200) {
                    position = (position + dt / 1000.0 * rate).coerceAtMost(duration)
                }
                // принудительная синхронизация, если данных давно нет
                if (now - lastSyncAt > syncStaleMs) expectedSeek = null
                invalidate()
                scheduleFrame()
            } else {
                lastFrameAt = 0L
            }
        }
    }

    /** Разбудить кадровый цикл (после показа вью, смены вкладки и т.п.). */
    fun resume() {
        lastFrameAt = 0L
        scheduleFrame()
    }

    private fun scheduleFrame() {
        if (dragging || duration <= 0.0) return
        removeCallbacks(frameCallback)
        postOnAnimation(frameCallback)
    }

    override fun onAttachedToWindow() { super.onAttachedToWindow(); scheduleFrame() }
    override fun onDetachedFromWindow() { removeCallbacks(frameCallback); super.onDetachedFromWindow() }

    override fun onVisibilityChanged(changedView: View, visibility: Int) {
        super.onVisibilityChanged(changedView, visibility)
        if (visibility == VISIBLE) resume()
    }

    private fun stripLeft(): Float = if (sideLeft) 0f else width - dp(56f)

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        super.onMeasure(
            MeasureSpec.makeMeasureSpec(dp(160f).toInt(), MeasureSpec.EXACTLY),
            heightMeasureSpec
        )
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (duration <= 0.0) return

        val topPad = dp(padTopDp)
        val bottomPad = dp(padBottomDp)
        val usableH = height - topPad - bottomPad
        if (usableH <= 0f) return

        val cy = topPad + usableH / 2f
        val visual = dp(visualWidthDp)
        val inset = dp(visualInsetDp)
        val left = if (sideLeft) inset else width - inset - visual
        val right = left + visual

        val offsetPx = (position * pxPerSecond).toFloat()
        val half = usableH / 2f
        val firstSec = ((offsetPx - half) / pxPerSecond).toInt() - 1
        val lastSec = ((offsetPx + half) / pxPerSecond).toInt() + 1
        val tickW = dp(tickWidthDp)
        val tickH = dp(tickHeightDp)
        val fadeBand = usableH * 0.28f

        for (sec in firstSec..lastSec) {
            if (sec < 0 || sec > duration) continue
            val y = cy + (sec * pxPerSecond - offsetPx)
            if (y < topPad - tickH || y > height - bottomPad + tickH) continue
            val local = y - topPad
            val fade = when {
                local < fadeBand -> (local / fadeBand).coerceIn(0f, 1f)
                local > usableH - fadeBand -> ((usableH - local) / fadeBand).coerceIn(0f, 1f)
                else -> 1f
            }
            // Затухание нелинейное: к концам прозрачность нарастает быстрее
            val shaped = Math.pow(fade.toDouble(), 1.6).toFloat()
            tickPaint.alpha = (191 * shaped).toInt().coerceIn(0, 255)
            val tickLeft = if (sideLeft) left else right - tickW
            canvas.drawRect(tickLeft, y - tickH / 2f, tickLeft + tickW, y + tickH / 2f, tickPaint)
        }

        val mw = dp(markerWidthDp)
        val mh = dp(markerHeightDp)
        val mx = if (sideLeft) left else right - mw
        markerRect.set(mx, cy - mh / 2f, mx + mw, cy + mh / 2f)
        markerPaint.alpha = 255
        canvas.drawRoundRect(markerRect, mh / 2f, mh / 2f, markerPaint)

        // Таймкод показываем, только когда пользователь взаимодействует
        if (dragging || inertiaRunning) {
            val total = position.toInt().coerceAtLeast(0)
            if (total != labelSec) {
                labelSec = total
                labelText = (total / 60).toString() + ":" + (total % 60).toString().padStart(2, '0')
            }
            val label = labelText
            val tw = textPaint.measureText(label)
            val padH = dp(8f)
            val padV = dp(6f)
            val gap = dp(12f)
            val pillW = tw + padH * 2
            val pillH = textPaint.textSize + padV * 2
            val pillX = if (sideLeft) right + gap else left - gap - pillW
            val pillY = cy - pillH / 2f
            pillRect.set(pillX, pillY, pillX + pillW, pillY + pillH)
            canvas.drawRoundRect(pillRect, dp(6f), dp(6f), pillPaint)
            canvas.drawText(label, pillX + padH, cy + textPaint.textSize / 3f, textPaint)
        }
    }

    /** Ширина видимой ленты у края вью (точка старта и тики). */
    private val tapeStripDp = 48f

    private fun inTapeStrip(x: Float): Boolean {
        if (fullTouch) return true
        return if (sideLeft) x <= dp(tapeStripDp) else x >= width - dp(tapeStripDp)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN && !inTapeStrip(event.x)) {
            return false
        }
        if (duration <= 0.0) return false

        // Полосу проверяем ТОЛЬКО при касании: дальше жест наш,
        // даже если палец уйдёт в сторону.
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            val stripStart = stripLeft()
            if (event.x < stripStart || event.x > stripStart + dp(56f)) return false
        }

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                dragging = true
                inertiaRunning = false
                inertiaUniform = false
                inertiaLate = false
                inertiaProfileActive = false
                parent?.requestDisallowInterceptTouchEvent(true)
                velocityTracker?.recycle()
                velocityTracker = android.view.VelocityTracker.obtain()
                velocityTracker?.addMovement(event)
                dragStartY = event.y
                dragStartPos = position
                dragTargetPos = position
                cancelSeek()
                lastSeekEmitAt = 0L
                seekDirty = false
                onSeekStart?.invoke()
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                if (!dragging) return false
                velocityTracker?.addMovement(event)
                val deltaSec = ((dragStartY - event.y) / pxPerSecond).toDouble()
                dragTargetPos = (dragStartPos + deltaSec).coerceIn(0.0, duration)
                // Скорость скраббера ограничена 40 с/с — иначе цель уезжает
                // вперёд быстрее, чем rate-режим успевает за ней.
                val dtSec = (if (lastFrameAt == 0L) 16L else (SystemClock.uptimeMillis() - lastFrameAt))
                    .coerceIn(1L, 100L) / 1000.0
                val maxStep = if (instantMode) Double.MAX_VALUE
                    else (if (dragTargetPos >= position) dragForwardMaxSec else dragBackwardMaxSec) * dtSec
                val oldMovePos = position
                position = (position + (dragTargetPos - position).coerceIn(-maxStep, maxStep))
                    .coerceIn(0.0, duration)
                dragVelocitySecPerSec = if (dtSec > 0.0) (position - oldMovePos) / dtSec else 0.0
                invalidate()
                scheduleSeek()
                return true
            }
            MotionEvent.ACTION_UP -> {
                if (!dragging) return false
                dragging = false
                parent?.requestDisallowInterceptTouchEvent(false)
                cancelSeek()
                velocityTracker?.computeCurrentVelocity(1000)
                val v = velocityTracker?.yVelocity ?: 0f
                velocityTracker?.recycle()
                velocityTracker = null
                val forward = v < 0f
                val maxInertia = (if (forward) maxForwardSec else maxBackwardSec) * pxPerSecond
                val clamped = if (instantMode) v else v.coerceIn(-maxInertia, maxInertia)
                if (abs(clamped) > inertiaMinPxPerSec) {
                    inertiaUniform = false
                    inertiaLate = false
                    inertiaProfileActive = false
                    val sign = if (clamped < 0f) 1f else -1f
                    if (useFastSlowFast && !instantMode) {
                        val v0Sec = abs(clamped) / pxPerSecond
                        val stopSec = stopSpeedSec
                        val lambda = -60.0 * Math.log(inertiaFriction.toDouble())
                        val oldT = Math.log((v0Sec / stopSec).toDouble()) / lambda
                        val oldTMax = Math.log((maxForwardSec / stopSec).toDouble()) / lambda
                        val scale = if (profileMaxDurationSec > 0f && oldTMax > 0.01)
                            profileMaxDurationSec / oldTMax else 1.0
                        val durSec = oldT * scale
                        if (durSec > 0.05) {
                            inertiaProfileActive = true
                            profileStartAt = SystemClock.uptimeMillis()
                            profileDurationMs = (durSec * 1000.0).toLong()
                            profileStopAt = profileStartAt + profileDurationMs
                            profileV0Px = abs(clamped)
                            profileStopPx = stopSec * pxPerSecond
                            profileSign = sign
                            inertiaVelocity = sign * profileV0Px
                            android.util.Log.d("Sollor", "SCRUB inertia fast-slow-fast T=" +
                                    String.format("%.2f", durSec) + "s scale=" +
                                    String.format("%.2f", scale) + " v0=" +
                                    String.format("%.2f", v0Sec))
                        }
                    }
                    if (!inertiaProfileActive) {
                        inertiaVelocity = -clamped   // свайп вверх (v<0) двигает вперёд
                    }
                    if (!inertiaProfileActive) android.util.Log.d("Sollor", "SCRUB inertia maxF=" + maxForwardSec + " maxB=" + maxBackwardSec + " stop=" + stopSpeedSec + " friction=0.985445")
                    inertiaRunning = true
                    lastInertiaSeekAt = SystemClock.uptimeMillis()
                    lastFrameAt = 0L
                    postOnAnimation(frameCallback)
                    return true
                }
                expectedSeek = position
                expectedUntil = SystemClock.uptimeMillis() + expectedWindowMs
                onSeek?.invoke(position)
                onSeekEnd?.invoke()
                lastFrameAt = 0L
                scheduleFrame()
                return true
            }
            MotionEvent.ACTION_CANCEL -> {
                if (!dragging) return false
                dragging = false
                inertiaRunning = false
                inertiaUniform = false
                inertiaLate = false
                inertiaProfileActive = false
                parent?.requestDisallowInterceptTouchEvent(false)
                cancelSeek()
                velocityTracker?.recycle()
                velocityTracker = null
                // инерцию не запускаем: жест забрала система,
                // но финальную перемотку применяем
                expectedSeek = position
                expectedUntil = SystemClock.uptimeMillis() + expectedWindowMs
                onSeek?.invoke(position)
                onSeekEnd?.invoke()
                lastFrameAt = 0L
                scheduleFrame()
                return true
            }
        }
        return super.onTouchEvent(event)
    }

    private fun scheduleSeek() {
        if (seekImmediate) {
            expectedSeek = position
            expectedUntil = SystemClock.uptimeMillis() + expectedWindowMs
            onSeek?.invoke(position)
            return
        }
        // Throttle (leading + trailing) только для live-драга: при движении
        // пальца нельзя отменять запланированный вызов, иначе onSeek
        // случится только после остановки/отпускания.
        if (dragging) {
            seekDirty = true
            if (seekRunnable != null) return
            val now = SystemClock.uptimeMillis()
            val elapsed = if (lastSeekEmitAt == 0L) dragSeekThrottleMs else now - lastSeekEmitAt
            val delay = if (elapsed >= dragSeekThrottleMs) 0L else dragSeekThrottleMs - elapsed
            val r = Runnable {
                seekRunnable = null
                seekDirty = false
                lastSeekEmitAt = SystemClock.uptimeMillis()
                expectedSeek = position
                expectedUntil = SystemClock.uptimeMillis() + expectedWindowMs
                onSeek?.invoke(position)
                if (seekDirty) scheduleSeek()
            }
            seekRunnable = r
            postDelayed(r, delay)
            return
        }
        cancelSeek()
        val r = Runnable {
            seekRunnable = null
            expectedSeek = position
            expectedUntil = SystemClock.uptimeMillis() + expectedWindowMs
            onSeek?.invoke(position)
        }
        seekRunnable = r
        postDelayed(r, seekDebounceMs)
    }

    private fun cancelSeek() {
        seekRunnable?.let { removeCallbacks(it) }
        seekRunnable = null
        seekDirty = false
    }
}
