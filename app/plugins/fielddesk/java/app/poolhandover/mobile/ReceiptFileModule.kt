package app.poolhandover.mobile

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.*
import java.io.ByteArrayOutputStream

class ReceiptFileModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    companion object {
        const val NAME = "ReceiptFile"
        private const val REQUEST = 19527
    }
    override fun getName() = NAME
    private var pending: Promise? = null
    private val listener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != REQUEST) return
            val result = pending ?: return
            pending = null
            val uri = data?.data
            if (resultCode != Activity.RESULT_OK || uri == null) { result.resolve(null); return }
            Thread {
                try {
                    require(uri.scheme == "content")
                    val text = requireNotNull(context.contentResolver.openInputStream(uri)).use { input ->
                        val output = ByteArrayOutputStream()
                        val buffer = ByteArray(4096)
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            require(output.size() + count <= 96000)
                            output.write(buffer, 0, count)
                        }
                        output.toString("UTF-8")
                    }
                    result.resolve(text)
                } catch (error: Exception) { result.reject("RECEIPT_FILE", error) }
            }.start()
        }
    }
    init { context.addActivityEventListener(listener) }

    @ReactMethod
    fun open(result: Promise) {
        UiThreadUtil.runOnUiThread {
            if (pending != null) { result.reject("BUSY", "File picker already open"); return@runOnUiThread }
            try {
                val activity = requireNotNull(context.currentActivity)
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain"))
                pending = result
                activity.startActivityForResult(intent, REQUEST)
            } catch (error: Exception) { pending = null; result.reject("RECEIPT_FILE", error) }
        }
    }

    override fun invalidate() {
        context.removeActivityEventListener(listener)
        super.invalidate()
    }
}
