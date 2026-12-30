/*
 * ESP32 Climate Monitor: BLE sensor node for the homeApp mobile app.
 *
 * - Advertises as "ESP32-Climate-" and the end of its Bluetooth address and sends a DHT22 reading every 5 s as a
 *   notification: {"t":24.6,"h":48.0}.
 * - Receives Wi-Fi credentials from the app over BLE, joins the network, and
 *   reports progress on a status characteristic.
 * - Saves the network once it connects, and rejoins it after a reboot.
 * - While Wi-Fi is connected, stores a reading in a Supabase table once a
 *   minute. This needs the project's address and key in cloud_config.h (copy
 *   cloud_config.example.h); without them everything else works as before.
 *
 * LEDs:
 *   Blue  (pin 2): blinks while waiting for the app, on when the app is
 *                  connected, off once Wi-Fi is connected.
 *   Green (pin 3): on while Wi-Fi is connected.
 *
 * Pin numbers: on an Arduino Nano ESP32 with the default "By Arduino pin"
 * setting, 2, 3 and 4 mean the D2, D3 and D4 labels on the board. On other
 * ESP32 boards they are GPIO numbers.
 *
 * Wiring (DHT22): VCC -> 3V3, GND -> GND, DATA -> pin 4, with a 10k pull-up
 * between DATA and 3V3 (many DHT22 breakout boards already include one).
 *
 * Button (pin 5):
 *   Short press:     a phone may set the board up for the next 2 minutes (the
 *                    blue LED blinks fast). A board without a saved network
 *                    can always be set up.
 *   Hold 2 seconds:  both LEDs come on; let go, and the board forgets the
 *                    saved Wi-Fi network and restarts. It keeps its ID.
 *   Hold 10 seconds: the board also makes a new ID, for when it gets a new
 *                    owner. Its old readings can then no longer be reached.
 * Wiring: a push button between pin 5 and GND, no resistor. On a four-pin
 * button use two legs that are diagonally opposite.
 *
 * Libraries: "DHT sensor library" (Adafruit), "Adafruit Unified Sensor",
 * "ArduinoJson" (v7).
 *
 * The UUIDs and the status values must match src/bluetooth/constants.ts and
 * src/bluetooth/wifiStatus.ts in the app, and pairing_crypto.h must match
 * src/bluetooth/pairing.ts.
 */

#include <ArduinoJson.h>
#include <BLE2902.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <DHT.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>

#include "pairing_crypto.h"

// The address and key of the Supabase project. cloud_config.h is each
// developer's own file and is not in git. Without it, or with the values left
// empty, the sketch builds and runs as before and only does not upload.
#if __has_include("cloud_config.h")
#include "cloud_config.h"
#define CLOUD_CONFIG_FOUND true
#else
#define CLOUD_CONFIG_FOUND false
#endif
#ifndef SUPABASE_URL
#define SUPABASE_URL ""
#endif
#ifndef SUPABASE_KEY
#define SUPABASE_KEY ""
#endif

// ---- Configuration -------------------------------------------------------

// The last four digits of the board's Bluetooth address follow, to tell boards apart.
static const char *DEVICE_NAME_PREFIX = "ESP32-Climate-";
static const char *SERVICE_UUID = "b3f0a000-7c3e-4e5a-9d2b-1c6f8a4e0001";
static const char *READINGS_UUID = "b3f0a001-7c3e-4e5a-9d2b-1c6f8a4e0001";
static const char *WIFI_CONFIG_UUID = "b3f0a002-7c3e-4e5a-9d2b-1c6f8a4e0001";
static const char *WIFI_STATUS_UUID = "b3f0a003-7c3e-4e5a-9d2b-1c6f8a4e0001";
static const char *PAIRING_UUID = "b3f0a004-7c3e-4e5a-9d2b-1c6f8a4e0001";

static const uint8_t DHT_PIN = 4;
static const uint8_t DHT_TYPE = DHT22;
static const unsigned long READ_INTERVAL_MS = 5000;

static const uint8_t BLUE_LED_PIN = 2;
static const uint8_t GREEN_LED_PIN = 3;
static const unsigned long LED_BLINK_MS = 500;
// While a phone may set the board up after a press of the button.
static const unsigned long LED_PAIRING_BLINK_MS = 150;

// Push button between this pin and GND. The pin's own pull-up is used, so it
// reads LOW while the button is pressed.
static const uint8_t RESET_BUTTON_PIN = 5;
// The button has to be held this long, so a bump does not wipe the network.
static const unsigned long RESET_HOLD_MS = 2000;
// Held this long, the board also gets a new ID.
static const unsigned long FULL_RESET_HOLD_MS = 10000;
// The contacts of a button bounce for a few milliseconds.
static const unsigned long BUTTON_DEBOUNCE_MS = 30;
// After a short press a phone may set the board up for this long.
static const unsigned long PAIRING_WINDOW_MS = 120000;
// A button that still reads pressed this long after the start is wired wrong.
static const unsigned long RESET_WIRING_WARN_MS = 10000;

// Give up on a network after this long.
static const unsigned long WIFI_CONNECT_TIMEOUT_MS = 20000;
// Fail early when the router has clearly rejected us (wrong password, no such network).
static const unsigned long WIFI_EARLY_FAIL_MS = 8000;

// Wi-Fi and Bluetooth share one radio. While Wi-Fi searches for a network,
// Bluetooth gets about half of the radio time (measured: the board hears half
// as many Bluetooth packets), and a phone's connect attempt can land in the
// other half. So a saved network that is out of reach is not searched for
// without end: search for WIFI_RETRY_WINDOW_MS, then turn Wi-Fi off for
// WIFI_RETRY_PAUSE_MS and leave the radio to Bluetooth, and repeat.
static const unsigned long WIFI_RETRY_WINDOW_MS = 10000;
static const unsigned long WIFI_RETRY_PAUSE_MS = 20000;

// The stack stops advertising by itself whenever a phone opens a link, also a
// link that fails within milliseconds. Advertising has to start again after
// every link that closes, or the board stays invisible to scans. Wait this
// long first, so the stack finishes closing the old link.
static const unsigned long ADVERTISE_AFTER_DISCONNECT_MS = 300;
// Safety net: start advertising again this often while no app is connected,
// in case a start was lost. Kept slow, because each restart is a short gap in
// which a phone can neither see nor reach the board.
static const unsigned long ADVERTISE_CHECK_MS = 15000;

// Larger MTU so the credentials fit in one write (32-byte SSID + 63-byte
// password + JSON + encryption).
static const uint16_t BLE_MTU_BYTES = 185;

// SSID up to 32 bytes, WPA2 password 8-63 bytes (or empty for an open network).
static const size_t CRED_SSID_MAX_BYTES = 32;
static const size_t CRED_PASSWORD_MAX_LEN = 63;
static const size_t CRED_PASSWORD_MIN_LEN = 8;
static const size_t CRED_PAYLOAD_MAX_BYTES = 200;
static const size_t CRED_MESSAGE_MAX_BYTES = CRED_PAYLOAD_MAX_BYTES + PAIRING_OVERHEAD_BYTES;

// The table that readings go to (see backend/supabase/schema.sql).
static const char *CLOUD_TABLE = "readings";
// One row a minute. The sensor is read more often for the app, but every
// reading as a row would fill a free database within months.
static const unsigned long UPLOAD_INTERVAL_MS = 60000;
// Give up on one upload after this long, for each of: connecting, the secure
// handshake, and waiting for the answer.
static const unsigned long CLOUD_TIMEOUT_MS = 8000;
// The secure handshake needs more stack than a small task has by default.
static const uint32_t CLOUD_TASK_STACK_BYTES = 10240;

// Where the radio_check sketch stores this board's frequency correction, in
// kHz. The same namespace and key are in radio_check and ble_connect_test.
static const char *RADIO_NAMESPACE = "radio";
static const char *RADIO_TRIM_KEY = "trim_khz";

// Where this board keeps its own ID.
static const char *BOARD_NAMESPACE = "board";
static const char *BOARD_ID_KEY = "id";

// ---- State ---------------------------------------------------------------

enum class WifiState { Idle, Connecting, Connected, Reconnecting, Failed };

DHT dht(DHT_PIN, DHT_TYPE);
Preferences preferences;

BLEServer *bleServer = nullptr;
BLECharacteristic *readingsCharacteristic = nullptr;
BLECharacteristic *wifiStatusCharacteristic = nullptr;
BLECharacteristic *pairingCharacteristic = nullptr;

volatile bool deviceConnected = false;
// Counted on the BLE task and logged from loop(), so even a link that drops
// within milliseconds shows up in the Serial Monitor.
volatile uint32_t bleConnectCount = 0;
volatile uint32_t bleDisconnectCount = 0;
volatile uint16_t bleDisconnectReason = 0;
uint32_t loggedConnectCount = 0;
uint32_t loggedDisconnectCount = 0;
// Opened and closed links that loop() has already acted on.
uint32_t handledConnectCount = 0;
uint32_t handledDisconnectCount = 0;
bool wasConnected = false;
unsigned long lastReadAt = 0;
unsigned long nextAdvertiseAt = 0;

bool blueLedOn = false;
unsigned long lastLedToggleAt = 0;

// The reset button only counts after it has been seen released. A four-pin
// button wired across two legs that are joined inside reads "pressed" all the
// time, and must not wipe the board on every start.
bool resetButtonArmed = false;
bool resetButtonDown = false;
bool resetButtonRaw = false;
unsigned long resetButtonChangedAt = 0;
// Held for RESET_HOLD_MS: both LEDs are on, to say that letting go resets.
bool resetButtonHeld = false;
unsigned long resetButtonDownAt = 0;
bool resetWiringWarned = false;

WifiState wifiState = WifiState::Idle;
unsigned long wifiStartedAt = 0;
bool saveOnConnect = false;
bool hasSavedNetwork = false;
// While reconnecting: true during the pause with Wi-Fi off, false while searching.
bool wifiResting = false;
unsigned long wifiPhaseStartedAt = 0;
char candidateSsid[CRED_SSID_MAX_BYTES + 1] = {0};
char candidatePassword[CRED_PASSWORD_MAX_LEN + 1] = {0};

// Set by the Wi-Fi event task, read in loop().
volatile uint8_t lastDisconnectReason = 0;

struct CloudReading {
  float temperature;
  float humidity;
};
// Hands readings from loop() to the upload task. It has one slot: a newer
// reading replaces one that is still waiting. Stays null when uploading is off.
QueueHandle_t cloudQueue = nullptr;
// This board's secret ID, as bytes and as text. It is sent with every row, and
// the database shows a board's rows only to someone who knows it. Random, made
// on the first start. Do not print it: serial logs get shared.
uint8_t boardId[BOARD_ID_BYTES] = {0};
char boardIdText[BOARD_ID_BYTES * 2 + 1] = {0};

// Setting the board up needs a press of the button, so nobody nearby can
// change its network or ask for its ID.
bool pairingTimed = false;
unsigned long pairingOpenedAt = 0;
// Read on the BLE task when a link opens.
volatile bool pairingWindowOpen = false;
// The open link began while pairing was allowed, or the button was pressed
// during it. It may finish the setup, however long the user takes to type.
volatile bool linkMayPair = false;
PairingKeyPair pairingKeys;
bool pairingKeysUsed = false;
uint32_t pairingClosedLinks = 0;
uint8_t sealedId[SEALED_ID_BYTES] = {0};
bool sealedIdReady = false;
char pairingValue[192] = {0};
unsigned long lastUploadAt = 0;
// Upload the next reading without waiting for the interval: set at the start
// and whenever Wi-Fi connects.
bool uploadNextReading = true;

// Credentials written by the app. The BLE task copies the raw bytes here and
// loop() parses them, so no heavy work happens on the BLE task.
portMUX_TYPE configMux = portMUX_INITIALIZER_UNLOCKED;
uint8_t pendingConfig[CRED_MESSAGE_MAX_BYTES] = {0};
volatile size_t pendingConfigLength = 0;
volatile bool configPending = false;
volatile bool configRejected = false;

// ---- Status reporting ----------------------------------------------------

// Publishes {"state":"...","reason":"...","ip":"..."} on the status characteristic.
// reason and ip are optional. None of the values come from user input.
void publishWifiStatus(const char *state, const char *reason = nullptr, const char *ip = nullptr) {
  char payload[96];
  int length;
  if (reason) {
    length = snprintf(payload, sizeof(payload), "{\"state\":\"%s\",\"reason\":\"%s\"}", state, reason);
  } else if (ip) {
    length = snprintf(payload, sizeof(payload), "{\"state\":\"%s\",\"ip\":\"%s\"}", state, ip);
  } else {
    length = snprintf(payload, sizeof(payload), "{\"state\":\"%s\"}", state);
  }
  if (length <= 0 || length >= (int)sizeof(payload)) return;

  wifiStatusCharacteristic->setValue((uint8_t *)payload, length);
  if (deviceConnected) {
    wifiStatusCharacteristic->notify();
  }
  Serial.printf("Wi-Fi status: %s\n", payload);
}

// Maps the last disconnect reason from the Wi-Fi driver to a reason the app understands.
const char *failureReasonFromDriver(uint8_t reason) {
  switch (reason) {
    case WIFI_REASON_NO_AP_FOUND:
      return "network_not_found";
    case WIFI_REASON_AUTH_FAIL:
    case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_HANDSHAKE_TIMEOUT:
      return "wrong_password";
    default:
      return "timeout";
  }
}

bool isDefinitiveFailure(uint8_t reason) {
  return reason == WIFI_REASON_NO_AP_FOUND || reason == WIFI_REASON_AUTH_FAIL ||
         reason == WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT || reason == WIFI_REASON_HANDSHAKE_TIMEOUT;
}

// ---- Radio frequency correction ------------------------------------------

// Internal functions of Espressif's radio library (libphy) for the ESP32-S3,
// not a documented API. Declared weak, so the sketch still builds on a core
// that does not have them.
extern "C" {
// Moves every channel of the radio by a number of kHz (rounded to 4 kHz), and
// also turns on a resampler that is meant for Wi-Fi.
void chip_v7_set_chan_offset(int16_t offsetKhz) __attribute__((weak));
// Turns that resampler on or off.
void phy_freq_correct(uint8_t enable, int16_t offsetKhz) __attribute__((weak));
}

// Applies the frequency correction that the radio_check sketch stored for this
// board, if it stored one. A board whose crystal is too far off sends
// advertisements that phones can read but does not hear most phones, so they
// find it only now and then and cannot connect (see the README).
//
// Call after BLEDevice::init(): the radio's channel table exists from then on.
// The correction stays until the next reset; turning Wi-Fi on and off keeps it.
void applyRadioCorrection() {
  preferences.begin(RADIO_NAMESPACE, true);
  int16_t trimKhz = preferences.getShort(RADIO_TRIM_KEY, 0);
  preferences.end();
  if (trimKhz == 0) return;

  if (!chip_v7_set_chan_offset || !phy_freq_correct) {
    Serial.println("Radio correction stored, but this core cannot apply it");
    return;
  }
  chip_v7_set_chan_offset(trimKhz);
  // The resampler must be off for Bluetooth: with it on, the board receives
  // but its replies (scan responses, every packet of a connection) no longer
  // reach a phone.
  phy_freq_correct(0, 0);
  Serial.printf("Radio frequency corrected by %d kHz (stored by radio_check)\n", (int)trimKhz);
}

// ---- BLE callbacks -------------------------------------------------------

// Callbacks run on the BLE task: only set flags here, and act on them in loop().
class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *server, esp_ble_gatts_cb_param_t *param) override {
    linkMayPair = pairingWindowOpen;
    deviceConnected = true;
    bleConnectCount++;
  }

  void onDisconnect(BLEServer *server, esp_ble_gatts_cb_param_t *param) override {
    deviceConnected = false;
    linkMayPair = false;
    bleDisconnectReason = param->disconnect.reason;
    bleDisconnectCount++;
  }
};

class WifiConfigCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    size_t length = characteristic->getLength();
    if (length == 0 || length > CRED_MESSAGE_MAX_BYTES) {
      configRejected = true;
      return;
    }
    portENTER_CRITICAL(&configMux);
    memcpy(pendingConfig, characteristic->getData(), length);
    pendingConfigLength = length;
    configPending = true;
    portEXIT_CRITICAL(&configMux);
  }
};

// ---- Board ID and pairing ------------------------------------------------

void toHex(const uint8_t *bytes, size_t length, char *out) {
  for (size_t i = 0; i < length; i++) snprintf(out + i * 2, 3, "%02x", bytes[i]);
}

int pairingRandom(void *unused, unsigned char *out, size_t length) {
  esp_fill_random(out, length);
  return 0;
}

// Loads this board's ID, or makes one on the first start. Call after
// BLEDevice::init(): the chip's random numbers need a radio that is on.
void loadBoardId() {
  preferences.begin(BOARD_NAMESPACE, false);
  if (preferences.getBytes(BOARD_ID_KEY, boardId, sizeof(boardId)) != sizeof(boardId)) {
    esp_fill_random(boardId, sizeof(boardId));
    bool saved = preferences.putBytes(BOARD_ID_KEY, boardId, sizeof(boardId)) == sizeof(boardId);
    Serial.println(saved ? "New board ID made" : "New board ID could not be saved: it changes at the next start");
  }
  preferences.end();
  toHex(boardId, sizeof(boardId), boardIdText);
}

bool pairingAllowed() { return pairingWindowOpen || linkMayPair; }

// What the app reads before it sends the credentials, and again afterwards for
// the ID: {"open":true,"key":"<public key>","id":"<encrypted ID>"}, or
// {"open":false} when the button has to be pressed first.
void publishPairing() {
  char value[sizeof(pairingValue)] = "{\"open\":false}";
  if (pairingAllowed() && pairingKeys.ready) {
    char key[PAIRING_KEY_BYTES * 2 + 1];
    toHex(pairingKeys.publicKey, PAIRING_KEY_BYTES, key);
    if (sealedIdReady) {
      char id[SEALED_ID_BYTES * 2 + 1];
      toHex(sealedId, SEALED_ID_BYTES, id);
      snprintf(value, sizeof(value), "{\"open\":true,\"key\":\"%s\",\"id\":\"%s\"}", key, id);
    } else {
      snprintf(value, sizeof(value), "{\"open\":true,\"key\":\"%s\"}", key);
    }
  }
  if (strcmp(value, pairingValue) == 0) return;
  strlcpy(pairingValue, value, sizeof(pairingValue));
  pairingCharacteristic->setValue((uint8_t *)pairingValue, strlen(pairingValue));
}

void openPairingWindow(unsigned long now) {
  pairingTimed = true;
  pairingOpenedAt = now;
  Serial.println("Button pressed: a phone may set the board up for 2 minutes");
}

void updatePairing(unsigned long now) {
  if (pairingTimed && now - pairingOpenedAt >= PAIRING_WINDOW_MS) {
    pairingTimed = false;
    Serial.println("Setup closed: press the button to allow it again");
  }
  pairingWindowOpen = pairingTimed || !hasSavedNetwork;
  if (pairingWindowOpen && deviceConnected) linkMayPair = true;

  // Keys that were used are replaced once their link has closed.
  uint32_t closedLinks = bleDisconnectCount;
  if (closedLinks != pairingClosedLinks) {
    pairingClosedLinks = closedLinks;
    if (pairingKeysUsed) {
      pairingKeysUsed = false;
      sealedIdReady = false;
      pairingNewKeyPair(pairingKeys, pairingRandom);
    }
  }
  publishPairing();
}

// ---- Wi-Fi ---------------------------------------------------------------

void onWifiDisconnected(WiFiEvent_t event, WiFiEventInfo_t info) {
  lastDisconnectReason = info.wifi_sta_disconnected.reason;
}

// Turns the Wi-Fi radio on and starts joining the candidate network.
void beginWifiJoin() {
  WiFi.disconnect();
  delay(100);
  WiFi.mode(WIFI_STA);
  // Wi-Fi and Bluetooth share one radio. Modem sleep lets them take turns;
  // without it, Wi-Fi can starve Bluetooth and phone connections fail.
  WiFi.setSleep(true);
  WiFi.setAutoReconnect(true);

  lastDisconnectReason = 0;
  WiFi.begin(candidateSsid, candidatePassword);
}

// Turns the Wi-Fi radio off, so it stops searching and leaves the radio to Bluetooth.
void stopWifiRadio() {
  WiFi.disconnect();
  WiFi.mode(WIFI_OFF);
}

void startWifi(const char *ssid, const char *password, bool saveWhenConnected) {
  strlcpy(candidateSsid, ssid, sizeof(candidateSsid));
  strlcpy(candidatePassword, password, sizeof(candidatePassword));
  saveOnConnect = saveWhenConnected;
  wifiResting = false;

  beginWifiJoin();
  wifiState = WifiState::Connecting;
  wifiStartedAt = millis();

  Serial.printf("Joining Wi-Fi \"%s\"\n", candidateSsid);
  publishWifiStatus("connecting");
}

void failWifi(const char *reason) {
  stopWifiRadio();
  wifiState = WifiState::Failed;
  publishWifiStatus("failed", reason);
}

// A known network is out of reach. Keep trying, with pauses for Bluetooth.
void startReconnecting(unsigned long now, bool restNow) {
  wifiState = WifiState::Reconnecting;
  wifiResting = restNow;
  wifiPhaseStartedAt = now;
  if (restNow) stopWifiRadio();
  publishWifiStatus("reconnecting");
}

// A phone has just opened or closed a link, so it is using the board or trying
// to reach it. Stop looking for the saved network and leave the radio to
// Bluetooth, so the phone's next attempt gets through. The search starts again
// WIFI_RETRY_PAUSE_MS after the last link event. A join the app asked for
// (saveOnConnect) is never interrupted, and neither is a working connection.
void pauseWifiSearchForPhone(unsigned long now) {
  bool joiningSaved = wifiState == WifiState::Connecting && !saveOnConnect;
  bool searching = wifiState == WifiState::Reconnecting && !wifiResting;

  if (joiningSaved) {
    Serial.println("Phone nearby: Wi-Fi search paused");
    startReconnecting(now, true);
  } else if (searching) {
    Serial.println("Phone nearby: Wi-Fi search paused");
    wifiResting = true;
    wifiPhaseStartedAt = now;
    stopWifiRadio();
  } else if (wifiState == WifiState::Reconnecting) {
    // Already paused: count the pause from this event.
    wifiPhaseStartedAt = now;
  }
}

void saveCredentials() {
  preferences.begin("wifi", false);
  preferences.putString("ssid", candidateSsid);
  preferences.putString("password", candidatePassword);
  preferences.end();
  Serial.println("Wi-Fi credentials saved");
  hasSavedNetwork = true;
  // Set up: close the setup for others. The link that did it may stay.
  pairingTimed = false;
}

// Rejoins the saved network after a reboot, if there is one.
void startSavedWifi() {
  preferences.begin("wifi", true);
  String ssid = preferences.getString("ssid", "");
  String password = preferences.getString("password", "");
  preferences.end();

  if (ssid.length() == 0) {
    publishWifiStatus("idle");
    return;
  }
  startWifi(ssid.c_str(), password.c_str(), false);
}

// Decrypts and parses credentials the app wrote: {"ssid":"...","password":"..."}.
void handleWifiConfig() {
  if (configRejected) {
    configRejected = false;
    publishWifiStatus("failed", "invalid_credentials");
  }
  if (!configPending) return;

  uint8_t message[CRED_MESSAGE_MAX_BYTES];
  portENTER_CRITICAL(&configMux);
  size_t messageLength = pendingConfigLength;
  memcpy(message, pendingConfig, messageLength);
  configPending = false;
  portEXIT_CRITICAL(&configMux);

  if (!pairingAllowed()) {
    publishWifiStatus("failed", "pairing_closed");
    return;
  }

  char payload[CRED_PAYLOAD_MAX_BYTES + 1];
  uint8_t idKey[PAIRING_KEY_BYTES];
  pairingKeysUsed = true;
  if (!pairingOpenMessage(pairingKeys, pairingRandom, message, messageLength, payload, sizeof(payload), idKey)) {
    publishWifiStatus("failed", "invalid_credentials");
    return;
  }
  // The answer for the app is ready before the first status goes out.
  sealedIdReady = pairingSealId(idKey, boardId, sealedId);
  publishPairing();

  JsonDocument doc;
  if (deserializeJson(doc, payload) != DeserializationError::Ok) {
    publishWifiStatus("failed", "invalid_credentials");
    return;
  }

  const char *ssid = doc["ssid"] | "";
  const char *password = doc["password"] | "";
  size_t ssidLength = strlen(ssid);
  size_t passwordLength = strlen(password);

  bool validSsid = ssidLength > 0 && ssidLength <= CRED_SSID_MAX_BYTES;
  bool validPassword =
      passwordLength == 0 || (passwordLength >= CRED_PASSWORD_MIN_LEN && passwordLength <= CRED_PASSWORD_MAX_LEN);
  if (!validSsid || !validPassword) {
    publishWifiStatus("failed", "invalid_credentials");
    return;
  }

  startWifi(ssid, password, true);
}

void updateWifi(unsigned long now) {
  bool linkUp = WiFi.status() == WL_CONNECTED;

  switch (wifiState) {
    case WifiState::Connecting: {
      if (linkUp) {
        wifiState = WifiState::Connected;
        if (saveOnConnect) saveCredentials();
        publishWifiStatus("connected", nullptr, WiFi.localIP().toString().c_str());
        uploadNextReading = true;
        // Send a reading straight away so the app's "first reading" step finishes quickly.
        lastReadAt = now - READ_INTERVAL_MS;
        break;
      }
      unsigned long elapsed = now - wifiStartedAt;
      uint8_t reason = lastDisconnectReason;
      bool rejected = elapsed >= WIFI_EARLY_FAIL_MS && isDefinitiveFailure(reason);
      bool gaveUp = rejected || elapsed >= WIFI_CONNECT_TIMEOUT_MS;
      if (!gaveUp) break;

      if (saveOnConnect) {
        // New details from the app: report the failure, the user can correct them.
        failWifi(failureReasonFromDriver(reason));
      } else {
        // The saved network worked before (the router may just be restarting),
        // so keep trying, starting with a pause.
        Serial.printf("Saved Wi-Fi \"%s\" not reachable, will retry\n", candidateSsid);
        startReconnecting(now, true);
      }
      break;
    }

    case WifiState::Connected:
      // A known network dropped. The driver starts retrying at once.
      if (!linkUp) startReconnecting(now, false);
      break;

    case WifiState::Reconnecting:
      if (wifiResting) {
        // Do not start searching while a phone is connected: the search would
        // disturb the Bluetooth link, and the user is probably about to send
        // new network details anyway.
        if (!deviceConnected && now - wifiPhaseStartedAt >= WIFI_RETRY_PAUSE_MS) {
          wifiResting = false;
          wifiPhaseStartedAt = now;
          beginWifiJoin();
        }
      } else if (linkUp) {
        wifiState = WifiState::Connected;
        publishWifiStatus("connected", nullptr, WiFi.localIP().toString().c_str());
        uploadNextReading = true;
      } else if (now - wifiPhaseStartedAt >= WIFI_RETRY_WINDOW_MS) {
        wifiResting = true;
        wifiPhaseStartedAt = now;
        stopWifiRadio();
      }
      break;

    case WifiState::Idle:
    case WifiState::Failed:
      break;
  }
}

// ---- Cloud upload --------------------------------------------------------

// The list of trusted root certificates that is built into the core. With it
// the board checks that the server it reaches really is Supabase.
extern const uint8_t rootCertificates[] asm("_binary_x509_crt_bundle_start");

bool cloudConfigured() {
  return SUPABASE_URL[0] != '\0' && SUPABASE_KEY[0] != '\0';
}

// Stores one reading as a new row: POST <project address>/rest/v1/readings.
// Runs on the upload task, because it waits on the network for a second or
// more and loop() must keep serving the app, the LEDs and the button.
void uploadReading(const CloudReading &reading) {
  String url = SUPABASE_URL;
  while (url.endsWith("/")) url.remove(url.length() - 1);
  url += "/rest/v1/";
  url += CLOUD_TABLE;

  char payload[128];
  int length = snprintf(payload, sizeof(payload), "{\"device_id\":\"%s\",\"temperature\":%.1f,\"humidity\":%.1f}",
                        boardIdText, reading.temperature, reading.humidity);
  if (length <= 0 || length >= (int)sizeof(payload)) return;

  WiFiClientSecure client;
  client.setCACertBundle(rootCertificates);
  client.setHandshakeTimeout(CLOUD_TIMEOUT_MS / 1000);

  HTTPClient http;
  http.setConnectTimeout(CLOUD_TIMEOUT_MS);
  http.setTimeout(CLOUD_TIMEOUT_MS);
  if (!http.begin(client, url)) {
    Serial.println("Cloud upload failed: SUPABASE_URL in cloud_config.h is not a valid address");
    return;
  }
  // The key goes in both headers, as in Supabase's own example for this API.
  http.addHeader("apikey", SUPABASE_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_KEY);
  http.addHeader("Content-Type", "application/json");
  // Ask for no row back: the key may add rows but may not read them.
  http.addHeader("Prefer", "return=minimal");

  int code = http.POST((uint8_t *)payload, length);
  if (code >= 200 && code < 300) {
    Serial.printf("Cloud upload stored: %.1f C, %.1f %%\n", reading.temperature, reading.humidity);
  } else if (code > 0) {
    // The server answered with an error, and its text says why: a wrong key,
    // a table that does not exist, or a missing permission.
    // That text can repeat the row, so take the ID out of it.
    String answer = http.getString();
    answer.replace(boardIdText, "(board ID)");
    Serial.printf("Cloud upload refused, HTTP %d: %s\n", code, answer.substring(0, 200).c_str());
  } else {
    Serial.printf("Cloud upload failed: %s\n", HTTPClient::errorToString(code).c_str());
  }
  http.end();
}

void cloudTask(void *unused) {
  CloudReading reading;
  for (;;) {
    if (xQueueReceive(cloudQueue, &reading, portMAX_DELAY) != pdTRUE) continue;
    if (WiFi.status() == WL_CONNECTED) uploadReading(reading);
  }
}

// Call after loadBoardId().
void startCloudUpload() {
  if (!CLOUD_CONFIG_FOUND) {
    // The Arduino IDE only builds the files in the folder of the sketch it has
    // open. A sketch pasted into a new IDE window has no cloud_config.h.
    Serial.println("Cloud upload is off: there is no cloud_config.h in the folder of this sketch");
    return;
  }
  if (!cloudConfigured()) {
    Serial.println("Cloud upload is off: SUPABASE_URL or SUPABASE_KEY in cloud_config.h is empty");
    return;
  }

  cloudQueue = xQueueCreate(1, sizeof(CloudReading));
  if (cloudQueue && xTaskCreate(cloudTask, "cloud", CLOUD_TASK_STACK_BYTES, nullptr, 1, nullptr) == pdPASS) {
    Serial.println("Cloud upload is on: one reading a minute");
    return;
  }
  if (cloudQueue) vQueueDelete(cloudQueue);
  cloudQueue = nullptr;
  Serial.println("Cloud upload is off: not enough memory to start it");
}

// Hands a reading to the upload task when Wi-Fi is up and an upload is due.
void queueCloudUpload(unsigned long now, float temperature, float humidity) {
  if (!cloudQueue || wifiState != WifiState::Connected) return;
  if (!uploadNextReading && now - lastUploadAt < UPLOAD_INTERVAL_MS) return;

  uploadNextReading = false;
  lastUploadAt = now;
  CloudReading reading = {temperature, humidity};
  xQueueOverwrite(cloudQueue, &reading);
}

// ---- LEDs ----------------------------------------------------------------

// Green on while Wi-Fi is up (blue off then). Otherwise blue shows the app
// link: on when connected, blinking while waiting. After a press of the button
// blue blinks fast, also with Wi-Fi up. Non-blocking.
void updateStatusLeds(unsigned long now) {
  if (resetButtonHeld) {
    digitalWrite(BLUE_LED_PIN, HIGH);
    digitalWrite(GREEN_LED_PIN, HIGH);
    return;
  }

  bool wifiUp = wifiState == WifiState::Connected;
  digitalWrite(GREEN_LED_PIN, wifiUp ? HIGH : LOW);

  if (wifiUp && !pairingTimed) {
    blueLedOn = false;
    digitalWrite(BLUE_LED_PIN, LOW);
    return;
  }

  if (deviceConnected) {
    blueLedOn = true;
    digitalWrite(BLUE_LED_PIN, HIGH);
    return;
  }

  if (now - lastLedToggleAt >= (pairingTimed ? LED_PAIRING_BLINK_MS : LED_BLINK_MS)) {
    lastLedToggleAt = now;
    blueLedOn = !blueLedOn;
    digitalWrite(BLUE_LED_PIN, blueLedOn ? HIGH : LOW);
  }
}

// ---- Button --------------------------------------------------------------

// Forgets the saved Wi-Fi network, closes the link to the phone and restarts
// the board, so setup can start again from the app. With `newId` the board also
// forgets its ID and makes a new one at the next start. The radio correction
// belongs to the hardware and always stays.
void startOver(bool newId) {
  Serial.println(newId ? "Button held for 10 seconds: forgetting the Wi-Fi network and the board ID, and restarting"
                       : "Button held: forgetting the Wi-Fi network and restarting");

  if (newId) {
    preferences.begin(BOARD_NAMESPACE, false);
    preferences.clear();
    preferences.end();
  }

  preferences.begin("wifi", false);
  preferences.clear();
  preferences.end();

  // The Wi-Fi driver keeps its own copy of the last network. It can only be
  // erased while Wi-Fi is on, so turn it on first; this call then turns it off.
  WiFi.mode(WIFI_STA);
  WiFi.disconnect(true, true);
  wifiState = WifiState::Idle;

  // Close the link from this side, so the phone knows at once and does not
  // wait for a timeout.
  if (deviceConnected) bleServer->disconnect(bleServer->getConnId());

  // Both LEDs flash to show the reset was taken. The wait also gives the
  // radio time to tell the phone that the link is closed.
  for (int flash = 0; flash < 5; flash++) {
    digitalWrite(BLUE_LED_PIN, HIGH);
    digitalWrite(GREEN_LED_PIN, HIGH);
    delay(100);
    digitalWrite(BLUE_LED_PIN, LOW);
    digitalWrite(GREEN_LED_PIN, LOW);
    delay(100);
  }
  ESP.restart();
}

// Short press: allow setup. Let go after RESET_HOLD_MS: start over. Still held
// at FULL_RESET_HOLD_MS: start over with a new ID.
void checkResetButton(unsigned long now) {
  bool raw = digitalRead(RESET_BUTTON_PIN) == LOW;
  if (raw != resetButtonRaw) {
    resetButtonRaw = raw;
    resetButtonChangedAt = now;
  }
  if (now - resetButtonChangedAt < BUTTON_DEBOUNCE_MS) return;
  bool pressed = raw;

  if (!resetButtonArmed) {
    if (!pressed) {
      resetButtonArmed = true;
    } else if (!resetWiringWarned && now >= RESET_WIRING_WARN_MS) {
      resetWiringWarned = true;
      Serial.println("Reset button reads pressed since the start: check its wiring "
                     "(use two legs that are diagonally opposite)");
    }
    return;
  }

  if (pressed && !resetButtonDown) {
    resetButtonDown = true;
    resetButtonDownAt = now;
  } else if (pressed) {
    unsigned long held = now - resetButtonDownAt;
    resetButtonHeld = held >= RESET_HOLD_MS;
    if (held >= FULL_RESET_HOLD_MS) startOver(true);
  } else if (resetButtonDown) {
    resetButtonDown = false;
    if (resetButtonHeld) {
      startOver(false);
    } else {
      openPairingWindow(now);
    }
  }
}

// ---- Setup ---------------------------------------------------------------

void setup() {
  Serial.begin(115200);
  // On boards whose serial port is the USB port itself, lines printed before
  // the Serial Monitor has opened the port are lost. Give it up to 3 seconds
  // after a reset or an upload, so the start-up lines below can be read.
  while (!Serial && millis() < 3000) delay(10);
  delay(200);
  Serial.println("Starting ESP32 Climate Monitor");

  pinMode(BLUE_LED_PIN, OUTPUT);
  pinMode(GREEN_LED_PIN, OUTPUT);
  digitalWrite(BLUE_LED_PIN, LOW);
  digitalWrite(GREEN_LED_PIN, LOW);
  pinMode(RESET_BUTTON_PIN, INPUT_PULLUP);

  dht.begin();

  WiFi.onEvent(onWifiDisconnected, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);

  // The name needs the address, which is fixed in the chip.
  uint8_t address[6] = {0};
  esp_read_mac(address, ESP_MAC_BT);
  char deviceName[24];
  snprintf(deviceName, sizeof(deviceName), "%s%02X%02X", DEVICE_NAME_PREFIX, address[4], address[5]);

  BLEDevice::init(deviceName);
  applyRadioCorrection();
  BLEDevice::setMTU(BLE_MTU_BYTES);
  // Full transmit power (+9 dBm) for advertising and connections, so phones
  // hear the board clearly across a room.
  BLEDevice::setPower(ESP_PWR_LVL_P9, ESP_BLE_PWR_TYPE_DEFAULT);
  BLEDevice::setPower(ESP_PWR_LVL_P9, ESP_BLE_PWR_TYPE_ADV);

  loadBoardId();
  if (!pairingNewKeyPair(pairingKeys, pairingRandom)) Serial.println("Setup is off: no encryption key could be made");

  bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new ServerCallbacks());

  // 20 handles: each characteristic takes 2, or 3 when it can notify.
  BLEService *service = bleServer->createService(BLEUUID(SERVICE_UUID), 20);

  readingsCharacteristic = service->createCharacteristic(
      READINGS_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  readingsCharacteristic->addDescriptor(new BLE2902());

  BLECharacteristic *wifiConfigCharacteristic =
      service->createCharacteristic(WIFI_CONFIG_UUID, BLECharacteristic::PROPERTY_WRITE);
  wifiConfigCharacteristic->setCallbacks(new WifiConfigCallbacks());

  wifiStatusCharacteristic = service->createCharacteristic(
      WIFI_STATUS_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  wifiStatusCharacteristic->addDescriptor(new BLE2902());

  pairingCharacteristic = service->createCharacteristic(PAIRING_UUID, BLECharacteristic::PROPERTY_READ);
  preferences.begin("wifi", true);
  hasSavedNetwork = preferences.getString("ssid", "").length() > 0;
  preferences.end();
  updatePairing(millis());

  service->start();

  // The service UUID goes in the advertisement packet and the name in the scan
  // response; the app matches on either. Keep the advertisement small: it has
  // a 31-byte limit and the 128-bit UUID alone takes 18.
  BLEAdvertising *advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  // Advertise every 20-40 ms (units of 0.625 ms) so phones find the board quickly.
  advertising->setMinInterval(0x20);
  advertising->setMaxInterval(0x40);
  BLEDevice::startAdvertising();
  nextAdvertiseAt = millis() + ADVERTISE_CHECK_MS;

  // The app should connect to this address. Compare it with the one in the app log.
  Serial.printf("Advertising as %s at %s. Waiting for the app.\n", deviceName,
                BLEDevice::getAddress().toString().c_str());

  startCloudUpload();
  startSavedWifi();
}

// ---- Main loop -----------------------------------------------------------

void logBleEvents() {
  if (bleConnectCount != loggedConnectCount) {
    loggedConnectCount = bleConnectCount;
    Serial.printf("BLE link opened (total %u)\n", (unsigned)loggedConnectCount);
  }
  if (bleDisconnectCount != loggedDisconnectCount) {
    loggedDisconnectCount = bleDisconnectCount;
    // Common reasons: 0x08 timeout, 0x13 phone closed it, 0x3E link failed to start.
    Serial.printf("BLE link closed, reason 0x%02X (total %u)\n", (unsigned)bleDisconnectReason,
                  (unsigned)loggedDisconnectCount);
  }
}

void handleConnectionChanges(unsigned long now) {
  logBleEvents();
  if (deviceConnected && !wasConnected) {
    wasConnected = true;
    Serial.println("App connected");
  }

  if (!deviceConnected && wasConnected) {
    wasConnected = false;
    Serial.println("App disconnected");
  }

  // Counting links, instead of watching deviceConnected, also catches a link
  // that opened and closed between two passes of loop(): a failed connect
  // attempt from a phone.
  uint32_t openedLinks = bleConnectCount;
  uint32_t closedLinks = bleDisconnectCount;
  bool linkEvent = openedLinks != handledConnectCount || closedLinks != handledDisconnectCount;

  // Advertise again after every closed link.
  if (closedLinks != handledDisconnectCount) {
    nextAdvertiseAt = now + ADVERTISE_AFTER_DISCONNECT_MS;
  }
  handledConnectCount = openedLinks;
  handledDisconnectCount = closedLinks;
  if (linkEvent) pauseWifiSearchForPhone(now);

  // Signed difference handles millis() wrapping around.
  if (!deviceConnected && (long)(now - nextAdvertiseAt) >= 0) {
    nextAdvertiseAt = now + ADVERTISE_CHECK_MS;
    BLEDevice::startAdvertising();
  }
}

void readAndSendSensor(unsigned long now) {
  if (now - lastReadAt < READ_INTERVAL_MS) {
    return;
  }
  lastReadAt = now;

  // DHT sensors can fail a read; skip it rather than send bad data.
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();
  if (isnan(temperature) || isnan(humidity)) {
    Serial.println("DHT read failed, skipping this reading");
    return;
  }

  char payload[48];
  int length = snprintf(payload, sizeof(payload), "{\"t\":%.1f,\"h\":%.1f}", temperature, humidity);
  if (length <= 0 || length >= (int)sizeof(payload)) {
    Serial.println("Payload too long, skipping");
    return;
  }

  readingsCharacteristic->setValue((uint8_t *)payload, length);
  if (deviceConnected) {
    readingsCharacteristic->notify();
  }

  Serial.printf("T=%.1f C  H=%.1f %%  connected=%d\n", temperature, humidity, deviceConnected);
  queueCloudUpload(now, temperature, humidity);
}

void loop() {
  // Credentials first. startWifi() notes when the join started, and takes a
  // moment; a `now` read before it would be earlier than that start, and
  // updateWifi() would see a join that has already run out of time.
  handleWifiConfig();
  unsigned long now = millis();
  checkResetButton(now);
  updatePairing(now);
  handleConnectionChanges(now);
  updateWifi(now);
  updateStatusLeds(now);
  readAndSendSensor(now);
  // Nothing here needs to run more often, and a short sleep leaves the
  // processor to the radio tasks.
  delay(2);
}
