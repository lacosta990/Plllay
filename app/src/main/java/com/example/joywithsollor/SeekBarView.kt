package com.example.joywithsollor

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.AttributeSet
import android.view.View

/** Горизонтальный прогресс воспроизведения: только отображение. */
class SeekBarView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null
) : View(context, attrs) {

    private val density = resources.displayMetrics.density
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFE2104C.toInt() }
    private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x33FFFFFF }
    private val bufferPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x66FFFFFF }
    private val markerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF6C6F7E.toInt()
        strokeWidth = 1.5f * density
    }
    private val h = 4 * density

    var progress: Double = 0.0
        set(value) { field = value.coerceIn(0.0, 1.0); invalidate() }

    var buffered: Double = 0.0
        set(value) { field = value.coerceIn(0.0, 1.0); invalidate() }

    /** Доли 0..1, где рисуем отметки таймкодов. */
    var markers: List<Float> = emptyList()
        set(value) { field = value; invalidate() }

    /** Сдвиг линии вверх от низа вью; для play panel линия на нижней границе панели. */
    var lineBottomInset: Float = 0f
        set(value) { field = value; invalidate() }

    /** Доля 0..1, куда пользователь ткнул или дотянул. */
    var onSeek: ((Double, Boolean) -> Unit)? = null   // (доля, отпускание)

    private val thumbR = 7 * density

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        // высота = зона касания (48dp), линия рисуется по центру
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cy = if (lineBottomInset > 0f) height - lineBottomInset else height / 2f
        canvas.drawRect(0f, cy - h / 2f, width.toFloat(), cy + h / 2f, trackPaint)
        val bw = width * buffered.toFloat()
        if (buffered > 0.0) canvas.drawRect(0f, cy - h / 2f, bw, cy + h / 2f, bufferPaint)
        val w = width * progress.toFloat()
        canvas.drawRect(0f, cy - h / 2f, w, cy + h / 2f, fillPaint)
        if (markers.isNotEmpty() && width > 1) {
            val top = cy - 8f * density
            val bottom = cy + 1f * density
            for (m in markers) {
                val x = width * m.coerceIn(0f, 1f)
                canvas.drawLine(x, top, x, bottom, markerPaint)
            }
        }
        // защита от нулевой ширины на первом кадре раскладки
        if (width <= 1) return
        val r = thumbR.coerceAtMost(width / 2f)
        val cx = w.coerceIn(r, width - r).coerceAtLeast(r)
        canvas.drawCircle(cx, cy, r, fillPaint)
    }

    override fun onTouchEvent(event: android.view.MotionEvent): Boolean {
        when (event.actionMasked) {
            android.view.MotionEvent.ACTION_DOWN -> {
                if (BuildConfig.DEBUG) android.util.Log.d("Sollor", "SEEKTOUCH down x=" + event.x + " w=" + width)
                parent?.requestDisallowInterceptTouchEvent(true)
                val f = (event.x.toDouble() / width.coerceAtLeast(1).toDouble()).coerceIn(0.0, 1.0)
                progress = f
                onSeek?.invoke(f, false)
                return true
            }
            android.view.MotionEvent.ACTION_MOVE -> {
                val f = (event.x.toDouble() / width.coerceAtLeast(1).toDouble()).coerceIn(0.0, 1.0)
                progress = f          // только визуальный предпросмотр
                return true
            }
            android.view.MotionEvent.ACTION_UP -> {
                if (BuildConfig.DEBUG) android.util.Log.d("Sollor", "SEEKTOUCH up x=" + event.x)
                val f = (event.x.toDouble() / width.coerceAtLeast(1).toDouble()).coerceIn(0.0, 1.0)
                progress = f
                onSeek?.invoke(f, true)
                return true
            }
            android.view.MotionEvent.ACTION_CANCEL -> {
                val f = (event.x.toDouble() / width.coerceAtLeast(1).toDouble()).coerceIn(0.0, 1.0)
                progress = f
                onSeek?.invoke(f, true)
                return true
            }
        }
        return super.onTouchEvent(event)
    }
}
