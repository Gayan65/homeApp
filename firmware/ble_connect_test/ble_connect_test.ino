/*
 * BLE connect test: the smallest sketch that the homeApp can connect to.
 *
 * Use it to tell a board or phone problem from a problem in the main sketch.
 * No sensor, no Wi-Fi, no extra settings: only the service the app looks for.
 * If this sketch fails in the same way as the main one, run the radio_check
 * sketch on the board, then upload this one again.
 *
 * The test passes when the Serial Monitor prints "TEST: phone connected".
 * The app then says the firmware is out of date, because this sketch has no
 * Wi-Fi characteristics; that message is expected here.
 *
 * Blue LED (pin 2): blinks while waiting, solid while a phone is connected.
 * Serial Monitor (115200): prints every connect and disconnect.
 */

#include <BLE2902.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <Preferences.h>

static const char *DEVICE_NAME = "ESP32-Climate-Test";
static const char *SERVICE_UUID = "b3f0a000-7c3e-4e5a-9d2b-1c6f8a4e0001";
static const char *READINGS_UUID = "b3f0a001-7c3e-4e5a-9d2b-1c6f8a4e0001";
static const uint8_t BLUE_LED_PIN = 2;

// Where the radio_check sketch stores this board's frequency correction, in
// kHz. The same namespace and key are in radio_check and esp32_climate_monitor.
static const char *RADIO_NAMESPACE = "radio";
static const char *RADIO_TRIM_KEY = "trim_khz";

// Internal functions of Espressif's radio library (libphy) for the ESP32-S3,
// not a documented API. Declared weak, so the sketch still builds on a core
// that does not have them.
extern "C" {
void chip_v7_set_chan_offset(int16_t offsetKhz) __attribute__((weak));
void phy_freq_correct(uint8_t enable, int16_t offsetKhz) __attribute__((weak));
}

volatile bool connected = false;
bool wasConnected = false;

class Callbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *server) override { connected = true; }
  void onDisconnect(BLEServer *server) override { connected = false; }
};

// Applies the frequency correction that radio_check stored for this board, if
// any, the same way esp32_climate_monitor does. Call after BLEDevice::init().
void applyRadioCorrection() {
  Preferences radio;
  radio.begin(RADIO_NAMESPACE, true);
  int16_t trimKhz = radio.getShort(RADIO_TRIM_KEY, 0);
  radio.end();
  if (trimKhz == 0 || !chip_v7_set_chan_offset || !phy_freq_correct) {
    Serial.println("TEST: no radio correction applied");
    return;
  }
  chip_v7_set_chan_offset(trimKhz);
  // Shift only: the resampler that comes with it breaks Bluetooth replies.
  phy_freq_correct(0, 0);
  Serial.printf("TEST: radio frequency corrected by %d kHz\n", (int)trimKhz);
}

void setup() {
  Serial.begin(115200);
  // Give the Serial Monitor up to 3 seconds to open the port, so the lines
  // below are not lost on boards whose serial port is the USB port itself.
  while (!Serial && millis() < 3000) delay(10);
  delay(500);
  pinMode(BLUE_LED_PIN, OUTPUT);

  BLEDevice::init(DEVICE_NAME);
  applyRadioCorrection();
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new Callbacks());

  BLEService *service = server->createService(SERVICE_UUID);
  BLECharacteristic *readings = service->createCharacteristic(
      READINGS_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  readings->addDescriptor(new BLE2902());
  readings->setValue("{\"t\":21.0,\"h\":50.0}");
  service->start();

  BLEAdvertising *advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  BLEDevice::startAdvertising();

  Serial.printf("TEST: advertising as %s at %s\n", DEVICE_NAME,
                BLEDevice::getAddress().toString().c_str());
}

void loop() {
  if (connected && !wasConnected) {
    wasConnected = true;
    Serial.println("TEST: phone connected");
  }
  if (!connected && wasConnected) {
    wasConnected = false;
    Serial.println("TEST: phone disconnected, advertising again");
    delay(500);
    BLEDevice::startAdvertising();
  }
  digitalWrite(BLUE_LED_PIN, connected || (millis() / 500) % 2 ? HIGH : LOW);
  delay(20);
}
