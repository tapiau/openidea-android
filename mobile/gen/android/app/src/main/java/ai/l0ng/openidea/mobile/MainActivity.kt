package ai.l0ng.openidea.mobile

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  private var webViewRef: WebView? = null
  private var topInsetDp: Float = 0f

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

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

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
