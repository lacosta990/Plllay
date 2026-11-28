package com.example.joywithsollor

import android.content.Context
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import kotlin.math.abs

/**
 * Прозрачный слой над видео: ловит горизонтальные свайпы в фулскрине.
 * Тапы не перехватывает — они уходят дальше, в страницу.
 */
class SwipeLayerView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null
) : View(context, attrs) {

    var onSwipeStart: (() -> Unit)? = null
    var onSwipeMove: ((Float) -> Unit)? = null
    var onSwipeEnd: ((Float) -> Unit)? = null
    /** Короткий тап по видео — возвращаем контролы из прозрачности. */
    var onTap: (() -> Unit)? = null

    private var startX = 0f
    private var lastX = 0f
    private var active = false
    private val threshold = 24f * resources.displayMetrics.density

    override fun onTouchEvent(event: MotionEvent): Boolean {
        android.util.Log.d("SollorSwipe", "ev=" + event.actionMasked + " x=" + event.x + " y=" + event.y + " w=" + width)
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startX = event.x
                lastX = event.x
                active = false
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                if (!active && abs(event.x - startX) > threshold) {
                    active = true
                    onSwipeStart?.invoke()
                }
                if (active) {
                    val dx = event.x - lastX
                    lastX = event.x
                    onSwipeMove?.invoke(dx / width.coerceAtLeast(1))
                }
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                if (active) {
                    val total = (event.x - startX) / width.coerceAtLeast(1)
                    onSwipeEnd?.invoke(total)
                    active = false
                } else {
                    // короткий тап: сообщаем приложению, страница его уже не получит
                    performClick()
                    onTap?.invoke()
                }
                return true
            }
        }
        return super.onTouchEvent(event)
    }

    override fun performClick(): Boolean = super.performClick()
}
