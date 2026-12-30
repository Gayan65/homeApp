import { gcm } from '@noble/ciphers/aes.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';

import { decodeBase64Ascii, utf8Bytes } from './codec';

/**
 * Encryption of the setup messages. Must match
 * firmware/esp32_climate_monitor/pairing_crypto.h, which describes the format.
 *
 * The app sends the Wi-Fi details encrypted for the board's one-time key, and
 * the board answers with its secret ID, encrypted for the same exchange. No
 * React Native imports, so it can be run with Node.
 */

const KEY_BYTES = 32;
const ID_BYTES = 16;
const TAG_BYTES = 16;
/** Every key encrypts one message only, so the nonce does not have to change. */
const NONCE = new Uint8Array(12);

const WIFI_LABEL = 'climate-wifi-v1';
const ID_LABEL = 'climate-id-v1';

export type PairingInfo =
  /** The button on the board has to be pressed first. */
  | { open: false }
  /** `sealedId` is there once the board has accepted the Wi-Fi details. */
  | { open: true; boardKey: Uint8Array; sealedId: Uint8Array | null };

function fromHex(text: unknown, length: number): Uint8Array | null {
  if (typeof text !== 'string' || text.length !== length * 2 || !/^[0-9a-f]+$/.test(text)) {
    return null;
  }
  return Uint8Array.from({ length }, (_, i) => parseInt(text.slice(i * 2, i * 2 + 2), 16));
}

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** Parses the pairing characteristic. Returns null for anything unexpected. */
export function parsePairingInfo(base64Value: string | null): PairingInfo | null {
  const text = base64Value ? decodeBase64Ascii(base64Value) : null;
  if (!text) return null;
  try {
    const json = JSON.parse(text) as { open?: unknown; key?: unknown; id?: unknown };
    if (json.open === false) return { open: false };
    const boardKey = fromHex(json.key, KEY_BYTES);
    if (json.open !== true || !boardKey) return null;
    return { open: true, boardKey, sealedId: fromHex(json.id, ID_BYTES + TAG_BYTES) };
  } catch {
    return null;
  }
}

function deriveKey(
  label: string,
  shared: Uint8Array,
  boardKey: Uint8Array,
  appKey: Uint8Array,
): Uint8Array {
  return sha256(Uint8Array.from([...utf8Bytes(label), ...shared, ...boardKey, ...appKey]));
}

export type SealedMessage = {
  /** What is written to the board. */
  bytes: number[];
  /** Decrypts the board's answer. Null when it was not made for this message. */
  openId: (sealedId: Uint8Array) => string | null;
};

/**
 * Encrypts `text` for the board. `secret` is 32 new random bytes for every
 * message, never used twice.
 */
export function sealMessage(boardKey: Uint8Array, text: string, secret: Uint8Array): SealedMessage {
  const appKey = x25519.getPublicKey(secret);
  const shared = x25519.getSharedSecret(secret, boardKey);
  const wifiKey = deriveKey(WIFI_LABEL, shared, boardKey, appKey);
  const idKey = deriveKey(ID_LABEL, shared, boardKey, appKey);
  const encrypted = gcm(wifiKey, NONCE).encrypt(Uint8Array.from(utf8Bytes(text)));

  return {
    bytes: [...appKey, ...encrypted],
    openId: (sealedId) => {
      try {
        return toHex(gcm(idKey, NONCE).decrypt(sealedId));
      } catch {
        return null;
      }
    },
  };
}
