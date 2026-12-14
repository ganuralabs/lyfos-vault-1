import ExpoModulesCore
import CommonCrypto
import Foundation

private let kdfQueue = DispatchQueue(label: "in.lyfos.kdf", qos: .userInitiated)

struct KdfError: Error, CustomStringConvertible { let description: String }

public class LyfosKdfModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LyfosKdf")

    // Argon2id, byte-identical to @noble/hashes and the web's hash-wasm.
    AsyncFunction("argon2id") { (password: String, saltB64: String, t: Int, mKiB: Int, p: Int, dkLen: Int) throws -> String in
      guard let salt = Data(base64Encoded: saltB64) else { throw KdfError(description: "bad salt") }
      // Upper bounds stop a tampered envelope from requesting gigabytes and crashing the app.
      guard t >= 1, t <= 16, p >= 1, p <= 4, mKiB >= 8 * p, mKiB <= 262_144, dkLen >= 4, dkLen <= 1024 else { throw KdfError(description: "bad params") }
      var pwd = Array(password.utf8)
      defer { for i in pwd.indices { pwd[i] = 0 } }
      var out = [UInt8](repeating: 0, count: dkLen)
      let rc = salt.withUnsafeBytes { s in
        lyfos_argon2id(UInt32(t), UInt32(mKiB), UInt32(p), pwd, pwd.count, s.baseAddress, salt.count, &out, dkLen)
      }
      guard rc == 0 else { throw KdfError(description: String(cString: lyfos_argon2_error(rc))) }
      defer { for i in out.indices { out[i] = 0 } }
      return Data(out).base64EncodedString()
    }.runOnQueue(kdfQueue)

    // PBKDF2-HMAC-SHA256 for legacy envelopes.
    AsyncFunction("pbkdf2Sha256") { (password: String, saltB64: String, iterations: Int, dkLen: Int) throws -> String in
      guard let salt = Data(base64Encoded: saltB64), iterations > 0, dkLen > 0 else { throw KdfError(description: "bad params") }
      let pwd = Array(password.utf8)
      var out = [UInt8](repeating: 0, count: dkLen)
      let rc = salt.withUnsafeBytes { s in
        CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), password, pwd.count,
                             s.bindMemory(to: UInt8.self).baseAddress, salt.count,
                             CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(iterations), &out, dkLen)
      }
      guard rc == kCCSuccess else { throw KdfError(description: "pbkdf2 failed (\(rc))") }
      return Data(out).base64EncodedString()
    }.runOnQueue(kdfQueue)
  }
}
