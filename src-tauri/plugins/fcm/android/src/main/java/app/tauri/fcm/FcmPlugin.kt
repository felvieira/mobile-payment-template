package app.tauri.fcm

import android.app.Activity
import android.content.Intent
import android.webkit.WebView
import app.tauri.Logger
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.FirebaseApp

@TauriPlugin
class FcmPlugin(private val activity: Activity) : Plugin(activity) {
    private val tag = "FcmPlugin"

    companion object {
        @Volatile
        var instance: FcmPlugin? = null
    }

    override fun load(webView: WebView) {
        super.load(webView)
        instance = this
    }

    @Command
    fun getLaunchUrl(invoke: Invoke) {
        val url = activity.intent?.getStringExtra("push_url")
        activity.intent?.removeExtra("push_url")
        invoke.resolve(JSObject().apply { put("url", url) })
    }

    // Chamado pela MainActivity (scripts/mobile-config.mjs) quando o push é tocado com o app aberto.
    fun handleNewIntent(intent: Intent) {
        val url = intent.getStringExtra("push_url") ?: return
        trigger("pushOpened", JSObject().apply { put("url", url) })
    }

    @Command
    fun getToken(invoke: Invoke) {
        // Sem google-services.json no build o Firebase não inicia; o app segue sem push.
        if (FirebaseApp.getApps(activity).isEmpty()) {
            invoke.resolve(JSObject().apply { put("token", null) })
            return
        }
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            if (task.isSuccessful) {
                invoke.resolve(JSObject().apply { put("token", task.result) })
            } else {
                Logger.error(tag, "Failed to get FCM token", task.exception)
                invoke.reject("Failed to get FCM token: ${task.exception?.message}")
            }
        }
    }

    @Command
    fun deleteToken(invoke: Invoke) {
        FirebaseMessaging.getInstance().deleteToken().addOnCompleteListener { task ->
            invoke.resolve(JSObject().apply { put("success", task.isSuccessful) })
        }
    }

    fun notifyTokenRefresh(token: String) {
        trigger("tokenRefresh", JSObject().apply { put("token", token) })
    }

    fun notifyMessageReceived(title: String?, body: String?, url: String?) {
        trigger("messageReceived", JSObject().apply {
            put("title", title)
            put("body", body)
            put("url", url)
        })
    }
}
