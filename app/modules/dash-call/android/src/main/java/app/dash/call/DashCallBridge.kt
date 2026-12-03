package app.dash.call

/** Notification taps reach JS through this single listener; the module sets it while it is alive. */
object DashCallBridge {
  const val HANGUP = "hangup"
  const val MUTE = "mute"
  @Volatile var listener: ((String) -> Unit)? = null
}
