package ai.l0ng.openidea.mobile

import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject

class MainActivity : TauriActivity() {
  private var webViewRef: WebView? = null
  private var topInsetDp: Float = 0f
  /** Immersive full screen (Settings › Full Screen on Android), kept when the app comes back. */
  var immersiveFullScreen = false

  fun applyTopInset() {
    val webView = webViewRef ?: return
    val dp = topInsetDp
    webView.post {
      webView.evaluateJavascript(
        "document.documentElement.style.setProperty('--android-safe-top', '${dp}px')",
        null,
      )
    }
  }

  // A server address this activity was started with, until the page takes it: openidea-dex in
  // Termux runs `am start -n ai.l0ng.openidea.mobile/.MainActivity -d <url with token>`.
  @Volatile private var launchUrl: String? = null

  private fun takeLaunch(intent: Intent?) {
    val url = intent?.dataString ?: return
    // Any app can send this intent: only a server on this device is taken.
    if (Regex("^http://(127\\.0\\.0\\.1|localhost)(:\\d+)?(/.*)?$").matches(url)) launchUrl = url
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus && immersiveFullScreen) SystemBarsPlugin.applyImmersive(this, true)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    takeLaunch(intent)
    if (launchUrl != null) webViewRef?.evaluateJavascript("window.dispatchEvent(new Event('openidea:android-launch'))", null)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webViewRef = webView
    applyTopInset()
    // `src/phone/server.ts`: an OpenIDEA server's workbench opens in its own activity.
    webView.addJavascriptInterface(object {
      @JavascriptInterface
      fun openServer(url: String) {
        if (!url.startsWith("http://") && !url.startsWith("https://")) return
        startActivity(Intent(this@MainActivity, ServerActivity::class.java).putExtra(ServerActivity.EXTRA_URL, url))
      }

      @JavascriptInterface
      fun takeLaunchUrl(): String = (launchUrl ?: "").also { launchUrl = null }

      @JavascriptInterface
      fun startTermuxServer(): String = startTermux()

      // `src/phone/termux.ts`: the permission first, then the address of the server on this device.
      @JavascriptInterface
      fun askTermuxPermission(): String = when {
        !hasTermux() -> "no-termux"
        mayRunInTermux() -> "granted"
        else -> "asking".also { askToRunInTermux(TERMUX_ADDRESS_REQUEST) }
      }

      @JavascriptInterface
      fun requestTermuxUrl(id: String): String = requestTermuxAddress(id)
    }, "OpenIdeaAndroid")
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        webView.evaluateJavascript(
          "window.dispatchEvent(new Event('openidea:android-back', { cancelable: true }))"
        ) { unhandled ->
          if (unhandled == "true") moveTaskToBack(true)
        }
      }
    })
  }

  /**
   * Starts `openidea-dex --no-app` in Termux: "started", "no-termux", or "permission"
   * when Android is asking for Termux's permission first (the start follows once it's granted).
   * Termux runs it only with `allow-external-apps = true`, which `openidea-update` sets.
   */
  private fun startTermux(): String {
    if (!hasTermux()) return "no-termux"
    if (!mayRunInTermux()) {
      askToRunInTermux(RUN_COMMAND_REQUEST)
      return "permission"
    }
    return if (runInTermux(termuxCommand("openidea-dex", "--no-app"))) "started" else "no-termux"
  }

  /** Asks Termux for the server's address; the page gets the answer as `openidea:android-termux`. */
  private fun requestTermuxAddress(id: String): String {
    if (!hasTermux() || !mayRunInTermux()) return "failed"
    val result = TermuxAddress.expect(this) { answer ->
      tellTermux(JSONObject().put("id", id).put("status", answer.status).put("url", answer.url))
    }
    val command = termuxCommand("sh", "-c", TermuxAddress.SCRIPT).putExtra("$TERMUX.RUN_COMMAND_PENDING_INTENT", result)
    return if (runInTermux(command)) "requested" else "failed"
  }

  private fun tellTermux(detail: JSONObject) {
    val webView = webViewRef ?: return
    webView.post {
      webView.evaluateJavascript(
        "window.dispatchEvent(new CustomEvent('openidea:android-termux', { detail: $detail }))",
        null,
      )
    }
  }

  private fun hasTermux(): Boolean = try {
    packageManager.getPackageInfo(TERMUX, 0)
    true
  } catch (_: PackageManager.NameNotFoundException) {
    false
  }

  private fun mayRunInTermux() = checkSelfPermission(RUN_COMMAND) == PackageManager.PERMISSION_GRANTED

  private fun askToRunInTermux(request: Int) = runOnUiThread { requestPermissions(arrayOf(RUN_COMMAND), request) }

  private fun termuxCommand(program: String, vararg arguments: String) =
    Intent("$TERMUX.RUN_COMMAND")
      .setClassName(TERMUX, "$TERMUX.app.RunCommandService")
      .putExtra("$TERMUX.RUN_COMMAND_PATH", "/data/data/$TERMUX/files/usr/bin/$program")
      .putExtra("$TERMUX.RUN_COMMAND_ARGUMENTS", arrayOf(*arguments))
      .putExtra("$TERMUX.RUN_COMMAND_WORKDIR", "/data/data/$TERMUX/files/home")
      // In the background: a terminal session would need Termux to be allowed to draw over other
      // apps. Termux's notification lists it, and its Exit stops it.
      .putExtra("$TERMUX.RUN_COMMAND_BACKGROUND", true)

  private fun runInTermux(command: Intent): Boolean = try {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(command) else startService(command)
    true
  } catch (_: RuntimeException) {
    false
  }

  @Deprecated("Deprecated in Java")
  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
    if (requestCode == RUN_COMMAND_REQUEST && granted) startTermux()
    if (requestCode == TERMUX_ADDRESS_REQUEST) tellTermux(JSONObject().put("granted", granted))
  }

  private companion object {
    const val TERMUX = "com.termux"
    const val RUN_COMMAND = "com.termux.permission.RUN_COMMAND"
    const val RUN_COMMAND_REQUEST = 7301
    const val TERMUX_ADDRESS_REQUEST = 7302
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    if (savedInstanceState == null) takeLaunch(intent)

    // Extend the WebView behind the transparent status bar so project header gradients flow
    // seamlessly to the top edge, while injecting the exact top inset into CSS (--android-safe-top).
    // Keep native padding for bottom gesture bar, IME keyboard, and side cutouts.
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val safe = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      )
      val density = resources.displayMetrics.density.coerceAtLeast(1f)
      topInsetDp = safe.top / density
      view.setPadding(safe.left, 0, safe.right, safe.bottom)
      applyTopInset()
      WindowInsetsCompat.CONSUMED
    }
    ViewCompat.requestApplyInsets(content)
  }
}
