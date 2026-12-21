/*
 * Radio check: measures whether a board's Bluetooth radio is on frequency,
 * and stores a correction on the board when it is not.
 *
 * Why: the radio frequency comes from the board's 40 MHz crystal. Bluetooth LE
 * only works when both sides are close to the channel frequency, which needs
 * a crystal within about 50 ppm. A board with a crystal further off still
 * sends advertisements that phones can read, but it can read only a few of
 * the devices around it (2 of 25 on the board this was written for, whose
 * crystal runs about 90 ppm fast). So it works with one phone and not with
 * another: that board connected at once to an iPhone, while on an Android
 * phone beside it the board showed up in a scan only now and then and every
 * connect failed (status 133, radio reason 0x3E), with the minimal
 * ble_connect_test sketch as well. Wi-Fi on the same board keeps working,
 * because Wi-Fi receivers correct much larger errors.
 *
 * How: the sketch listens for Bluetooth advertisements from any devices
 * nearby (phones, TVs, headphones, ...) while it shifts its own radio
 * frequency step by step. A good board hears about as much with no shift as
 * with the best shift. A board that is off frequency hears next to nothing
 * with no shift and a lot around some other shift. That shift is the
 * correction. It is stored in the board's flash (namespace "radio", key
 * "trim_khz"), where it survives uploads, and esp32_climate_monitor and
 * ble_connect_test apply it every time they start. With the correction the
 * board above connects to the Android phone on the first or second attempt.
 *
 * Use: upload, open the Serial Monitor (115200) and wait about two minutes
 * for "CHECK: result". Then upload esp32_climate_monitor again. Run it where
 * a few Bluetooth devices are around; with too little to hear it says so and
 * changes nothing. Run it once for every new board.
 *
 * Blue LED (pin 2): blinks while measuring, on when done.
 */

#include <BLEAdvertisedDevice.h>
#include <BLEDevice.h>
#include <BLEScan.h>
#include <Preferences.h>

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

// Where the correction is stored. esp32_climate_monitor and ble_connect_test
// read the same namespace and key.
static const char *RADIO_NAMESPACE = "radio";
static const char *RADIO_TRIM_KEY = "trim_khz";

static const uint8_t BLUE_LED_PIN = 2;

// Shifts to try. 400 kHz is a crystal about 160 ppm off.
static const int16_t SWEEP_MIN_KHZ = -400;
static const int16_t SWEEP_MAX_KHZ = 400;
static const int16_t SWEEP_STEP_KHZ = 40;
static const int SWEEP_POINTS = (SWEEP_MAX_KHZ - SWEEP_MIN_KHZ) / SWEEP_STEP_KHZ + 1;
static const int NO_SHIFT_POINT = -SWEEP_MIN_KHZ / SWEEP_STEP_KHZ;
// Each shift is listened to twice (once going up, once going down), so slow
// changes in the traffic nearby do not tilt the result.
static const uint32_t LISTEN_SECONDS = 2;
// Fewer advertisements than this at the best shift is too little to judge.
static const uint32_t MIN_PACKETS_AT_BEST = 60;
// A radio this close to the right frequency needs no correction. Bluetooth
// allows about 120 kHz (50 ppm).
static const int ON_FREQUENCY_KHZ = 60;

volatile uint32_t packets = 0;
uint32_t heard[SWEEP_POINTS] = {0};
char result[320] = "CHECK: still measuring";

class Counter : public BLEAdvertisedDeviceCallbacks {
  void onResult(BLEAdvertisedDevice device) override { packets++; }
};

// Shifts the radio by a number of kHz. The resampler goes off again at once:
// with it on, the board still receives, but its replies (scan responses, and
// every packet of a connection) no longer reach a phone.
void shiftRadio(int16_t offsetKhz) {
  chip_v7_set_chan_offset(offsetKhz);
  phy_freq_correct(0, 0);
}

// Counts the advertisements heard in a number of seconds at one frequency shift.
uint32_t listenAt(int16_t offsetKhz, uint32_t seconds) {
  shiftRadio(offsetKhz);
  packets = 0;
  BLEDevice::getScan()->start(seconds, false);
  BLEDevice::getScan()->clearResults();
  digitalWrite(BLUE_LED_PIN, !digitalRead(BLUE_LED_PIN));
  return packets;
}

int16_t offsetOf(int point) {
  return SWEEP_MIN_KHZ + point * SWEEP_STEP_KHZ;
}

// Returns the correction stored on the board, 0 for none.
int16_t storedCorrection() {
  Preferences radio;
  radio.begin(RADIO_NAMESPACE, true);
  int16_t trimKhz = radio.getShort(RADIO_TRIM_KEY, 0);
  radio.end();
  return trimKhz;
}

// Stores a correction on the board, or removes it when it is 0.
void storeCorrection(int16_t trimKhz) {
  Preferences radio;
  radio.begin(RADIO_NAMESPACE, false);
  if (trimKhz == 0) {
    radio.remove(RADIO_TRIM_KEY);
  } else {
    radio.putShort(RADIO_TRIM_KEY, trimKhz);
  }
  radio.end();
}

void measure() {
  for (int point = 0; point < SWEEP_POINTS; point++) heard[point] = listenAt(offsetOf(point), LISTEN_SECONDS);
  for (int point = SWEEP_POINTS - 1; point >= 0; point--) heard[point] += listenAt(offsetOf(point), LISTEN_SECONDS);
  shiftRadio(0);

  uint32_t best = 0;
  for (int point = 0; point < SWEEP_POINTS; point++) best = max(best, heard[point]);

  Serial.println("CHECK: shift (kHz)  advertisements heard");
  for (int point = 0; point < SWEEP_POINTS; point++) {
    char bar[41];
    int length = best ? (int)(heard[point] * 40 / best) : 0;
    memset(bar, '#', length);
    bar[length] = '\0';
    Serial.printf("CHECK:   %5d  %5u  %s\n", offsetOf(point), (unsigned)heard[point], bar);
  }

  if (best < MIN_PACKETS_AT_BEST) {
    snprintf(result, sizeof(result),
             "CHECK: result: NOT ENOUGH TO JUDGE. Too little Bluetooth traffic nearby (best %u). "
             "Nothing was changed. Try another place.",
             (unsigned)best);
    return;
  }

  // Where the board hears well: the weighted centre of every shift that hears
  // at least half as much as the best one.
  double weighted = 0;
  double total = 0;
  for (int point = 0; point < SWEEP_POINTS; point++) {
    if (heard[point] * 2 < best) continue;
    weighted += (double)offsetOf(point) * heard[point];
    total += heard[point];
  }
  int centre = (int)lround(weighted / total);
  uint32_t unshifted = heard[NO_SHIFT_POINT];
  int16_t before = storedCorrection();

  if (abs(centre) < ON_FREQUENCY_KHZ) {
    if (before) storeCorrection(0);
    snprintf(result, sizeof(result),
             "CHECK: result: OK. The radio is on frequency (hears %u with no shift, %u at best, centre %d kHz). "
             "No correction is needed%s.",
             (unsigned)unshifted, (unsigned)best, centre, before ? "; the stored one was removed" : "");
    return;
  }

  // Listen once more with the correction, for as long as each shift got, and
  // keep it only when the board really hears better with it.
  int16_t trimKhz = (int16_t)(lround(centre / 4.0) * 4);
  uint32_t corrected = listenAt(trimKhz, 2 * LISTEN_SECONDS);
  shiftRadio(0);

  if (corrected < unshifted || corrected * 2 < best) {
    snprintf(result, sizeof(result),
             "CHECK: result: UNCLEAR. Hears %u with no shift, %u at best, but only %u with a shift of %d kHz. "
             "Nothing was changed. Run the check again.",
             (unsigned)unshifted, (unsigned)best, (unsigned)corrected, (int)trimKhz);
    return;
  }

  storeCorrection(trimKhz);
  snprintf(result, sizeof(result),
           "CHECK: result: OFF FREQUENCY, CORRECTED. Hears %u with no shift and %u with a shift of %d kHz. "
           "That correction is now stored on the board. Upload esp32_climate_monitor again: it applies the "
           "correction when it starts.",
           (unsigned)unshifted, (unsigned)corrected, (int)trimKhz);
}

void setup() {
  Serial.begin(115200);
  pinMode(BLUE_LED_PIN, OUTPUT);
  delay(3000);
  Serial.println("CHECK: radio check, takes about two minutes");

  if (!chip_v7_set_chan_offset || !phy_freq_correct) {
    snprintf(result, sizeof(result),
             "CHECK: result: CANNOT CHECK. This core's radio library has no frequency shift functions.");
    return;
  }

  BLEDevice::init("radio-check");
  BLEScan *scan = BLEDevice::getScan();
  // Passive scan, listening all the time, every packet counted.
  scan->setAdvertisedDeviceCallbacks(new Counter(), true);
  scan->setActiveScan(false);
  scan->setInterval(160);
  scan->setWindow(160);

  measure();
  digitalWrite(BLUE_LED_PIN, HIGH);
}

void loop() {
  // Repeated, so it is there whenever the Serial Monitor is opened.
  Serial.println(result);
  delay(5000);
}
