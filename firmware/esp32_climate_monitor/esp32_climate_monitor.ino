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
unsigned long lastReadAt = 0;

// ---- BLE callbacks -------------------------------------------------------

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *server) override {
    deviceConnected = true;
    Serial.println("App connected");
  }

  void onDisconnect(BLEServer *server) override {
    deviceConnected = false;
    Serial.println("App disconnected, advertising again");
    // Advertising stops when a client connects, so restart it so the app can reconnect.
    BLEDevice::startAdvertising();
  }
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

  // The service UUID goes in the advertisement so the app's filtered scan finds us.
  // The name goes in the scan response.
  BLEAdvertising *advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  advertising->setMinPreferred(0x06);
  advertising->setMinPreferred(0x12);
  BLEDevice::startAdvertising();

  Serial.println("Advertising. Waiting for the app.");
}

// ---- Main loop -----------------------------------------------------------

void loop() {
  unsigned long now = millis();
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
