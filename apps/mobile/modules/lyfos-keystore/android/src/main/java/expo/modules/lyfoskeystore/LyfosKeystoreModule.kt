package expo.modules.lyfoskeystore

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.os.CancellationSignal
import android.util.Base64
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CreateCredentialResponse
import androidx.credentials.CreateRestoreCredentialRequest
import androidx.credentials.CreateRestoreCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.GetRestoreCredentialOption
import androidx.credentials.RestoreCredential
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.ClearCredentialProviderConfigurationException
import androidx.credentials.exceptions.ClearCredentialUnsupportedException
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialException
import androidx.credentials.exceptions.CreateCredentialProviderConfigurationException
import androidx.credentials.exceptions.CreateCredentialUnsupportedException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.GetCredentialUnsupportedException
import androidx.credentials.exceptions.NoCredentialException
import androidx.credentials.exceptions.restorecredential.E2eeUnavailableException
import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom
import java.util.concurrent.Executors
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
  private val executor by lazy { Executors.newSingleThreadExecutor() }
  private val b64url = Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING

  // Restore Credentials need Android 9 (API 28) and Google Play services.
  private fun restoreUnsupportedReason(): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return "Android ${Build.VERSION.SDK_INT} < 9 (API 28)"
    return try {
      ctx.packageManager.getPackageInfo("com.google.android.gms", 0); null
    } catch (e: PackageManager.NameNotFoundException) { "Google Play services not installed" }
  }
  private fun unsupported(promise: Promise, reason: String) =
    promise.resolve(mapOf("status" to "unsupported", "reason" to reason))

  // Expo drops exception causes, so put type + cause chain into the message and a code in the code.
  private fun describe(e: Throwable): String {
    val parts = mutableListOf<String>()
    var t: Throwable? = e
    var n = 0
    while (t != null && n < 4) { parts.add("${t.javaClass.simpleName}: ${t.message}"); t = t.cause; n++ }
    val type = (e as? CreateCredentialException)?.type ?: (e as? GetCredentialException)?.type ?: ""
    return parts.joinToString(" <- ") + if (type.isNotEmpty()) " [type=$type]" else ""
  }
  private fun codeFor(e: Throwable): String = when (e) {
    is CreateCredentialCancellationException -> "E_RESTORE_CANCELLED"
    is E2eeUnavailableException -> "E_RESTORE_E2EE_UNAVAILABLE"
    is NoCredentialException -> "E_RESTORE_NOT_FOUND"
    is CreateCredentialUnsupportedException, is GetCredentialUnsupportedException,
    is CreateCredentialProviderConfigurationException, is GetCredentialProviderConfigurationException,
    is ClearCredentialProviderConfigurationException, is ClearCredentialUnsupportedException -> "E_RESTORE_UNSUPPORTED"
    is CreateCredentialException -> "E_RESTORE_CREATE"
    is GetCredentialException -> "E_RESTORE_GET"
    is ClearCredentialException -> "E_RESTORE_CLEAR"
    else -> "E_RESTORE"
  }
  private fun fail(promise: Promise, e: Throwable) = promise.reject(codeFor(e), describe(e), e)

  // WebAuthn-style registration options built locally (no server). The payload rides in user.id
  // (WebAuthn allows <= 64 bytes) and comes back as response.userHandle on restore.
  private fun regJson(payload: ByteArray, rpId: String): String {
    val ch = ByteArray(32).also { SecureRandom().nextBytes(it) }
    return JSONObject()
      .put("challenge", Base64.encodeToString(ch, b64url))
      .put("rp", JSONObject().put("name", "Lyfos").put("id", rpId))
      .put("user", JSONObject().put("id", Base64.encodeToString(payload, b64url))
        .put("name", "lyfos-vault").put("displayName", "Lyfos Vault"))
      .put("pubKeyCredParams", JSONArray().put(JSONObject().put("type", "public-key").put("alg", -7)))
      .put("timeout", 1800000)
      .put("attestation", "none")
      .put("excludeCredentials", JSONArray())
      .put("authenticatorSelection", JSONObject().put("residentKey", "required")
        .put("requireResidentKey", true).put("userVerification", "discouraged"))
      .toString()
  }
  private fun authJson(rpId: String): String {
    val ch = ByteArray(32).also { SecureRandom().nextBytes(it) }
    return JSONObject().put("challenge", Base64.encodeToString(ch, b64url))
      .put("rpId", rpId).put("allowCredentials", JSONArray()).put("userVerification", "discouraged").toString()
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

    // Credential Manager Restore Credentials. Results are typed: {status: "ok"|"unsupported"|"not_found", ...}.
    AsyncFunction("restoreCredentialsSupport") { ->
      restoreUnsupportedReason()?.let { mapOf("status" to "unsupported", "reason" to it) }
        ?: mapOf("status" to "ok", "sdk" to Build.VERSION.SDK_INT)
    }

    AsyncFunction("createRestoreCredential") { payloadB64: String, rpId: String, promise: Promise ->
      restoreUnsupportedReason()?.let { return@AsyncFunction unsupported(promise, it) }
      val bytes = try { Base64.decode(payloadB64, Base64.NO_WRAP) } catch (e: Exception) {
        return@AsyncFunction promise.reject("E_RESTORE_BAD_INPUT", "payload is not base64: ${e.message}", e)
      }
      if (bytes.isEmpty() || bytes.size > 64) {
        return@AsyncFunction promise.reject("E_RESTORE_BAD_INPUT", "payload must be 1..64 bytes (WebAuthn user.id), got ${bytes.size}", null)
      }
      val req = CreateRestoreCredentialRequest(regJson(bytes, rpId), true)
      try {
        CredentialManager.create(ctx).createCredentialAsync(ctx, req, CancellationSignal(), executor,
          object : CredentialManagerCallback<CreateCredentialResponse, CreateCredentialException> {
            override fun onResult(result: CreateCredentialResponse) {
              promise.resolve(mapOf("status" to "ok", "responseJson" to ((result as? CreateRestoreCredentialResponse)?.responseJson ?: "")))
            }
            override fun onError(e: CreateCredentialException) {
              if (codeFor(e) == "E_RESTORE_UNSUPPORTED") unsupported(promise, describe(e)) else fail(promise, e)
            }
          })
      } catch (e: Throwable) { fail(promise, e) }
    }

    AsyncFunction("getRestoreCredential") { rpId: String, promise: Promise ->
      restoreUnsupportedReason()?.let { return@AsyncFunction unsupported(promise, it) }
      val req = GetCredentialRequest(listOf(GetRestoreCredentialOption(authJson(rpId))))
      try {
        CredentialManager.create(ctx).getCredentialAsync(ctx, req, CancellationSignal(), executor,
          object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
            override fun onResult(result: GetCredentialResponse) {
              val c = result.credential
              if (c !is RestoreCredential) {
                return promise.reject("E_RESTORE_GET", "unexpected credential type ${c.type}", null)
              }
              val json = c.authenticationResponseJson
              // userHandle is the user.id we registered, i.e. our payload (base64url).
              val handle = try { JSONObject(json).getJSONObject("response").optString("userHandle", "") } catch (e: Exception) { "" }
              val payload = if (handle.isEmpty()) null
                else Base64.encodeToString(Base64.decode(handle, b64url), Base64.NO_WRAP)
              promise.resolve(mapOf("status" to "ok", "payload" to payload, "authenticationResponseJson" to json))
            }
            override fun onError(e: GetCredentialException) {
              when (codeFor(e)) {
                "E_RESTORE_NOT_FOUND" -> promise.resolve(mapOf("status" to "not_found", "reason" to describe(e)))
                "E_RESTORE_UNSUPPORTED" -> unsupported(promise, describe(e))
                else -> fail(promise, e)
              }
            }
          })
      } catch (e: Throwable) { fail(promise, e) }
    }

    AsyncFunction("clearRestoreCredential") { promise: Promise ->
      restoreUnsupportedReason()?.let { return@AsyncFunction unsupported(promise, it) }
      try {
        CredentialManager.create(ctx).clearCredentialStateAsync(
          ClearCredentialStateRequest(ClearCredentialStateRequest.TYPE_CLEAR_RESTORE_CREDENTIAL),
          CancellationSignal(), executor,
          object : CredentialManagerCallback<Void?, ClearCredentialException> {
            override fun onResult(result: Void?) { promise.resolve(mapOf("status" to "ok")) }
            override fun onError(e: ClearCredentialException) {
              if (codeFor(e) == "E_RESTORE_UNSUPPORTED") unsupported(promise, describe(e)) else fail(promise, e)
            }
          })
      } catch (e: Throwable) { fail(promise, e) }
    }
  }
}
