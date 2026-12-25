package app.tauri.fcm

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import app.tauri.Logger
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlin.random.Random

class PushService : FirebaseMessagingService() {
    private val tag = "PushService"
    private val channelId = "push"

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        Logger.info(tag, "FCM token refreshed")
        FcmPlugin.instance?.notifyTokenRefresh(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)

        val title = message.notification?.title ?: message.data["title"] ?: applicationInfo.loadLabel(packageManager).toString()
        val body = message.notification?.body ?: message.data["body"] ?: ""
        val url = message.data["url"]
        FcmPlugin.instance?.notifyMessageReceived(title, body, url)
        // Always let Android display the notification. A plugin instance can
        // remain alive while the WebView is backgrounded/suspended, so using
        // instance != null as a foreground check can silently lose pushes.
        showNotification(title, body, url)
    }

    private fun showNotification(title: String, body: String, url: String?) {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(
                    channelId,
                    "Notificações",
                    NotificationManager.IMPORTANCE_DEFAULT,
                )
            )
        }

        val notificationId = Random.nextInt()
        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (url != null) putExtra("push_url", url)
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            // Um código por aviso: com o mesmo código, um toque abriria a URL do último push.
            notificationId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val icon = resources.getIdentifier("ic_launcher", "mipmap", packageName)
            .takeIf { it != 0 } ?: android.R.drawable.ic_dialog_info

        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()

        manager.notify(notificationId, notification)
    }
}
