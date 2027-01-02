package ai.l0ng.openidea.mobile

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import java.util.UUID

/**
 * The address of the server on this device, token included, as a short command in Termux prints it
 * (`src/phone/termux.ts`). Termux returns a command's output through a PendingIntent (Termux
 * 0.109 and later). The token is never logged or written to a file here.
 */
object TermuxAddress {
  /** `url` is set only when `status` is "url". */
  data class Answer(val status: String, val url: String? = null)

  private class Pending(val action: String, val answered: (Answer) -> Unit)

  private var pending: Pending? = null

  private const val NO_PACKAGE = 3

  /** Port and token as `openidea-dex` picks them; no token until it has run once. */
  const val SCRIPT =
    "[ -x \"\$PREFIX/bin/openidea-dex\" ] || exit $NO_PACKAGE\n" +
      "token=\$(cat \"\$HOME/.openidea/web-token\" 2>/dev/null)\n" +
      "printf 'http://127.0.0.1:%s/%s' \"\${OPENIDEA_PORT:-8080}\" \"\${token:+?token=\$token}\""

  private val URL = Regex("http://127\\.0\\.0\\.1:\\d{1,5}/(\\?token=[A-Za-z0-9._~-]+)?")

  /**
   * Where Termux sends one command's result. Termux adds the result to the intent, so it has to be
   * mutable; its receiver is explicit, and its action, which the sender can't change, names the
   * request. A newer request replaces an unanswered one.
   */
  @Synchronized
  fun expect(context: Context, answered: (Answer) -> Unit): PendingIntent {
    val action = "${context.packageName}.TERMUX_ADDRESS.${UUID.randomUUID()}"
    pending = Pending(action, answered)
    val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
    return PendingIntent.getBroadcast(
      context,
      0,
      Intent(context, TermuxAddressReceiver::class.java).setAction(action),
      PendingIntent.FLAG_ONE_SHOT or mutable,
    )
  }

  /** The callback waiting for `action`, once. */
  @Synchronized
  fun take(action: String?): ((Answer) -> Unit)? {
    val waiting = pending?.takeIf { it.action == action } ?: return null
    pending = null
    return waiting.answered
  }

  /**
   * Termux sends every result with RESULT_OK, failures too: `err` is -1 when it ran the command
   * (otherwise it refused, for example without `allow-external-apps`), and `exitCode` is the command's.
   */
  fun parse(err: Int?, exitCode: Int?, stdout: String?): Answer {
    if (err != -1) return Answer("refused")
    if (exitCode == NO_PACKAGE) return Answer("no-package")
    val url = stdout?.trim()
    return if (exitCode == 0 && url != null && URL.matches(url)) Answer("url", url) else Answer("invalid")
  }
}

/** Not exported: only the PendingIntent above reaches it. */
class TermuxAddressReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val answered = TermuxAddress.take(intent.action) ?: return
    val result = intent.getBundleExtra("result")
    fun int(key: String) = if (result?.containsKey(key) == true) result.getInt(key) else null
    answered(TermuxAddress.parse(int("err"), int("exitCode"), result?.getString("stdout")))
  }
}
