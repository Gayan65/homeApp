# ESP32 Climate Monitor firmware

BLE sensor node for the homeApp mobile app. Advertises as `ESP32-Climate-01`
and sends temperature and humidity readings every 5 seconds.

## Hardware

- ESP32 development board
- DHT22 sensor: VCC to 3V3, GND to GND, DATA to GPIO 4
- 10k pull-up resistor between DATA and 3V3 (many breakout boards include one)

## Upload with arduino-cli (Linux)

1. Install arduino-cli: https://arduino.github.io/arduino-cli/
2. Install the ESP32 core and libraries:

   ```bash
   arduino-cli config init
   arduino-cli config add board_manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
   arduino-cli core update-index
   arduino-cli core install esp32:esp32
   arduino-cli lib install "DHT sensor library" "Adafruit Unified Sensor"
   ```

3. Connect the board over USB and find its port:

   ```bash
   arduino-cli board list
   ```

   On Linux, your user needs access to the serial port. Add yourself to
   `dialout` once, then log out and back in:

   ```bash
   sudo usermod -aG dialout "$USER"
   ```

4. Compile and upload (replace `/dev/ttyUSB0` with your port):

   ```bash
   cd firmware/esp32_climate_monitor
   arduino-cli compile --fqbn esp32:esp32:esp32 .
   arduino-cli upload -p /dev/ttyUSB0 --fqbn esp32:esp32:esp32 .
   ```

5. Open the serial monitor at 115200 baud to check the output:

   ```bash
   arduino-cli monitor -p /dev/ttyUSB0 -c baudrate=115200
   ```

   You should see `Advertising. Waiting for the app.`, then a reading every 5 seconds.

## Arduino IDE

Install the "esp32 by Espressif" board package, install the "DHT sensor library"
(which asks to install "Adafruit Unified Sensor"), select your ESP32 board and
port, then click Upload.

## Changing the UUIDs or name

The service and characteristic UUIDs must match `src/bluetooth/constants.ts`
in the app. Change both files together.
