// Ed25519 verification for the vault IDENTITY key, using WebCrypto only (no dependencies).
// Key: 32-byte raw public key, base64 with padding = 44 characters. Signature: 64 bytes, base64 = 88 characters.
// Lengths are checked strictly, so a P-256 key or a DER signature can never be fed to this verifier.
import { b64decode } from "./p256.ts";

/** True only for a valid Ed25519 signature by that key over `data`. Never throws. */
export async function verifyEd25519(pubB64: string, data: Uint8Array, sigB64: string): Promise<boolean> {
  try {
    if (typeof pubB64 !== "string" || pubB64.length !== 44 || typeof sigB64 !== "string" || sigB64.length !== 88) return false;
    const pub = b64decode(pubB64);
    const sig = b64decode(sigB64);
    if (!pub || pub.length !== 32 || !sig || sig.length !== 64) return false;
    const key = await crypto.subtle.importKey("raw", pub, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, sig, data);
  } catch { return false; }
}
