package ai.l0ng.openidea.mobile

import ai.l0ng.openidea.mobile.TermuxAddress.Answer
import org.junit.Assert.assertEquals
import org.junit.Test

class TermuxAddressTest {
  private val url = "http://127.0.0.1:8080/?token=0a1b"

  @Test
  fun takesTheAddressOfACommandThatSucceeded() {
    assertEquals(Answer("url", url), TermuxAddress.parse(-1, 0, "$url\n"))
    assertEquals(Answer("url", "http://127.0.0.1:9000/"), TermuxAddress.parse(-1, 0, "http://127.0.0.1:9000/"))
  }

  @Test
  fun tellsARefusalFromAMissingPackage() {
    assertEquals(Answer("refused"), TermuxAddress.parse(2, null, null))
    assertEquals(Answer("refused"), TermuxAddress.parse(null, 0, url))
    assertEquals(Answer("no-package"), TermuxAddress.parse(-1, 3, ""))
  }

  @Test
  fun refusesFailedCommandsAndOtherAddresses() {
    assertEquals(Answer("invalid"), TermuxAddress.parse(-1, 1, url))
    assertEquals(Answer("invalid"), TermuxAddress.parse(-1, null, url))
    for (other in listOf(null, "", "http://box.lan:8080/?token=a", "http://127.0.0.1.evil.com:80/", "$url\nmore", "$url&x=1"))
      assertEquals(Answer("invalid"), TermuxAddress.parse(-1, 0, other))
  }
}
