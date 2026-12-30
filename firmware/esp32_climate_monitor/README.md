# ESP32 Climate Monitor firmware

BLE sensor node for the homeApp mobile app. Advertises as `ESP32-Climate-` and
the last four digits of its Bluetooth address (such as `ESP32-Climate-DF7D`), and sends temperature and humidity readings every 5 seconds.

## Hardware

- ESP32 development board
- DHT22 sensor: VCC to 3V3, GND to GND, DATA to pin 4
- 10k pull-up resistor between DATA and 3V3 (many breakout boards include one)
- Blue LED on pin 2, through a 220-330 ohm resistor to GND
- Green LED on pin 3, through a 220-330 ohm resistor to GND
- Push button between pin 5 and GND, no resistor (see "The button")

## LEDs

| State                        | Blue (pin 2) | Green (pin 3) |
| ---------------------------- | ------------ | ------------- |
| Waiting for the app          | Blinking     | Off           |
| App connected over Bluetooth | On           | Off           |
| Joined Wi-Fi                 | Off          | On            |
| Setup allowed by the button  | Blinks fast  | Unchanged     |
| Button held for 2 seconds    | On           | On            |

**Pin numbers:** on an Arduino Nano ESP32 with the default "By Arduino pin"
setting (Tools menu), 2, 3, 4 and 5 in the sketch mean the D2, D3, D4 and D5
labels on the board. If you switch to "By GPIO number", D2 is GPIO 5, D3 is
GPIO 6, D4 is GPIO 7 and D5 is GPIO 8, so change the pin constants to match.
On classic ESP32 boards the numbers are GPIO numbers, and GPIO 3 is the serial
RX pin, so use another pin for the green LED there.

## Wi-Fi setup over Bluetooth

The app writes `{"ssid":"...","password":"..."}`, encrypted, to the Wi-Fi config
characteristic. A board that already has a network accepts this only after a
short press of its button. The board joins the network, reports progress on the status
characteristic, and saves the network once it connects. After a reboot it
rejoins the saved network on its own. Sending new details replaces the saved
network.

Wi-Fi and Bluetooth share one radio. While the board searches for a network,
Bluetooth gets about half of the radio time. So when the saved network is out
of reach, the board searches for 10 seconds, then turns Wi-Fi off for 20
seconds, and repeats. It does not start a search while a phone is connected,
and it stops a running search as soon as a phone opens a link, also one that
fails at once, so the phone's next attempt finds a free radio.

## Sending readings to Supabase

While Wi-Fi is connected, the board stores one reading a minute as a row in a
Supabase table. It does this by itself, also when no phone is connected. The
first row is sent as soon as Wi-Fi connects.

Set it up once:

1. Create a project at supabase.com.
2. Open the project's SQL Editor, paste the contents of
   [`backend/supabase/schema.sql`](../../backend/supabase/schema.sql) and run
   it. This creates the `readings` table and lets the publishable key add rows,
   and read those of a board whose ID is known. For a project created before
   boards had an ID, run
   [`add_board_secret.sql`](../../backend/supabase/add_board_secret.sql) instead.
3. Copy `cloud_config.example.h` to `cloud_config.h` in this folder. Fill in
   the project URL (like `https://abcdefghijklmnop.supabase.co`) and the
   publishable key (Settings > API Keys, it starts with `sb_publishable_`).
   Never use a secret key: anyone who holds the board can read the key out.
4. Upload the sketch.

`cloud_config.h` is not committed to git. Without it, or with the two values
empty, the sketch works as before and prints `Cloud upload is off` with the
reason. The Arduino IDE only builds the files in the folder of the sketch it
has open, so open `esp32_climate_monitor.ino` from this folder (File > Open).
A sketch pasted into a new IDE window has no `cloud_config.h` beside it.

The serial monitor shows each upload:

- `Cloud upload stored: {...}`: the row is in the table. Look at it in the
  Table Editor of the Supabase dashboard.
- `Cloud upload refused, HTTP ...`: Supabase answered with an error, and the
  text after it says why. The usual causes are a wrong key, a table that was
  not created, or a typing mistake in the URL.
- `Cloud upload failed: ...`: the board did not reach Supabase. Check that the
  Wi-Fi network has internet access.

A failed upload is not repeated; the next reading goes a minute later. Each
row carries the board's secret ID as `device_id`, and the database
sets the time. To send more or less often, change `UPLOAD_INTERVAL_MS`: the
free plan holds 500 MB, which one row a minute does not fill for years.

## The button

| Press           | What happens                                                                 | Board ID |
| --------------- | ---------------------------------------------------------------------------- | -------- |
| Short press     | A phone may set the board up for 2 minutes. The blue LED blinks fast.        | Kept     |
| Hold 2 seconds  | Both LEDs come on. Let go: the board forgets the Wi-Fi network and restarts. | Kept     |
| Hold 10 seconds | As above, by itself, and the board also makes a new ID. For a new owner.     | **New**  |

A board without a saved network can always be set up, without a press. The
radio correction stored by `radio_check` is never touched.

The board cannot tell the app that it was reset: it only stops storing
readings. About 3 minutes after the last one, the app says that the board has
stopped sending and offers Start again.

## The board's ID

On its first start each board makes a random secret ID and keeps it through
restarts and uploads ("Erase All Flash" removes it). It sends the ID with every
reading, and the database shows a board's readings only to someone who knows
it. The app gets the ID during setup and remembers it. The sketch never prints
it, so a serial log is safe to share.

The Wi-Fi password and the ID are encrypted between phone and board
(`pairing_crypto.h`).

Wiring: one leg of the button to pin 5 (D5), the other to GND. A four-pin
button has two pairs of legs that are joined inside. Use two legs that are
diagonally opposite and it works whichever way round the button sits. If the
serial monitor prints `Reset button reads pressed since the start`, the two
wires are on joined legs: move one of them.

## Bluetooth advertising

The board stops advertising whenever a phone opens a link, also a link that
fails at once, and starts again 0.3 seconds after the link closes. The serial
monitor prints every link that opens and closes with the reason: `0x13` the
phone closed it, `0x08` it timed out, `0x3E` it never got established.

## The app finds the board only sometimes, or cannot connect

Upload `radio_check` from the folder next to this one, open the serial monitor
and wait about two minutes. It measures whether the board's radio is on
frequency and prints one of:

- `OK`: the radio is on frequency. Look at distance and at the phone.
- `OFF FREQUENCY, CORRECTED`: the board's crystal is out of tolerance. Such a
  board still sends, so phones see it, but it hears only a few of them: an
  iPhone may connect at once while an Android phone finds the board only now
  and then and never connects. The sketch has stored a correction on the
  board.
- `NOT ENOUGH TO JUDGE` or `UNCLEAR`: nothing was changed. Run it again where
  more Bluetooth devices are around.

Then upload this sketch again. It applies the stored correction every time it
starts and prints `Radio frequency corrected by ... kHz`. The correction stays
on the board through uploads, so run `radio_check` once for each new board.

To tell a board or phone problem from a problem in this sketch, upload
`ble_connect_test`. It has no sensor and no Wi-Fi, and applies the same
correction. It passes when the serial monitor prints `TEST: phone connected`;
the app then says the firmware is out of date, which is expected with that
sketch.

## Upload with arduino-cli (Linux)

1. Install arduino-cli: https://arduino.github.io/arduino-cli/
2. Install the ESP32 core and libraries:

   ```bash
   arduino-cli config init
   arduino-cli config add board_manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
   arduino-cli core update-index
   arduino-cli core install esp32:esp32
   arduino-cli lib install "DHT sensor library" "Adafruit Unified Sensor" "ArduinoJson"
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

   For an Arduino Nano ESP32, install the `arduino:esp32` core
   (`arduino-cli core install arduino:esp32`) and use
   `--fqbn arduino:esp32:nano_nora` instead. The sketch is written against
   that core's Bluetooth library.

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
