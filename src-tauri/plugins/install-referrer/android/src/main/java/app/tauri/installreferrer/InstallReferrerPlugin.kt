package app.tauri.installreferrer

import android.os.Handler
import android.os.Looper
import android.util.Log
import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerStateListener
import com.android.installreferrer.api.InstallReferrerClient.InstallReferrerResponse
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.net.URLDecoder
import java.nio.charset.StandardCharsets

/**
 * Google Play Install Referrer bridge.
 *
 * Reads the referrer string Google Play attaches to the install (present
 * when the Play listing was reached via a Google Ads click linked to this
 * app) and parses out gclid/utm_* fields so the JS side can attribute a
 * later Google Play Billing purchase back to the ad click.
 *
 * Docs:
 *  - Install Referrer API: https://developer.android.com/google/play/installreferrer/library
 *  - Tauri v2 mobile plugins: https://v2.tauri.app/develop/plugins/#mobile-plugin
 *
 * Wiring: this class lives in the standalone `tauri-plugin-install-referrer`
 * crate (src-tauri/tauri-plugin-install-referrer), not in the ephemeral
 * `src-tauri/gen/android` tree. The Rust side
 * (tauri-plugin-install-referrer/src/mobile.rs) calls
 * `register_android_plugin("app.tauri.installreferrer", "InstallReferrerPlugin")`
 * then `run_mobile_plugin("getInstallReferrer", ())`, which invokes the
 * `@Command fun getInstallReferrer` below.
 */
@TauriPlugin
class InstallReferrerPlugin(private val activity: android.app.Activity) : Plugin(activity) {

    private companion object {
        const val TAG = "InstallReferrerPlugin"

        // InstallReferrerClient.startConnection() can hang indefinitely if
        // the Play Store service on-device is stuck/unresponsive. Enforce a
        // hard timeout so the JS promise always resolves in bounded time
        // instead of leaving the frontend awaiting forever.
        const val CONNECTION_TIMEOUT_MS = 5000L
    }

    @Command
    fun getInstallReferrer(invoke: Invoke) {
        val referrerClient = InstallReferrerClient.newBuilder(activity.applicationContext).build()
        val mainHandler = Handler(Looper.getMainLooper())

        // Guards against resolving/endConnection() being invoked twice —
        // once from the Play callback, once from the timeout fallback.
        var settled = false

        fun finish(referrerRaw: String?) {
            if (settled) return
            settled = true
            mainHandler.removeCallbacksAndMessages(null)

            val result = JSObject()
            populateResult(result, referrerRaw)
            invoke.resolve(result)

            try {
                referrerClient.endConnection()
            } catch (error: Exception) {
                Log.w(TAG, "Failed to close install referrer connection", error)
            }
        }

        mainHandler.postDelayed({
            Log.w(TAG, "Install Referrer connection timed out after ${CONNECTION_TIMEOUT_MS}ms")
            finish(null)
        }, CONNECTION_TIMEOUT_MS)

        try {
            referrerClient.startConnection(object : InstallReferrerStateListener {
                override fun onInstallReferrerSetupFinished(responseCode: Int) {
                    when (responseCode) {
                        InstallReferrerResponse.OK -> {
                            try {
                                val referrerDetails = referrerClient.installReferrer
                                finish(referrerDetails.installReferrer)
                            } catch (error: Exception) {
                                Log.w(TAG, "Failed to read install referrer details", error)
                                finish(null)
                            }
                        }
                        InstallReferrerResponse.FEATURE_NOT_SUPPORTED -> {
                            Log.i(TAG, "Install Referrer API not supported on this device")
                            finish(null)
                        }
                        InstallReferrerResponse.SERVICE_UNAVAILABLE -> {
                            Log.i(TAG, "Install Referrer service unavailable (no Play Store connection)")
                            finish(null)
                        }
                        InstallReferrerResponse.DEVELOPER_ERROR -> {
                            Log.w(TAG, "Install Referrer developer error (bad client config)")
                            finish(null)
                        }
                        else -> {
                            Log.w(TAG, "Install Referrer unexpected response code: $responseCode")
                            finish(null)
                        }
                    }
                }

                override fun onInstallReferrerServiceDisconnected() {
                    // Connection dropped before setup finished (e.g. Play
                    // Store process killed mid-handshake). Do not retry —
                    // resolve with empty fields if we haven't already.
                    Log.i(TAG, "Install Referrer service disconnected before setup finished")
                    finish(null)
                }
            })
        } catch (error: Exception) {
            // startConnection() itself can throw if Play Store is entirely
            // missing (e.g. some emulators, Play-less Android forks). Never
            // let this crash the app.
            Log.e(TAG, "startConnection() threw", error)
            finish(null)
        }
    }

    /** Parses the raw `installReferrer` query string and fills [result]. */
    private fun populateResult(result: JSObject, referrerRaw: String?) {
        result.put("referrerRaw", referrerRaw)
        result.put("gclid", null as String?)
        result.put("utmSource", null as String?)
        result.put("utmMedium", null as String?)
        result.put("utmCampaign", null as String?)

        if (referrerRaw.isNullOrEmpty()) return

        val params = parseQueryString(referrerRaw)
        result.put("gclid", params["gclid"])
        result.put("utmSource", params["utm_source"])
        result.put("utmMedium", params["utm_medium"])
        result.put("utmCampaign", params["utm_campaign"])
    }

    /** Parses a `key=value&key2=value2` string with URL-decoded values. */
    private fun parseQueryString(query: String): Map<String, String> {
        val result = mutableMapOf<String, String>()

        for (pair in query.split("&")) {
            if (pair.isEmpty()) continue

            val separatorIndex = pair.indexOf("=")
            if (separatorIndex < 0) continue

            val key = pair.substring(0, separatorIndex)
            val rawValue = pair.substring(separatorIndex + 1)

            try {
                result[key] = URLDecoder.decode(rawValue, StandardCharsets.UTF_8.name())
            } catch (error: Exception) {
                Log.w(TAG, "Failed to URL-decode install referrer param '$key'", error)
                result[key] = rawValue
            }
        }

        return result
    }
}
