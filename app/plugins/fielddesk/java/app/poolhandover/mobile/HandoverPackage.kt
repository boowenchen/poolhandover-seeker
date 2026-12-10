package app.poolhandover.mobile

import android.appwidget.AppWidgetManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

class HandoverPackage : BaseReactPackage() {
    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
        when (name) {
            HandoverModule.NAME -> HandoverModule(reactContext)
            ReceiptFileModule.NAME -> ReceiptFileModule(reactContext)
            else -> null
        }

    override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
        val name = HandoverModule.NAME
        mapOf(name to ReactModuleInfo(name, HandoverModule::class.java.name, false, false, false, false),
            ReceiptFileModule.NAME to ReactModuleInfo(ReceiptFileModule.NAME, ReceiptFileModule::class.java.name, false, false, false, false))
    }
}

class HandoverModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    companion object { const val NAME = "PoolHandoverAndroid" }

    override fun getName() = NAME

    private val networkManager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private var networkListener: ConnectivityManager.NetworkCallback? = null
    private val changes = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
        if (key == "history") context.emitDeviceEvent("PoolHandoverWatchChanged")
    }
    private val watch = context.getSharedPreferences(HandoverWidget.STORE, Context.MODE_PRIVATE)
    init { watch.registerOnSharedPreferenceChangeListener(changes) }

    private fun stopNetworkListener() {
        networkListener?.let { networkManager.unregisterNetworkCallback(it) }
        networkListener = null
    }

    @ReactMethod
    fun watchBackendNetwork(enabled: Boolean, promise: Promise) {
        reply(promise) {
            if (enabled && networkListener == null) {
                val callback = object : ConnectivityManager.NetworkCallback() {
                    override fun onLost(network: Network) {
                        context.emitDeviceEvent("PoolHandoverNetworkLost")
                    }
                }
                networkManager.registerDefaultNetworkCallback(callback)
                networkListener = callback
            } else if (!enabled) {
                stopNetworkListener()
            }
            networkManager.activeNetwork != null
        }
    }

    override fun invalidate() {
        watch.unregisterOnSharedPreferenceChangeListener(changes)
        stopNetworkListener()
        super.invalidate()
    }

    private fun reply(promise: Promise, operation: () -> Any?) {
        try {
            promise.resolve(operation())
        } catch (error: Exception) {
            promise.reject("ANDROID_HANDOVER", error)
        }
    }

    @ReactMethod
    fun syncWidget(oldName: String, nextName: String, status: String, updated: Double,
                   oldAddress: String, nextAddress: String, mint: String, origin: String, promise: Promise) {
        reply(promise) {
            PairWatchWorker.configure(context,mint,oldAddress,nextAddress,oldName,nextName,status,updated.toLong(),origin)
            null
        }
    }

    @ReactMethod
    fun watchHistory(promise: Promise) { reply(promise) { PairWatchWorker.history(context) } }

    @ReactMethod
    fun checkWatchedPair(promise: Promise) { reply(promise) { PairWatchWorker.checkNow(context); null } }

    @ReactMethod
    fun requestPinWidget(promise: Promise) {
        reply(promise) {
            val manager = AppWidgetManager.getInstance(context)
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.isRequestPinAppWidgetSupported &&
                manager.requestPinAppWidget(ComponentName(context, HandoverWidget::class.java), null, null)
        }
    }

    @ReactMethod
    fun copyText(text: String, promise: Promise) {
        reply(promise) {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            clipboard.setPrimaryClip(ClipData.newPlainText("PoolHandover", text))
            null
        }
    }

    @ReactMethod
    fun readClipboard(promise: Promise) {
        reply(promise) {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val clip = clipboard.primaryClip
            if (clip != null && clip.itemCount > 0) clip.getItemAt(0).text?.toString().orEmpty() else ""
        }
    }
}
