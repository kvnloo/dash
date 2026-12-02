package app.dash.call

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Keeps the process, and so the WebRTC peer and its microphone, alive while a z0live call runs.
 * Android 14+ revokes background mic access unless a foreground service of type microphone is
 * running, and that service must be started while the app is visible (the module's start()).
 */
class DashCallService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null
  private var muted = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_HANGUP -> { hangup(); return START_NOT_STICKY }
      ACTION_MUTE -> { DashCallBridge.listener?.invoke(DashCallBridge.MUTE); return START_NOT_STICKY }
      ACTION_MUTED -> muted = intent.getBooleanExtra(EXTRA_MUTED, false)
    }
    present()
    acquireWakeLock()
    return START_NOT_STICKY
  }

  override fun onCreate() {
    super.onCreate()
    running = this
  }

  override fun onDestroy() {
    if (running === this) running = null
    releaseWakeLock()
    super.onDestroy()
  }

  /** Hang up from the notification: JS owns the call, so ask it; with no JS listener just end the service. */
  /** Mute state shown on the notification; the module calls this only while the service runs. */
  private fun showMuted(value: Boolean) {
    muted = value
    getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification())
  }

  private fun hangup() {
    val listener = DashCallBridge.listener
    if (listener != null) listener(DashCallBridge.HANGUP) else shutdown()
  }

  private fun shutdown() {
    releaseWakeLock()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun present() {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL, "Live voice call", NotificationManager.IMPORTANCE_LOW)
          .apply { setShowBadge(false) },
      )
    }
    val notification = notification()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun notification(): Notification {
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL)
      else @Suppress("DEPRECATION") Notification.Builder(this)
    return builder
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("Dash voice call")
      .setContentText(if (muted) "Muted" else "Live with Hermes")
      .setCategory(Notification.CATEGORY_CALL)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setContentIntent(open)
      .addAction(Notification.Action.Builder(null, if (muted) "Unmute" else "Mute", action(ACTION_MUTE, 1)).build())
      .addAction(Notification.Action.Builder(null, "Hang up", action(ACTION_HANGUP, 2)).build())
      .build()
  }

  private fun action(name: String, code: Int): PendingIntent =
    PendingIntent.getService(
      this, code, Intent(this, DashCallService::class.java).setAction(name),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

  private fun acquireWakeLock() {
    if (wakeLock?.isHeld == true) return
    val power = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dash:call").apply { setReferenceCounted(false); acquire(MAX_CALL_MS) }
  }

  private fun releaseWakeLock() {
    wakeLock?.takeIf { it.isHeld }?.release()
    wakeLock = null
  }

  companion object {
    @Volatile private var running: DashCallService? = null
    fun setMuted(value: Boolean) { running?.showMuted(value) }
    const val ACTION_MUTED = "app.dash.call.MUTED"
    const val ACTION_HANGUP = "app.dash.call.HANGUP"
    const val ACTION_MUTE = "app.dash.call.MUTE"
    const val EXTRA_MUTED = "muted"
    private const val CHANNEL = "dash-call"
    private const val NOTIFICATION_ID = 4107
    // Safety net only: a call that never reports its end cannot pin the CPU awake forever.
    private const val MAX_CALL_MS = 4L * 60 * 60 * 1000
  }
}
