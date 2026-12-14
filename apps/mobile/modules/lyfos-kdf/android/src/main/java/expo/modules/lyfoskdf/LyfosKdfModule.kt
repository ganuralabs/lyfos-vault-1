package expo.modules.lyfoskdf

import android.util.Base64
import com.lambdapioneer.argon2kt.Argon2Kt
import com.lambdapioneer.argon2kt.Argon2Mode
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LyfosKdfModule : Module() {
  private val argon2 by lazy { Argon2Kt() }

  override fun definition() = ModuleDefinition {
    Name("LyfosKdf")

    // Coroutine-backed AsyncFunction: runs off the JS and UI threads.
    AsyncFunction("argon2id") { password: String, saltB64: String, t: Int, mKiB: Int, p: Int, dkLen: Int ->
      require(t in 1..16 && p in 1..4 && mKiB in (8 * p)..262_144 && dkLen in 4..1024) { "bad params" }
      val salt = Base64.decode(saltB64, Base64.NO_WRAP)
      val pwd = password.toByteArray(Charsets.UTF_8)
      try {
        val res = argon2.hash(
          mode = Argon2Mode.ARGON2_ID,
          password = pwd,
          salt = salt,
          tCostInIterations = t,
          mCostInKibibyte = mKiB,
          parallelism = p,
          hashLengthInBytes = dkLen
        )
        Base64.encodeToString(res.rawHashAsByteArray(), Base64.NO_WRAP)
      } finally {
        pwd.fill(0)
      }
    }
  }
}
