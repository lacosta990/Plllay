package com.example.joywithsollor

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.TextView

/**
 * На время удержания forward показывает «x2» на месте play/pause,
 * скрывая только иконку: фон-круг кнопки остаётся видимым.
 */
class RateHoldBadge(private val activity: Activity) {
    private var badge: TextView? = null
    private var button: ImageButton? = null
    private var oldImageAlpha = 255

    fun show(playButton: ImageButton?, onClick: (() -> Unit)? = null) {
        hide()
        val b = playButton ?: return
        val decor = activity.window?.decorView as? ViewGroup ?: return
        if (b.width <= 0 || b.height <= 0) return
        val loc = IntArray(2)
        b.getLocationInWindow(loc)
        val tv = TextView(activity).apply {
            text = "x2"
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            textSize = 16f
            setTypeface(typeface, Typeface.BOLD)
            includeFontPadding = false
            background = null
            isClickable = onClick != null
            isFocusable = false
        }
        if (onClick != null) tv.setOnClickListener { onClick() }
        val lp = FrameLayout.LayoutParams(b.width, b.height).apply {
            leftMargin = loc[0]
            topMargin = loc[1]
            gravity = Gravity.TOP or Gravity.LEFT
        }
        oldImageAlpha = b.imageAlpha
        b.imageAlpha = 0
        decor.addView(tv, lp)
        badge = tv
        button = b
    }

    fun hide() {
        badge?.let { tv -> (tv.parent as? ViewGroup)?.removeView(tv) }
        badge = null
        button?.imageAlpha = oldImageAlpha
        button = null
        oldImageAlpha = 255
    }
}
