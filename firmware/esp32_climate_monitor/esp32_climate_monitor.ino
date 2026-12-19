/*
 * ESP32 Climate Monitor: BLE sensor node for the homeApp mobile app.
 *
 * Advertises as "ESP32-Climate-01", reads a DHT22 every 5 seconds, and sends
 * each valid reading as a notification: {"t":24.6,"h":48.0}.
 *
 * Wiring (DHT22): VCC -> 3V3, GND -> GND, DATA -> GPIO 4, with a 10k pull-up
 * between DATA and 3V3 (many DHT22 breakout boards already include one).
 *
 * The UUIDs must match src/bluetooth/constants.ts in the app.
 */

#include <BLE2902.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <DHT.h>

// ---- Configuration -------------------------------------------------------

static const char *DEVICE_NAME = "ESP32-Climate-01";
static const char *SERVICE_UUID = "b3f0a000-7c3e-4e5a-9d2b-1c6f8a4e0001";
static const char *READINGS_UUID = "b3f0a001-7c3e-4e5a-9d2b-1c6f8a4e0001";

static const uint8_t DHT_PIN = 4;
static const uint8_t DHT_TYPE = DHT22;
static const unsigned long READ_INTERVAL_MS = 5000;

// ---- State ---------------------------------------------------------------

DHT dht(DHT_PIN, DHT_TYPE);
BLECharacteristic *readingsCharacteristic = nullptr;
volatile bool deviceConnected = false;
bool wasConnected = false;
unsigned long lastReadAt = 0;
unsigned long lastAdvertiseCheckAt = 0;

// Re-arm advertising this often while no app is connected, in case the stack dropped it.
static const unsigned long ADVERTISE_CHECK_MS = 30000;

// ---- BLE callbacks -------------------------------------------------------

// Callbacks run on the BLE task: only set flags here, and act on them in loop().
class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *server) override { deviceConnected = true; }

  void onDisconnect(BLEServer *server) override { deviceConnected = false; }
};

// ---- Setup ---------------------------------------------------------------

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("Starting ESP32 Climate Monitor");

  dht.begin();

  BLEDevice::init(DEVICE_NAME);

  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());

  BLEService *service = server->createService(SERVICE_UUID);

  readingsCharacteristic = service->createCharacteristic(
      READINGS_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  readingsCharacteristic->addDescriptor(new BLE2902());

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

  Serial.println("Advertising. Waiting for the app.");
}

// ---- Main loop -----------------------------------------------------------

void handleConnectionChanges(unsigned long now) {
  if (deviceConnected && !wasConnected) {
    wasConnected = true;
    Serial.println("App connected");
  }

  if (!deviceConnected && wasConnected) {
    wasConnected = false;
    // Give the stack a moment to finish the disconnect before advertising again.
    delay(500);
    BLEDevice::startAdvertising();
    lastAdvertiseCheckAt = now;
    Serial.println("App disconnected, advertising again");
  }

  // Self-heal: starting advertising while already advertising is harmless.
  if (!deviceConnected && now - lastAdvertiseCheckAt >= ADVERTISE_CHECK_MS) {
    lastAdvertiseCheckAt = now;
    BLEDevice::startAdvertising();
  }
}

void loop() {
  unsigned long now = millis();
  handleConnectionChanges(now);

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
}
