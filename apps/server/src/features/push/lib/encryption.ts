const encoder = new TextEncoder();
const curve = { name: "ECDH", namedCurve: "P-256" };
const RECORD_SIZE = 4096;
const HEADER_SIZE = 86;
const AUTH_TAG_SIZE = 16;
const LAST_RECORD = 2;

interface RecipientKey {
  publicKey: Uint8Array<ArrayBuffer>;
  secret: Uint8Array<ArrayBuffer>;
}

interface SenderKey {
  publicKey: Uint8Array<ArrayBuffer>;
  privateKey: CryptoKey;
}

function concatenate(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

async function hkdfInput(material: BufferSource): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", material, "HKDF", false, ["deriveBits"]);
}

function derive(key: CryptoKey, salt: BufferSource, info: BufferSource, bits: number) {
  return crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bits);
}

/** RFC 8291 §3–4: single aes128gcm record, with a fresh P-256 sender key per delivery. */
export async function encryptPushRecord(
  message: Uint8Array,
  recipient: RecipientKey,
  sender: SenderKey,
  salt: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  if (message.length + HEADER_SIZE + 1 + AUTH_TAG_SIZE > RECORD_SIZE)
    throw new RangeError("Web Push message exceeds one record");
  const peer = await crypto.subtle.importKey("raw", recipient.publicKey, curve, false, []);
  // Web Crypto calls this property `public`; the generated Workers type names it `$public`.
  const keyAgreement = { name: "ECDH", public: peer };
  const shared = await crypto.subtle.deriveBits(keyAgreement, sender.privateKey, 256);
  const info = concatenate(
    encoder.encode("WebPush: info\0"),
    recipient.publicKey,
    sender.publicKey,
  );
  const combined = await derive(await hkdfInput(shared), recipient.secret, info, 256);
  const material = await hkdfInput(combined);
  const [rawKey, nonce] = await Promise.all([
    derive(material, salt, encoder.encode("Content-Encoding: aes128gcm\0"), 128),
    derive(material, salt, encoder.encode("Content-Encoding: nonce\0"), 96),
  ]);
  const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const plaintext = concatenate(message, Uint8Array.of(LAST_RECORD));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, plaintext);

  const header = new Uint8Array(HEADER_SIZE);
  header.set(salt);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = sender.publicKey.length;
  header.set(sender.publicKey, 21);
  return concatenate(header, new Uint8Array(ciphertext));
}
