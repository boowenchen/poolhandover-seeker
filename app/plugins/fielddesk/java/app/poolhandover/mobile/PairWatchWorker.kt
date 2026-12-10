package app.poolhandover.mobile

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.*
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

class PairWatchWorker(private val ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    companion object {
        private const val CHANNEL = "pair-changes"
        private val connected = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        private fun store(ctx: Context) = ctx.getSharedPreferences(HandoverWidget.STORE, Context.MODE_PRIVATE)
        private fun key(mint: String, old: String, next: String) = "pair/$mint/$old/$next"
        private fun utc(pattern: String) = SimpleDateFormat(pattern,Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC"); isLenient = false
        }

        fun schedule(ctx: Context) {
            val job = PeriodicWorkRequest.Builder(PairWatchWorker::class.java, 15, TimeUnit.MINUTES)
                .setInitialDelay(15, TimeUnit.MINUTES).setConstraints(connected).build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("watched-pair", ExistingPeriodicWorkPolicy.KEEP, job)
        }

        fun checkNow(ctx: Context) {
            val job = OneTimeWorkRequest.Builder(PairWatchWorker::class.java).setConstraints(connected).build()
            WorkManager.getInstance(ctx).enqueueUniqueWork("check-watched-pair", ExistingWorkPolicy.KEEP, job)
        }

        @Synchronized
        fun configure(ctx: Context, mint: String, old: String, next: String, oldName: String,
                      nextName: String, status: String, time: Long, origin: String) {
            val pref = store(ctx)
            check(pref.edit().putString("mint", mint).putString("oldAddress",old).putString("nextAddress",next)
                .putString("oldName",oldName).putString("nextName",nextName).putString("origin",origin).commit())
            observe(ctx, mint, old, next, status, time)
            schedule(ctx)
        }

        fun history(ctx: Context): String = store(ctx).getString("history","[]") ?: "[]"

        // Keep unsigned local lifecycle evidence separate from the original signed messages.
        @Synchronized
        private fun observe(ctx: Context, mint: String, old: String, next: String, status: String, observed: Long) {
            val pref = store(ctx)
            val pair = key(mint, old, next)
            val latest = JSONObject(pref.getString(pair, "{}") ?: "{}")
            val editor = pref.edit()
            var change: JSONObject? = null
            if (observed > latest.optLong("at", -1)) {
                val previous = latest.optString("status")
                latest.put("status",status).put("at",observed)
                editor.putString(pair,latest.toString())
                if (previous.isNotEmpty() && previous != status) {
                    change = JSONObject().put("mint",mint).put("old",old).put("next",next)
                        .put("from",previous).put("to",status).put("at",observed)
                    editor.putString("history",JSONArray(history(ctx)).put(change).toString())
                }
            }
            val label = utc("yyyy-MM-dd HH:mm:ss 'UTC'").format(Date(latest.getLong("at")))
            check(editor.putString("status",latest.getString("status")).putString("updatedUtc",label).commit())
            HandoverWidget.update(ctx, AppWidgetManager.getInstance(ctx))
            if (change != null) notifyChange(ctx, change)
        }

        private fun notifyChange(ctx: Context, change: JSONObject) {
            if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
            val manager = ctx.getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(
                NotificationChannel(CHANNEL, "Watched pools", NotificationManager.IMPORTANCE_DEFAULT))
            val open = Intent(Intent.ACTION_VIEW, Uri.parse("poolhandover://journal"), ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            val tap = PendingIntent.getActivity(ctx, 1, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val from = change.getString("from")
            val to = change.getString("to")
            val detail = if (from == "CONFIRMED" && to == "SPLIT_ACTIVE") "Old pool resumed trading · $from → $to" else "$from → $to"
            val notification = NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_popup_sync).setContentTitle("Receipt superseded — re-check")
                .setContentText(detail).setStyle(NotificationCompat.BigTextStyle().bigText(detail))
                .setAutoCancel(true).setContentIntent(tap).build()
            manager.notify(1200, notification)
        }

        @Synchronized
        private fun applyIfWatched(ctx: Context, mint: String, old: String, next: String, origin: String, status: String, at: Long) {
            val pref = store(ctx)
            if (pref.getString("mint","") == mint && pref.getString("oldAddress","") == old &&
                pref.getString("nextAddress","") == next && pref.getString("origin","") == origin) {
                observe(ctx,mint,old,next,status,at)
            }
        }
    }

    private data class Pool(val mint: String, val buys: Long?, val sells: Long?, val destination: String?, val at: Long) {
        val active get() = (buys ?: 0) > 0 || (sells ?: 0) > 0
    }

    private fun read(origin: String, address: String, mint: String): Pool {
        val endpoint = if (origin.isEmpty()) "https://api.geckoterminal.com/api/v2/networks/solana/pools/$address?include_composition=true"
            else "$origin/pools/$address"
        val connection = URL(endpoint).openConnection() as HttpURLConnection
        val body = try {
            connection.connectTimeout = 12000
            connection.readTimeout = 12000
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Accept","application/json")
            check(connection.responseCode == 200)
            JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
        } finally { connection.disconnect() }
        val at = if (origin.isEmpty()) System.currentTimeMillis() else {
            require(body.getString("attribution") == "Powered by CoinGecko" && body.getString("source").isNotBlank())
            val stamp = body.getString("dataTimestamp")
            require(stamp.matches(Regex("""\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z""")))
            utc("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").parse(stamp)!!.time
        }
        val p = body.getJSONObject("data")
        val a = p.getJSONObject("attributes")
        require(p.getString("id") == "solana_$address" && p.getString("type") == "pool" && a.getString("address") == address)
        val relationships = p.getJSONObject("relationships")
        fun token(side: String): String {
            val id = relationships.getJSONObject(side).getJSONObject("data").getString("id")
            require(id.matches(Regex("solana_[1-9A-HJ-NP-Za-km-z]{32,44}")))
            return id.substring(7)
        }
        val base = token("base_token")
        val quote = token("quote_token")
        val reverse = quote == mint && base != mint
        val h1 = a.getJSONObject("transactions").getJSONObject("h1")
        fun count(name: String): Long? = if (h1.isNull(name)) null else
            h1.getStringOrNumber(name).toDouble().let { require(it.isFinite() && it >= 0 && it == it.toLong().toDouble()); it.toLong() }
        val launch = a.optJSONObject("launchpad_details")
        val destination = if (!reverse && launch?.opt("completed") == true) launch.optString("migrated_destination_pool_address") else null
        return Pool(if (reverse) quote else base,count(if (reverse) "sells" else "buys"),
            count(if (reverse) "buys" else "sells"),destination,at)
    }

    private fun JSONObject.getStringOrNumber(name: String): String = get(name).let { value ->
        require(value is String || value is Number)
        value.toString()
    }

    override fun doWork(): Result {
        val values = store(ctx).all
        val mint = values["mint"] as? String ?: return Result.success()
        val old = values["oldAddress"] as String
        val next = values["nextAddress"] as String
        val origin = values["origin"] as String
        return try {
            val former = read(origin,old,mint)
            val incoming = read(origin,next,mint)
            val status = when {
                former.mint != mint || incoming.mint != mint -> "DIFFERENT_MINT"
                former.active && incoming.active -> "SPLIT_ACTIVE"
                former.buys == 0L && former.sells == 0L && incoming.active && former.destination == next -> "CONFIRMED"
                else -> "AMBIGUOUS"
            }
            applyIfWatched(ctx,mint,old,next,origin,status,minOf(former.at,incoming.at))
            Result.success()
        } catch (_: Exception) {
            // An unavailable or incomplete observation must never supersede a receipt.
            if (runAttemptCount < 2) Result.retry() else Result.failure()
        }
    }
}
