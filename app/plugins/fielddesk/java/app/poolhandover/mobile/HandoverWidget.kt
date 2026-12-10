package app.poolhandover.mobile

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.widget.RemoteViews

class HandoverWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        update(context, manager, ids)
    }

    companion object {
        const val STORE = "handover_widget"

        fun update(context: Context, manager: AppWidgetManager,
                   ids: IntArray = manager.getAppWidgetIds(ComponentName(context, HandoverWidget::class.java))) {
            if (ids.isEmpty()) return
            val watch = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
            val views = RemoteViews(context.packageName, R.layout.handover_widget)
            val route = Uri.Builder().scheme("poolhandover").authority("watch")
            if (watch.contains("oldAddress")) {
                val status = watch.getString("status", "")
                views.setTextViewText(R.id.watch_status, status)
                val color = when (status) {
                    "CONFIRMED" -> "#A6E7C4"
                    "DIFFERENT_MINT" -> "#FFADA2"
                    else -> "#F1CF96"
                }
                views.setTextColor(R.id.watch_status, Color.parseColor(color))
                val old = watch.getString("oldName", "").orEmpty()
                val next = watch.getString("nextName", "").orEmpty()
                if (status == "SPLIT_ACTIVE") {
                    views.setTextViewText(R.id.watch_old, "Watching ${old.substringBefore(" · ")} · ${next.substringBefore(" · ")}")
                    views.setViewVisibility(R.id.watch_next, android.view.View.GONE)
                } else {
                    views.setTextViewText(R.id.watch_old, context.getString(R.string.watch_from, old))
                    views.setTextViewText(R.id.watch_next, context.getString(R.string.watch_to, next))
                    views.setViewVisibility(R.id.watch_next, android.view.View.VISIBLE)
                }
                views.setTextViewText(R.id.watch_time, watch.getString("updatedUtc", ""))
                route.appendQueryParameter("old", watch.getString("oldAddress", ""))
                route.appendQueryParameter("next", watch.getString("nextAddress", ""))
            }
            val open = Intent(Intent.ACTION_VIEW, route.build(), context, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            val pending = PendingIntent.getActivity(context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            views.setOnClickPendingIntent(R.id.watch_widget, pending)
            manager.updateAppWidget(ids, views)
        }
    }
}
