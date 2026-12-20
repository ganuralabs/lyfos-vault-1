package expo.modules.lyfoskeystore

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.os.CancellationSignal
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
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
import androidx.fragment.app.FragmentActivity
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.ProviderException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec

// Carries one of our E_* codes out of the BiometricPrompt callback. The message ALWAYS starts with the code,
// because Expo drops the code on the JS side and src/lib/keys/unlockGate.ts classifies by message text.
private class PromptFailure(val code: String, message: String) : Exception(message)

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

  // ---------------------------------------------------------------------------------------------------
  // Locked local items + device key (KEY-DESIGN-v2 sections 1-3, 7).
  // ---------------------------------------------------------------------------------------------------

  // NOT SAFE FOR RELEASE when true: keys get no user authentication and no prompt is shown. Set at build time
  // (see android/build.gradle, LYFOS_TEST_BUILD). Also exported to JS as the constant isTestBuild.
  private val testBuild: Boolean get() = BuildConfig.LYFOS_TEST_BUILD

  private fun itemAlias(name: String) = "lyfos.item.$name"
  private fun itemPrefs() = ctx.getSharedPreferences("lyfos_keystore_items", Context.MODE_PRIVATE)
  private fun itemPrefKey(name: String) = "item.$name"
  private fun hasStrongBox(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
    ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE)

  // Requires the user to authenticate for EVERY use of the key (no time window).
  //  - API 30+: setUserAuthenticationParameters(0, BIOMETRIC_STRONG | DEVICE_CREDENTIAL). Timeout 0 = per use,
  //    and a screen-lock PIN/pattern/password is accepted as well as a strong biometric.
  //  - API 24-29: setUserAuthenticationValidityDurationSeconds(-1) = per use, but biometric ONLY (the old API
  //    cannot express "or device credential", and androidx.biometric rejects BIOMETRIC_STRONG|DEVICE_CREDENTIAL
  //    together with a CryptoObject on API 28-29). Key creation then needs an enrolled biometric.
  // invalidateOnEnrol: key becomes unusable (KeyPermanentlyInvalidatedException) when a biometric is added.
  private fun applyAuth(b: KeyGenParameterSpec.Builder, invalidateOnEnrol: Boolean): KeyGenParameterSpec.Builder {
    if (testBuild) return b // NOT SAFE FOR RELEASE: no auth at all
    b.setUserAuthenticationRequired(true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      b.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
    } else {
      @Suppress("DEPRECATION")
      b.setUserAuthenticationValidityDurationSeconds(-1)
    }
    b.setInvalidatedByBiometricEnrollment(invalidateOnEnrol)
    return b
  }

  private fun genAesKey(alias: String, strongBox: Boolean): SecretKey {
    val b = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setKeySize(256)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
    applyAuth(b, true)
    if (strongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) b.setIsStrongBoxBacked(true)
    val g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    g.init(b.build())
    return g.generateKey()
  }

  // StrongBox when the device has it; StrongBoxUnavailableException (a ProviderException) -> retry in the TEE.
  private fun genAesKeyBestEffort(alias: String): SecretKey {
    if (hasStrongBox()) {
      try { return genAesKey(alias, true) } catch (e: ProviderException) { /* fall through to TEE */ }
    }
    return genAesKey(alias, false)
  }

  private fun gen(alias: String, strongBox: Boolean): java.security.KeyPair {
    val b = KeyGenParameterSpec.Builder(a(alias), KeyProperties.PURPOSE_SIGN)
      .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
      .setDigests(KeyProperties.DIGEST_SHA256)
    // Per-signature user auth. Not invalidated by a new fingerprint: the iOS key has no biometric binding
    // at all, and a dead signing key would block every destructive action until the device is re-registered.
    applyAuth(b, false)
    if (strongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) b.setIsStrongBoxBacked(true)
    val g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
    g.initialize(b.build())
    return g.generateKeyPair()
  }

  // ---- BiometricPrompt ----

  // Error names/codes are from androidx.biometric.BiometricPrompt. The text goes into the message so that
  // unlockGate.classifyUnlockError can tell cancel / lockout / other apart (it matches ERROR_USER_CANCELED,
  // ERROR_NEGATIVE_BUTTON, ERROR_CANCELED, "cancelled", "lockout", "biometric", ...).
  private fun promptFailure(errorCode: Int, text: CharSequence): PromptFailure {
    val name = when (errorCode) {
      BiometricPrompt.ERROR_USER_CANCELED -> "ERROR_USER_CANCELED"
      BiometricPrompt.ERROR_NEGATIVE_BUTTON -> "ERROR_NEGATIVE_BUTTON"
      BiometricPrompt.ERROR_CANCELED -> "ERROR_CANCELED"
      BiometricPrompt.ERROR_LOCKOUT -> "ERROR_LOCKOUT"
      BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "ERROR_LOCKOUT_PERMANENT"
      BiometricPrompt.ERROR_TIMEOUT -> "ERROR_TIMEOUT"
      BiometricPrompt.ERROR_NO_BIOMETRICS -> "ERROR_NO_BIOMETRICS"
      BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL -> "ERROR_NO_DEVICE_CREDENTIAL"
      BiometricPrompt.ERROR_HW_NOT_PRESENT -> "ERROR_HW_NOT_PRESENT"
      BiometricPrompt.ERROR_HW_UNAVAILABLE -> "ERROR_HW_UNAVAILABLE"
      else -> "ERROR_$errorCode"
    }
    val code = when (errorCode) {
      BiometricPrompt.ERROR_USER_CANCELED, BiometricPrompt.ERROR_NEGATIVE_BUTTON, BiometricPrompt.ERROR_CANCELED ->
        "E_BIOMETRIC_CANCELLED"
      BiometricPrompt.ERROR_LOCKOUT, BiometricPrompt.ERROR_LOCKOUT_PERMANENT, BiometricPrompt.ERROR_TIMEOUT ->
        "E_BIOMETRIC_LOCKOUT"
      else -> "E_BIOMETRIC_ERROR"
    }
    return PromptFailure(code, "$code: $name ($errorCode): $text")
  }

  private fun promptInfo(title: String): BiometricPrompt.PromptInfo {
    val b = BiometricPrompt.PromptInfo.Builder().setTitle(title).setConfirmationRequired(false)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      // Device credential allowed => a negative button must NOT be set (the system supplies Cancel/back).
      b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
    } else {
      // Matches the biometric-only per-use key made by applyAuth on API < 30.
      b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
      b.setNegativeButtonText("Cancel")
    }
    return b.build()
  }

  // Maps any failure to a rejected promise whose message classifyUnlockError understands.
  private fun failItem(promise: Promise, e: Throwable) {
    when (e) {
      is PromptFailure -> promise.reject(e.code, e.message ?: e.code, e)
      // Biometrics re-enrolled (or screen lock removed): the key is gone for good -> Recovery Page.
      is KeyPermanentlyInvalidatedException -> promise.reject("E_KEY_INVALIDATED", "E_KEY_INVALIDATED: ${describe(e)}", e)
      else -> promise.reject("E_KEYSTORE", "E_KEYSTORE: ${describe(e)}", e)
    }
  }

  // Runs op(cryptoObject) once the user has authenticated, then resolves the promise with its result
  // (or rejects through failItem). Test builds skip the prompt and run op immediately.
  private fun runAuthed(promise: Promise, crypto: BiometricPrompt.CryptoObject, title: String, op: (BiometricPrompt.CryptoObject) -> Any?) {
    fun settle(co: BiometricPrompt.CryptoObject) {
      try { promise.resolve(op(co)) } catch (e: Throwable) { failItem(promise, e) }
    }
    if (testBuild) { settle(crypto); return } // NOT SAFE FOR RELEASE: no prompt
    val activity = appContext.currentActivity as? FragmentActivity
    if (activity == null) {
      failItem(promise, PromptFailure("E_NO_ACTIVITY", "E_NO_ACTIVITY: no foreground activity to show the unlock prompt"))
      return
    }
    // BiometricPrompt must be created and started on the main thread.
    activity.runOnUiThread {
      try {
        val callback = object : BiometricPrompt.AuthenticationCallback() {
          override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
            val co = result.cryptoObject
            if (co == null) failItem(promise, PromptFailure("E_KEYSTORE", "E_KEYSTORE: prompt returned no crypto object"))
            else settle(co)
          }
          override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
            failItem(promise, promptFailure(errorCode, errString))
          }
          // onAuthenticationFailed (wrong finger) is not terminal: the system prompt stays up and retries,
          // and ends with ERROR_LOCKOUT after too many attempts. Nothing to do here.
        }
        BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback).authenticate(promptInfo(title), crypto)
      } catch (e: Throwable) { failItem(promise, e) }
    }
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

    // NOT SAFE FOR RELEASE when true: see testBuild above. JS reads it as the module constant isTestBuild.
    Constants("isTestBuild" to BuildConfig.LYFOS_TEST_BUILD)

    // iOS-only calls reject on Android (the synced / iCloud Keychain copy has no Android equivalent here).
    AsyncFunction("setSynced") { _: String, _: String -> unsupportedIos() }
    AsyncFunction("getSynced") { _: String -> unsupportedIos() }

    // Locked local item: AES-256-GCM key in AndroidKeyStore (alias lyfos.item.<name>), user auth per use,
    // ciphertext (iv:ct, base64) in app-private SharedPreferences. Same contract as the iOS Keychain item.
    AsyncFunction("setLocalLocked") { name: String, b64: String, promise: Promise ->
      try {
        val plain = Base64.decode(b64, Base64.NO_WRAP)
        val s = ks()
        val alias = itemAlias(name)
        // A fresh key per write (like iOS delete + add). If the prompt is then cancelled the old item is gone.
        if (s.containsAlias(alias)) s.deleteEntry(alias)
        val key = genAesKeyBestEffort(alias)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        runAuthed(promise, BiometricPrompt.CryptoObject(cipher), "Unlock Lyfos") { co ->
          val c = co.cipher ?: throw IllegalStateException("no cipher")
          val ct = c.doFinal(plain)
          val stored = Base64.encodeToString(c.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ct, Base64.NO_WRAP)
          if (!itemPrefs().edit().putString(itemPrefKey(name), stored).commit()) throw IllegalStateException("could not store item")
          null
        }
      } catch (e: Throwable) { failItem(promise, e) }
    }

    AsyncFunction("getLocalLocked") { name: String, promise: Promise ->
      try {
        val stored = itemPrefs().getString(itemPrefKey(name), null)
        val key = ks().getKey(itemAlias(name), null) as? SecretKey
        // No ciphertext, or no key (e.g. app data restored from backup without the Keystore): nothing to unlock.
        if (stored == null || key == null) return@AsyncFunction promise.resolve(null)
        val parts = stored.split(":")
        if (parts.size != 2) throw IllegalStateException("stored item is malformed")
        val iv = Base64.decode(parts[0], Base64.NO_WRAP)
        val ct = Base64.decode(parts[1], Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        // Throws KeyPermanentlyInvalidatedException here if biometrics were re-enrolled.
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        runAuthed(promise, BiometricPrompt.CryptoObject(cipher), "Unlock Lyfos") { co ->
          val c = co.cipher ?: throw IllegalStateException("no cipher")
          Base64.encodeToString(c.doFinal(ct), Base64.NO_WRAP)
        }
      } catch (e: Throwable) { failItem(promise, e) }
    }

    // Removes the local item (ciphertext and key). Missing item is not an error, as on iOS.
    AsyncFunction("deleteItem") { name: String, promise: Promise ->
      try {
        itemPrefs().edit().remove(itemPrefKey(name)).commit()
        val s = ks()
        if (s.containsAlias(itemAlias(name))) s.deleteEntry(itemAlias(name))
        promise.resolve(null)
      } catch (e: Throwable) { failItem(promise, e) }
    }

    AsyncFunction("createDeviceKey") { alias: String ->
      val s = ks()
      if (s.containsAlias(a(alias))) s.deleteEntry(a(alias))
      val hasSb = hasStrongBox()
      var strongRequested = false
      val kp = try {
        if (hasSb) { strongRequested = true; gen(alias, true) } else gen(alias, false)
      } catch (e: ProviderException) { // StrongBoxUnavailableException is a ProviderException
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

    // DER ECDSA(SHA-256), same as iOS .ecdsaSignatureMessageX962SHA256. Shows the prompt per signature (not in test builds).
    AsyncFunction("sign") { alias: String, b64: String, promise: Promise ->
      try {
        val priv = ks().getKey(a(alias), null) as? PrivateKey
          ?: return@AsyncFunction promise.reject("E_KEYSTORE", "E_KEYSTORE: device key not found", null)
        val data = Base64.decode(b64, Base64.NO_WRAP)
        val sig = Signature.getInstance("SHA256withECDSA")
        sig.initSign(priv) // throws KeyPermanentlyInvalidatedException if the key was invalidated
        runAuthed(promise, BiometricPrompt.CryptoObject(sig), "Confirm with Lyfos") { co ->
          val s = co.signature ?: throw IllegalStateException("no signature")
          s.update(data)
          Base64.encodeToString(s.sign(), Base64.NO_WRAP)
        }
      } catch (e: Throwable) { failItem(promise, e) }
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
