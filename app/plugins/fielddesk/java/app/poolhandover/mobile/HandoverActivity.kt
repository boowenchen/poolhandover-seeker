package app.poolhandover.mobile

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import com.facebook.react.ReactActivity

/** Deliver cold and warm Android shares through the same React Native Linking route. */
abstract class HandoverActivity : ReactActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        setIntent(route(intent))
        super.onCreate(savedInstanceState)
    }

    override fun onNewIntent(intent: Intent) {
        val incoming = route(intent)
        setIntent(incoming)
        super.onNewIntent(incoming)
    }

    private fun route(incoming: Intent): Intent {
        if (incoming.action != Intent.ACTION_SEND || incoming.type != "text/plain") return incoming
        val clipboard = incoming.clipData
        val text = incoming.getCharSequenceExtra(Intent.EXTRA_TEXT)
            ?: if (clipboard != null && clipboard.itemCount > 0) clipboard.getItemAt(0).text else null
        val link = Uri.Builder().scheme("poolhandover").authority("share")
            .appendQueryParameter("text", text?.take(65536)?.toString().orEmpty()).build()
        return Intent(Intent.ACTION_VIEW, link)
    }
}
