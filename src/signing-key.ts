/**
 * Receipt signing key.
 *
 * Set VERITAS_SIGNING_KEY_PATH to a PEM private key file (P-256, PKCS#8) so the
 * key, and so /info's public_key, survives restarts. Without it a fresh key is
 * generated per process and receipts signed before a restart cannot be checked
 * against the key served afterwards.
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync, KeyObject } from "crypto";
import { readFileSync } from "fs";

export function loadSigningKey(): { privateKey: KeyObject; publicKey: KeyObject } {
  const path = process.env.VERITAS_SIGNING_KEY_PATH;
  if (path) {
    const privateKey = createPrivateKey(readFileSync(path, "utf-8"));
    console.error(`[Veritas] Signing key loaded from ${path}`);
    return { privateKey, publicKey: createPublicKey(privateKey) };
  }
  console.error("[Veritas] WARNING: VERITAS_SIGNING_KEY_PATH not set; using an ephemeral signing key (changes on restart)");
  return generateKeyPairSync("ec", { namedCurve: "prime256v1" });
}
