package app.dash.call

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DashCallModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DashCall")
    Events("onAction")
    OnCreate { DashCallBridge.listener = { sendEvent("onAction", mapOf("action" to it)) } }
    OnDestroy { DashCallBridge.listener = null }
    // Call while the app is visible: Android only lets a microphone service start from the foreground.
    Function("start") { muted: Boolean ->
      val context = requireNotNull(appContext.reactContext)
      ContextCompat.startForegroundService(context, intent(context, DashCallService.ACTION_MUTED).putExtra(DashCallService.EXTRA_MUTED, muted))
    }
    Function("setMuted") { muted: Boolean -> DashCallService.setMuted(muted) }
    Function("stop") {
      val context = requireNotNull(appContext.reactContext)
      context.stopService(Intent(context, DashCallService::class.java))
    }
  }

  private fun intent(context: android.content.Context, action: String) =
    Intent(context, DashCallService::class.java).setAction(action)
}
