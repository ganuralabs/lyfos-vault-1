import ExpoModulesCore
import Foundation
import Security

// SPIKE (KEY-DESIGN-v2 section 10). Throwaway probes, not production crypto.

private let ksQueue = DispatchQueue(label: "in.lyfos.keystore", qos: .userInitiated)
private let localService = "in.lyfos.spike.local"
private let syncedService = "in.lyfos.spike.synced"
private let deviceKeyTagPrefix = "in.lyfos.spike.devicekey."

struct KeystoreError: Error, LocalizedError, CustomStringConvertible {
  let description: String
  var errorDescription: String? { description }
}

private func osMessage(_ st: OSStatus) -> String {
  let m = SecCopyErrorMessageString(st, nil) as String? ?? "unknown"
  return "OSStatus \(st): \(m)"
}

private func cfErr(_ e: Unmanaged<CFError>?) -> String {
  guard let e = e?.takeRetainedValue() else { return "unknown CFError" }
  return "\(CFErrorCopyDescription(e) as String? ?? "CFError")"
}

// SubjectPublicKeyInfo header for an uncompressed P-256 point (65 bytes follow).
private let p256SpkiHeader: [UInt8] = [
  0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
  0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
]

public class LyfosKeystoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LyfosKeystore")

    // MARK: local, access-controlled item (biometry-current-set OR passcode), this device only.
    AsyncFunction("setLocalLocked") { (key: String, b64: String) throws in
      guard let data = Data(base64Encoded: b64) else { throw KeystoreError(description: "bad base64") }
      var acErr: Unmanaged<CFError>?
      guard let ac = SecAccessControlCreateWithFlags(
        nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly,
        [.biometryCurrentSet, .or, .devicePasscode], &acErr) else {
        throw KeystoreError(description: "SecAccessControl: \(cfErr(acErr))")
      }
      let base: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: localService,
        kSecAttrAccount as String: key,
      ]
      SecItemDelete(base as CFDictionary)
      var add = base
      add[kSecValueData as String] = data
      add[kSecAttrAccessControl as String] = ac
      add[kSecAttrSynchronizable as String] = false
      let st = SecItemAdd(add as CFDictionary, nil)
      guard st == errSecSuccess else { throw KeystoreError(description: "SecItemAdd local: \(osMessage(st))") }
    }.runOnQueue(ksQueue)

    AsyncFunction("getLocalLocked") { (key: String) throws -> String? in
      let q: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: localService,
        kSecAttrAccount as String: key,
        kSecReturnData as String: true,
        kSecMatchLimit as String: kSecMatchLimitOne,
        kSecUseOperationPrompt as String: "Unlock your Lyfos key",
      ]
      var out: CFTypeRef?
      let st = SecItemCopyMatching(q as CFDictionary, &out)
      if st == errSecItemNotFound { return nil }
      guard st == errSecSuccess, let d = out as? Data else { throw KeystoreError(description: "SecItemCopyMatching local: \(osMessage(st))") }
      return d.base64EncodedString()
    }.runOnQueue(ksQueue)

    // MARK: synced item (iCloud Keychain), no Face ID lock possible.
    AsyncFunction("setSynced") { (key: String, b64: String) throws in
      guard let data = Data(base64Encoded: b64) else { throw KeystoreError(description: "bad base64") }
      let base: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: syncedService,
        kSecAttrAccount as String: key,
        kSecAttrSynchronizable as String: true,
      ]
      SecItemDelete(base as CFDictionary)
      var add = base
      add[kSecValueData as String] = data
      add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
      let st = SecItemAdd(add as CFDictionary, nil)
      guard st == errSecSuccess else { throw KeystoreError(description: "SecItemAdd synced: \(osMessage(st))") }
    }.runOnQueue(ksQueue)

    AsyncFunction("getSynced") { (key: String) throws -> String? in
      let q: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: syncedService,
        kSecAttrAccount as String: key,
        kSecAttrSynchronizable as String: true,
        kSecReturnData as String: true,
        kSecMatchLimit as String: kSecMatchLimitOne,
      ]
      var out: CFTypeRef?
      let st = SecItemCopyMatching(q as CFDictionary, &out)
      if st == errSecItemNotFound { return nil }
      guard st == errSecSuccess, let d = out as? Data else { throw KeystoreError(description: "SecItemCopyMatching synced: \(osMessage(st))") }
      return d.base64EncodedString()
    }.runOnQueue(ksQueue)

    // Deletes both the local and the synced item for this key name.
    AsyncFunction("deleteItem") { (key: String) throws in
      for (svc, sync) in [(localService, false), (syncedService, true)] {
        let q: [String: Any] = [
          kSecClass as String: kSecClassGenericPassword,
          kSecAttrService as String: svc,
          kSecAttrAccount as String: key,
          kSecAttrSynchronizable as String: sync,
        ]
        let st = SecItemDelete(q as CFDictionary)
        guard st == errSecSuccess || st == errSecItemNotFound else { throw KeystoreError(description: "SecItemDelete \(svc): \(osMessage(st))") }
      }
    }.runOnQueue(ksQueue)

    // MARK: device signing key (Secure Enclave, software fallback)
    AsyncFunction("createDeviceKey") { (alias: String) throws -> [String: Any] in
      let tag = (deviceKeyTagPrefix + alias).data(using: .utf8)!
      // Replace any existing key with this alias.
      SecItemDelete([kSecClass as String: kSecClassKey, kSecAttrApplicationTag as String: tag] as CFDictionary)

      func make(secureEnclave: Bool) throws -> SecKey {
        var priv: [String: Any] = [
          kSecAttrIsPermanent as String: true,
          kSecAttrApplicationTag as String: tag,
        ]
        var attrs: [String: Any] = [
          kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
          kSecAttrKeySizeInBits as String: 256,
        ]
        if secureEnclave {
          var acErr: Unmanaged<CFError>?
          guard let ac = SecAccessControlCreateWithFlags(
            nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .privateKeyUsage, &acErr) else {
            throw KeystoreError(description: "SE access control: \(cfErr(acErr))")
          }
          priv[kSecAttrAccessControl as String] = ac
          attrs[kSecAttrTokenID as String] = kSecAttrTokenIDSecureEnclave
        }
        attrs[kSecPrivateKeyAttrs as String] = priv
        var err: Unmanaged<CFError>?
        guard let k = SecKeyCreateRandomKey(attrs as CFDictionary, &err) else {
          throw KeystoreError(description: cfErr(err))
        }
        return k
      }

      var hardware = true
      var seError: String? = nil
      var key: SecKey
      do { key = try make(secureEnclave: true) }
      catch {
        hardware = false
        seError = "\(error)"
        key = try make(secureEnclave: false)
      }
      guard let pub = SecKeyCopyPublicKey(key) else { throw KeystoreError(description: "no public key") }
      var err: Unmanaged<CFError>?
      guard let raw = SecKeyCopyExternalRepresentation(pub, &err) as Data? else { throw KeystoreError(description: cfErr(err)) }
      let spki = Data(p256SpkiHeader) + raw
      var res: [String: Any] = ["publicKey": spki.base64EncodedString(), "hardwareBacked": hardware]
      if let e = seError { res["fallbackReason"] = e }
      return res
    }.runOnQueue(ksQueue)

    AsyncFunction("sign") { (alias: String, b64: String) throws -> String in
      guard let data = Data(base64Encoded: b64) else { throw KeystoreError(description: "bad base64") }
      let key = try loadKey(alias)
      var err: Unmanaged<CFError>?
      guard let sig = SecKeyCreateSignature(key, .ecdsaSignatureMessageX962SHA256, data as CFData, &err) as Data? else {
        throw KeystoreError(description: "sign: \(cfErr(err))")
      }
      return sig.base64EncodedString()
    }.runOnQueue(ksQueue)

    AsyncFunction("deviceKeyInfo") { (alias: String) throws -> [String: Any] in
      let key = try loadKey(alias)
      let attrs = SecKeyCopyAttributes(key) as? [String: Any] ?? [:]
      let tok = attrs[kSecAttrTokenID as String] as? String
      let hw = (tok == (kSecAttrTokenIDSecureEnclave as String))
      return ["hardwareBacked": hw, "level": hw ? "SecureEnclave" : "software"]
    }.runOnQueue(ksQueue)

    // MARK: Android-only calls reject on iOS
    AsyncFunction("isE2eeBackupAvailable") { () throws -> Bool in
      throw KeystoreError(description: "unsupported: Block Store is Android-only")
    }
    AsyncFunction("setBlockStore") { (key: String, b64: String) throws in
      throw KeystoreError(description: "unsupported: Block Store is Android-only")
    }
    AsyncFunction("getBlockStore") { (key: String) throws -> String? in
      throw KeystoreError(description: "unsupported: Block Store is Android-only")
    }
    AsyncFunction("restoreCredentialsStub") { () throws -> String in
      throw KeystoreError(description: "unsupported: Credential Manager is Android-only")
    }
  }
}

private func loadKey(_ alias: String) throws -> SecKey {
  let tag = (deviceKeyTagPrefix + alias).data(using: .utf8)!
  let q: [String: Any] = [
    kSecClass as String: kSecClassKey,
    kSecAttrApplicationTag as String: tag,
    kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
    kSecReturnRef as String: true,
  ]
  var out: CFTypeRef?
  let st = SecItemCopyMatching(q as CFDictionary, &out)
  guard st == errSecSuccess, let k = out else { throw KeystoreError(description: "device key not found: \(osMessage(st))") }
  return k as! SecKey
}
