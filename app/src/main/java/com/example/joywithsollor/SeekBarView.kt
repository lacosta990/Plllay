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
    private val h = 4 * density

    var progress: Double = 0.0
        set(value) { field = value.coerceIn(0.0, 1.0); invalidate() }

    /** Доля 0..1, куда пользователь ткнул или дотянул. */
    var onSeek: ((Double, Boolean) -> Unit)? = null   // (доля, отпускание)

    private val thumbR = 7 * density

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        super.onMeasure(widthMeasureSpec, MeasureSpec.makeMeasureSpec(h.toInt(), MeasureSpec.EXACTLY))
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cy = height / 2f
        canvas.drawRect(0f, cy - h / 2f, width.toFloat(), cy + h / 2f, trackPaint)
        val w = width * progress.toFloat()
        canvas.drawRect(0f, cy - h / 2f, w, cy + h / 2f, fillPaint)
        canvas.drawCircle(w.coerceIn(thumbR, width - thumbR), cy, thumbR, fillPaint)
    }

    override fun onTouchEvent(event: android.view.MotionEvent): Boolean {
        when (event.actionMasked) {
            android.view.MotionEvent.ACTION_DOWN -> {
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
                val f = (event.x.toDouble() / width.coerceAtLeast(1).toDouble()).coerceIn(0.0, 1.0)
                progress = f
                onSeek?.invoke(f, true)
                return true
            }
            android.view.MotionEvent.ACTION_CANCEL -> return true
        }
        return super.onTouchEvent(event)
    }
}
