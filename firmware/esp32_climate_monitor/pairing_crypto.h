/*
 * Encryption of the setup messages between the app and the board.
 * Must match src/bluetooth/pairing.ts in the app.
 *
 * The Wi-Fi password and the board's secret ID go over Bluetooth, where anyone
 * nearby can listen. So the two sides agree on one-time keys first (X25519) and
 * encrypt with AES-256-GCM. The phone's own Bluetooth pairing is not used: it
 * stores keys on both sides, and after a reset of either one the phone can no
 * longer connect.
 *
 *   board -> app   the board's public key (32 bytes)
 *   app -> board   the app's public key (32) + encrypted credentials + tag (16)
 *   board -> app   encrypted board ID (16) + tag (16)
 *
 *   key = SHA-256(label + shared secret + board's public key + app's public key)
 *
 * The app makes a new key pair for every message, so every key encrypts one
 * message only and the nonce can be all zeros.
 *
 * No Arduino code here, so it can be compiled and tested on a computer.
 */
#pragma once

#include <mbedtls/ecdh.h>
#include <mbedtls/ecp.h>
#include <mbedtls/gcm.h>
#include <mbedtls/platform_util.h>
#include <mbedtls/sha256.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

static const size_t PAIRING_KEY_BYTES = 32;
static const size_t PAIRING_TAG_BYTES = 16;
static const size_t PAIRING_OVERHEAD_BYTES = PAIRING_KEY_BYTES + PAIRING_TAG_BYTES;
static const size_t BOARD_ID_BYTES = 16;
static const size_t SEALED_ID_BYTES = BOARD_ID_BYTES + PAIRING_TAG_BYTES;

static const char *PAIRING_WIFI_LABEL = "climate-wifi-v1";
static const char *PAIRING_ID_LABEL = "climate-id-v1";

typedef int (*PairingRandom)(void *, unsigned char *, size_t);

struct PairingKeyPair {
  mbedtls_ecp_group group;
  mbedtls_mpi secret;
  uint8_t publicKey[PAIRING_KEY_BYTES];
  bool ready = false;

  PairingKeyPair() {
    mbedtls_ecp_group_init(&group);
    mbedtls_mpi_init(&secret);
  }
};

// Replaces the key pair with a new random one.
inline bool pairingNewKeyPair(PairingKeyPair &pair, PairingRandom random) {
  pair.ready = false;
  mbedtls_ecp_point point;
  mbedtls_ecp_point_init(&point);
  size_t written = 0;
  pair.ready = mbedtls_ecp_group_load(&pair.group, MBEDTLS_ECP_DP_CURVE25519) == 0 &&
               mbedtls_ecdh_gen_public(&pair.group, &pair.secret, &point, random, nullptr) == 0 &&
               mbedtls_ecp_point_write_binary(&pair.group, &point, MBEDTLS_ECP_PF_UNCOMPRESSED, &written,
                                              pair.publicKey, sizeof(pair.publicKey)) == 0 &&
               written == PAIRING_KEY_BYTES;
  mbedtls_ecp_point_free(&point);
  return pair.ready;
}

inline bool pairingDeriveKey(const char *label, const uint8_t *shared, const uint8_t *boardKey,
                             const uint8_t *appKey, uint8_t *out) {
  mbedtls_sha256_context sha;
  mbedtls_sha256_init(&sha);
  bool ok = mbedtls_sha256_starts_ret(&sha, 0) == 0 &&
            mbedtls_sha256_update_ret(&sha, (const uint8_t *)label, strlen(label)) == 0 &&
            mbedtls_sha256_update_ret(&sha, shared, PAIRING_KEY_BYTES) == 0 &&
            mbedtls_sha256_update_ret(&sha, boardKey, PAIRING_KEY_BYTES) == 0 &&
            mbedtls_sha256_update_ret(&sha, appKey, PAIRING_KEY_BYTES) == 0 &&
            mbedtls_sha256_finish_ret(&sha, out) == 0;
  mbedtls_sha256_free(&sha);
  return ok;
}

// Decrypts a message from the app into `text` (zero-terminated) and gives the
// key for the answer. False when the message is damaged or was not made for
// this key pair.
inline bool pairingOpenMessage(PairingKeyPair &pair, PairingRandom random, const uint8_t *message, size_t length,
                               char *text, size_t textSize, uint8_t *idKey) {
  if (!pair.ready || length <= PAIRING_OVERHEAD_BYTES) return false;
  size_t textLength = length - PAIRING_OVERHEAD_BYTES;
  if (textLength >= textSize) return false;

  const uint8_t *appKey = message;
  const uint8_t *encrypted = message + PAIRING_KEY_BYTES;
  const uint8_t *tag = encrypted + textLength;
  static const uint8_t nonce[12] = {0};
  uint8_t shared[PAIRING_KEY_BYTES];
  uint8_t wifiKey[PAIRING_KEY_BYTES];

  mbedtls_ecp_point point;
  mbedtls_mpi z;
  mbedtls_gcm_context gcm;
  mbedtls_ecp_point_init(&point);
  mbedtls_mpi_init(&z);
  mbedtls_gcm_init(&gcm);

  bool ok = mbedtls_ecp_point_read_binary(&pair.group, &point, appKey, PAIRING_KEY_BYTES) == 0 &&
            mbedtls_ecdh_compute_shared(&pair.group, &z, &point, &pair.secret, random, nullptr) == 0 &&
            mbedtls_mpi_write_binary_le(&z, shared, sizeof(shared)) == 0 &&
            pairingDeriveKey(PAIRING_WIFI_LABEL, shared, pair.publicKey, appKey, wifiKey) &&
            pairingDeriveKey(PAIRING_ID_LABEL, shared, pair.publicKey, appKey, idKey) &&
            mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, wifiKey, 256) == 0 &&
            mbedtls_gcm_auth_decrypt(&gcm, textLength, nonce, sizeof(nonce), nullptr, 0, tag, PAIRING_TAG_BYTES,
                                     encrypted, (uint8_t *)text) == 0;
  text[ok ? textLength : 0] = '\0';

  mbedtls_gcm_free(&gcm);
  mbedtls_mpi_free(&z);
  mbedtls_ecp_point_free(&point);
  mbedtls_platform_zeroize(shared, sizeof(shared));
  mbedtls_platform_zeroize(wifiKey, sizeof(wifiKey));
  return ok;
}

// Encrypts the board's ID with the key from pairingOpenMessage().
inline bool pairingSealId(const uint8_t *idKey, const uint8_t *id, uint8_t *sealed) {
  static const uint8_t nonce[12] = {0};
  mbedtls_gcm_context gcm;
  mbedtls_gcm_init(&gcm);
  bool ok = mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, idKey, 256) == 0 &&
            mbedtls_gcm_crypt_and_tag(&gcm, MBEDTLS_GCM_ENCRYPT, BOARD_ID_BYTES, nonce, sizeof(nonce), nullptr, 0,
                                      id, sealed, PAIRING_TAG_BYTES, sealed + BOARD_ID_BYTES) == 0;
  mbedtls_gcm_free(&gcm);
  return ok;
}
