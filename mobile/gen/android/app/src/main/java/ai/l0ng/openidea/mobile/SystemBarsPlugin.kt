package ai.l0ng.openidea.mobile

import android.app.Activity
import android.graphics.Color
import android.view.View
import androidx.core.graphics.ColorUtils
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
class SystemBarsArgs {
  lateinit var color: List<Int>
}

@InvokeArg
class ImmersiveArgs {
  var immersive: Boolean = false
}

@TauriPlugin
class SystemBarsPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun setColor(invoke: Invoke) {
    val args = invoke.parseArgs(SystemBarsArgs::class.java)
    if (args.color.size != 3 || args.color.any { it !in 0..255 }) {
      invoke.reject("Invalid system bar color")
      return
    }
    val color = Color.rgb(args.color[0], args.color[1], args.color[2])
    activity.runOnUiThread {
      activity.findViewById<View>(android.R.id.content).setBackgroundColor(color)
      val light = ColorUtils.calculateLuminance(color) > 0.179
      val controller = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
      controller.isAppearanceLightStatusBars = light
      controller.isAppearanceLightNavigationBars = light
      (activity as? MainActivity)?.applyTopInset()
      invoke.resolve()
    }
  }

  @Command
  fun setImmersive(invoke: Invoke) {
    val args = invoke.parseArgs(ImmersiveArgs::class.java)
    activity.runOnUiThread {
      (activity as? MainActivity)?.immersiveFullScreen = args.immersive
      applyImmersive(activity, args.immersive)
      invoke.resolve()
    }
  }

  companion object {
    /** Hides the status and navigation bars (the taskbar in Samsung DeX); a swipe shows them for a moment. */
    fun applyImmersive(activity: Activity, immersive: Boolean) {
      val controller = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
      controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      if (immersive) controller.hide(WindowInsetsCompat.Type.systemBars())
      else controller.show(WindowInsetsCompat.Type.systemBars())
    }
  }
}
