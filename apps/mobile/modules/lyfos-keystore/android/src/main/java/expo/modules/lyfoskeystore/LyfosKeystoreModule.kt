package expo.modules.lyfoskeystore

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.util.Base64
import com.google.android.gms.auth.blockstore.Blockstore
import com.google.android.gms.auth.blockstore.RetrieveBytesRequest
import com.google.android.gms.auth.blockstore.StoreBytesData
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec

// SPIKE (KEY-DESIGN-v2 section 10). Throwaway probes, not production crypto.
class LyfosKeystoreModule : Module() {
  private val ctx: Context get() = appContext.reactContext ?: throw CodedException("no react context")

  private fun ks(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
  private fun unsupportedIos() { throw CodedException("unsupported: iOS Keychain is iOS-only") }
  private fun notImplemented(): String {
    throw CodedException("TODO: Restore Credentials not implemented (dependency androidx.credentials resolves; API unused)")
  }
  private fun a(alias: String) = "in.lyfos.spike.$alias"

  private fun gen(alias: String, strongBox: Boolean): java.security.KeyPair {
    val b = KeyGenParameterSpec.Builder(a(alias), KeyProperties.PURPOSE_SIGN)
      .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
      .setDigests(KeyProperties.DIGEST_SHA256)
    if (strongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) b.setIsStrongBoxBacked(true)
    val g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
    g.initialize(b.build())
    return g.generateKeyPair()
  }

  private fun info(alias: String): Map<String, Any> {
    val priv = ks().getKey(a(alias), null) as PrivateKey
    val fi = KeyFactory.getInstance(priv.algorithm, "AndroidKeyStore").getKeySpec(priv, KeyInfo::class.java)
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val lvl = fi.securityLevel
      val name = when (lvl) {
        KeyProperties.SECURITY_LEVEL_STRONGBOX -> "StrongBox"
        KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "TEE"
        KeyProperties.SECURITY_LEVEL_SOFTWARE -> "software"
        else -> "unknown($lvl)"
      }
      mapOf("hardwareBacked" to (lvl != KeyProperties.SECURITY_LEVEL_SOFTWARE),
        "strongBox" to (lvl == KeyProperties.SECURITY_LEVEL_STRONGBOX), "level" to name)
    } else {
      @Suppress("DEPRECATION")
      val hw = fi.isInsideSecureHardware
      mapOf("hardwareBacked" to hw, "strongBox" to false, "level" to if (hw) "TEE" else "software")
    }
  }

  override fun definition() = ModuleDefinition {
    Name("LyfosKeystore")

    // iOS-only calls reject on Android.
    for (n in listOf("setLocalLocked", "setSynced")) {
      AsyncFunction(n) { _: String, _: String -> unsupportedIos() }
    }
    for (n in listOf("getLocalLocked", "getSynced")) {
      AsyncFunction(n) { _: String -> unsupportedIos() }
    }
    AsyncFunction("deleteItem") { _: String -> unsupportedIos() }

    AsyncFunction("createDeviceKey") { alias: String ->
      val s = ks()
      if (s.containsAlias(a(alias))) s.deleteEntry(a(alias))
      val hasSb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
        ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE)
      var strongRequested = false
      val kp = try {
        if (hasSb) { strongRequested = true; gen(alias, true) } else gen(alias, false)
      } catch (e: StrongBoxUnavailableException) {
        strongRequested = false
        gen(alias, false)
      }
      val i = info(alias)
      mapOf(
        "publicKey" to Base64.encodeToString(kp.public.encoded, Base64.NO_WRAP), // X.509 SPKI DER
        "hardwareBacked" to i["hardwareBacked"],
        "strongBox" to i["strongBox"],
        "level" to i["level"],
        "strongBoxFeature" to hasSb,
        "strongBoxRequested" to strongRequested
      )
    }

    AsyncFunction("sign") { alias: String, b64: String ->
      val priv = ks().getKey(a(alias), null) as? PrivateKey ?: throw CodedException("device key not found")
      val sig = Signature.getInstance("SHA256withECDSA")
      sig.initSign(priv)
      sig.update(Base64.decode(b64, Base64.NO_WRAP))
      Base64.encodeToString(sig.sign(), Base64.NO_WRAP) // DER
    }

    AsyncFunction("deviceKeyInfo") { alias: String ->
      if (!ks().containsAlias(a(alias))) throw CodedException("device key not found")
      info(alias)
    }

    // Block Store
    AsyncFunction("isE2eeBackupAvailable") { promise: Promise ->
      Blockstore.getClient(ctx).isEndToEndEncryptionAvailable()
        .addOnSuccessListener { promise.resolve(it) }
        .addOnFailureListener { promise.reject("E_BLOCKSTORE", it.message ?: "isEndToEndEncryptionAvailable failed", it) }
    }

    AsyncFunction("setBlockStore") { key: String, b64: String, promise: Promise ->
      val data = StoreBytesData.Builder()
        .setBytes(Base64.decode(b64, Base64.NO_WRAP))
        .setKey(key)
        .setShouldBackupToCloud(true)
        .build()
      Blockstore.getClient(ctx).storeBytes(data)
        .addOnSuccessListener { promise.resolve(null) }
        .addOnFailureListener { promise.reject("E_BLOCKSTORE", it.message ?: "storeBytes failed", it) }
    }

    AsyncFunction("getBlockStore") { key: String, promise: Promise ->
      val req = RetrieveBytesRequest.Builder().setKeys(listOf(key)).build()
      Blockstore.getClient(ctx).retrieveBytes(req)
        .addOnSuccessListener { r ->
          val bytes = r.blockstoreDataMap[key]?.bytes
          promise.resolve(bytes?.let { Base64.encodeToString(it, Base64.NO_WRAP) })
        }
        .addOnFailureListener { promise.reject("E_BLOCKSTORE", it.message ?: "retrieveBytes failed", it) }
    }

    // TODO: Credential Manager Restore Credentials (androidx.credentials CreateRestoreCredentialRequest /
    // GetRestoreCredentialRequest). Needs an Activity context and a real new-phone restore to prove; not implemented.
    AsyncFunction("restoreCredentialsStub") { ->
      notImplemented()
    }
  }
}
