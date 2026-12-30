# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

Two programs that must stay in step:

- **The app** (`src/`): Expo SDK 58, React Native 0.88, Expo Router, TypeScript. It finds an ESP32 climate sensor over Bluetooth LE and gives it Wi-Fi credentials, and it shows the readings that the board stored in Supabase.
- **The firmware** (`firmware/esp32_climate_monitor/`): an Arduino sketch for an Arduino Nano ESP32 (ESP32-S3) with a DHT22 sensor.

`backend/supabase/schema.sql` defines the Supabase table that the board uploads readings to and the app reads from; there is no server code. A change to the table's access rules also goes in a small file of its own (such as `add_board_secret.sql`) for projects that already exist, because nobody but the project's owner can run SQL there. Two more sketches are for fault finding. `firmware/ble_connect_test/` is the smallest sketch the app can connect to, for telling a board or phone problem from a problem in the main sketch; its pass mark is "phone connected" on the serial port, and the app then reports `firmware_outdated` because the sketch has no Wi-Fi characteristics. `firmware/radio_check/` measures whether a board's Bluetooth radio is on frequency and stores a correction on the board when it is not.

## Commands

The project uses npm (`package-lock.json`).

```bash
npm run android      # expo run:android: build and install the native app
npm start            # dev server for an app that is already installed
npm test             # lint + typecheck + prettier check; this is the whole test suite
npm run lint
npm run typecheck
npm run format       # prettier --write .
```

- There is no unit test runner. `npm test` is what the pre-commit hook runs (after `lint-staged`), so a commit fails if any of the three checks fail.
- Expo Go cannot run this app: `react-native-ble-plx` is a native module. Use a native build on a real phone. Emulators have no Bluetooth radio.
- `android/` is generated and git-ignored. `expo run:android` does not regenerate an existing folder, so after changing plugins or permissions in `app.json`, run `npx expo prebuild --platform android` first.

Firmware (the board is an Arduino Nano ESP32, FQBN `arduino:esp32:nano_nora`):

```bash
arduino-cli compile --fqbn arduino:esp32:nano_nora firmware/esp32_climate_monitor
arduino-cli upload -p <port> --fqbn arduino:esp32:nano_nora firmware/esp32_climate_monitor
arduino-cli monitor -p <port> -c baudrate=115200
```

The `arduino:esp32` core is based on arduino-esp32 2.0.x (ESP-IDF 4.4, Bluedroid, BLE library 2.0.0). Its BLE API differs from the Espressif `esp32:esp32` 3.x and 4.x cores (callback signatures, no automatic advertising after a disconnect). Check the installed core's headers before using a BLE or Wi-Fi call; do not write firmware from memory of the newer API. The firmware README covers wiring, LEDs and other boards.

## App architecture

Screen flow: `/` (start) → `/scan` → `/wifi` → `/sending` → `/dashboard`, with `/` kept under the dashboard for its back button.

The start screen offers one thing at a time, decided by `boardState()` in `src/cloud/presence.ts`:

| Board state | Meaning                                                        | Start screen                      |
| ----------- | -------------------------------------------------------------- | --------------------------------- |
| `none`      | no board set up on this phone, or no reading of it             | Start                             |
| `live`      | newest reading is at most 3 minutes old                        | View readings                     |
| `expected`  | set up a moment ago, first reading not there yet (up to 3 min) | View readings                     |
| `silent`    | has readings, none lately: off, out of Wi-Fi, or reset         | error text and Start              |
| `unknown`   | the backend could not be asked                                 | the reason and Start              |
| `checking`  | no answer yet since the screen came into view                  | a waiting button, Start after 3 s |

The phone stores one thing between launches: the ID and name of the board it was set up with (`src/cloud/savedBoard.ts`, secure storage; one phone, one board). Whether that board is sending is read from the backend every time. A board reset with its button cannot tell the app; it just stops uploading, and the app reports it once the newest reading is older than `LIVE_WINDOW_MS`. "Done" on the sending screen calls `expectBoard()` and opens the dashboard, which waits for the first reading (asking every 5 seconds). The dashboard never navigates away by itself: for a `silent` board it keeps the old readings and shows the error above them.

Three layers, each with one job:

- **Routes** (`src/app/*.tsx`) are thin. They read the store, call a service, and render one screen. Only route files live in `src/app/`.
- **Screens** (`src/screens/`) and **components** (`src/components/`) are presentational. They get everything through props and never import the store or a service.
- **BLE service** (`src/bluetooth/bleService.ts`) is the only module that imports `react-native-ble-plx`. It holds module-level state (one radio, one connection) and writes results to the store.
- **Cloud service** (`src/cloud/`) is the only code that talks to Supabase, with plain `fetch` and no client library. `cloudService.ts` loads readings while the start screen or the dashboard is in front and the app is open (once a minute, on "Refresh now" or pull to refresh, and again when the app returns from the background) and writes them to the store; both routes do this through the `useBoardWatch()` hook. `watchReadings()` returns its own stop function, and a stop from an older watcher does nothing, so the order in which two screens swap does not matter. It clears `checkedAt`, because old readings say nothing until the backend has answered again. Ages of readings are measured against the backend's clock (the `Date` header of its answers, kept as `clockOffsetMs`), so a phone with a wrong clock does not make a board look silent. Every start, stop and load bumps a session counter, as in the BLE service, so a late answer is dropped. `readingsApi.ts` never throws: each failure is a `CloudErrorCode`, and a failed load keeps the readings of the last good one. The app asks only for the saved board's readings, through the database function `board_readings()`. The first load fetches that board's last 24 hours in pages of 500, because Supabase caps the rows of one answer; later loads fetch only rows with a higher `id` than the newest one held. `presence.ts` (board state), `history.ts` (chart lines, scales, min/avg/max), `comfort.ts` (comfort ranges and bar scales), `parseReadings.ts` and `src/components/chartPath.ts` have no React Native imports, so they can be run with Node. Temperature and humidity are two charts, each with its own scale and its values at the side (`roundScale` picks round numbers). Do not put both in one chart: they have different units, and one chart would need two scales.

The app's Supabase address and publishable key come from `.env.local` (git-ignored; copy `.env.example`) as `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY`. Expo only fills these in where `process.env.EXPO_PUBLIC_...` is written out in full, which is done in `src/cloud/config.ts` and nowhere else. They are the same two values as in the firmware's `cloud_config.h`.

**The board's ID is a secret.** Each board makes 16 random bytes on its first start (Preferences namespace `board`, key `id`) and sends them as `device_id`. The publishable key is public, so the database gives it no `select` on the table: `board_readings(board_id, ...)` (security definer) answers only for a known ID of at least 32 characters. Never show or log the ID, on the phone or on the serial port, and do not give `anon` a select policy again.

**No internet.** `useNetworkWatch()` (root layout, `src/network/`) keeps `offline` in the store from `expo-network`; Wi-Fi and mobile data both count. The warning is shown by `ScreenLayout`, which gets it from `NoticeContext`, so screens and routes do not pass it on. A loss counts only after 2.5 s, because a switch of networks reports a short gap. `boardState()` takes `offline` and answers `unknown` instead of `silent` or `none`, and coming back online reloads at once. Offline never blocks a request or the Bluetooth setup, which needs no internet.

State is one Zustand store (`src/store/deviceStore.ts`). It is not persisted and never holds the Wi-Fi password; the password lives in the Wi-Fi route's component state and is passed straight to `startWifiSetup`.

Errors are codes, not messages. `BleErrorCode`, `SetupFailure` and `CloudErrorCode` in the store are mapped to text with `t('scan.error.<code>')`, `t('sending.error.<failure>')` and `t('dashboard.error.<code>')`. Adding a code without adding its key to `src/i18n/en.ts` fails the typecheck. All user-facing text goes through `useTranslation()`; colors, spacing and type come from `src/theme/`.

## The contract with the firmware

These pairs must change together:

| App                                                   | Firmware                                |
| ----------------------------------------------------- | --------------------------------------- |
| UUIDs and `DEVICE_NAME_PREFIX` in `constants.ts`      | `SERVICE_UUID`, `*_UUID`, `DEVICE_NAME` |
| `wifiStatus.ts` states and failure reasons            | `publishWifiStatus()` calls             |
| `readings.ts` (`{"t":24.6,"h":48.0}`)                 | `readAndSendSensor()`                   |
| `pairing.ts`                                          | `pairing_crypto.h`, `publishPairing()`  |
| Credential limits in `constants.ts`, `BLE_MTU`        | `CRED_*` constants, `BLE_MTU_BYTES`     |
| `REQUIRED_CHARACTERISTICS` (else `firmware_outdated`) | characteristics created in `setup()`    |
| Column names in `src/cloud/parseReadings.ts`          | `uploadReading()`, and `schema.sql`     |

All values travel as JSON text, except the encrypted credentials, which are bytes. The library exchanges base64, which `codec.ts` and `readings.ts` convert by hand.

## Bluetooth: things that are easy to break

`bleService.ts` is long because each part answers a failure seen on real phones. Keep these properties when changing it.

- **Session counters.** Scan, connect and Wi-Fi setup each have a counter that is bumped on every start and stop. Async code checks it after every `await` and stops if it changed. New async steps need the same check.
- **One way to scan.** The library does not stop a running scan when another starts; the old scan and its listener leak. Every scan goes through `beginNativeScan` and `endNativeScan`, which use a token so a stale timer cannot stop a newer scan.
- **Android's scan limit.** Android accepts 5 scan starts per 30 seconds for an app and drops the sixth without an error. Starts are counted (`androidScanStarts`); a scan that would exceed the limit waits and shows `scan_throttled`. A scan that hears nothing at all for a few seconds is assumed to be dropped and is restarted once. Do not add code that starts scans freely.
- **No native UUID filter.** Budget Android phones have no filter hardware and drop filtered results, and the board's name arrives in the scan response without the UUID. Results are filtered in `isOurDevice`.
- **Connect retries.** On Android most failures are a link that starts and dies within a second: GATT status 133, radio reason 0x3E ("connection failed to be established"). `establish()` makes several cheap direct attempts, waits for the board to advertise when it has not been heard recently, and ends with one background (`autoConnect`) attempt. iOS retries inside the system, so it needs less.
- **Sparse sightings mean the board is deaf, not quiet.** Android holds a connectable advertisement back until the board's scan response arrives, so the app only sees a board that hears the phone's scan requests. A board that is close by but reported seconds apart, where every connect ends in 133 / 0x3E and the board's serial port never prints "BLE link opened", is not receiving. No retry logic in the app fixes that, and `ble_connect_test` fails the same way. The Nano ESP32 used in development has exactly this fault: its crystal runs about 90 ppm fast, which puts the radio some 200 kHz off channel. Such a board is not dead for every phone: this one connected at once to an iPhone (nRF Connect) while the Android test phone beside it never could, so "works on iPhone" does not clear a board. The repair is in the firmware: `firmware/radio_check` measures the error in two minutes and stores a correction on the board (see "Radio correction" below).
- **Stale service list.** Android caches a board's services. After a firmware upload the first discovery can return the old list, so `connectOnce` reconnects once with `refreshGatt` before reporting `firmware_outdated`.
- **Cut-off notifications.** A notification carries at most MTU − 3 bytes. Status messages are longer than the default 20, so `monitorJson` reads the characteristic when a notification does not parse.
- **A linked board is invisible.** A board with an open link does not advertise, so no phone can find it. The link lives only as long as the setup: the scan route drops it whenever it comes into view, leaving that route mid-connect cancels the connect, and Done on the sending screen disconnects.

In the firmware, the same radio serves Wi-Fi and Bluetooth. While Wi-Fi searches for a network, Bluetooth gets about half of the radio time (measured: the board hears half as many packets). That is why a saved network that is out of reach is retried in short windows with Wi-Fi off in between, never while a phone is connected, and why any link that opens or closes pauses the search (`pauseWifiSearchForPhone`). BLE callbacks run on the Bluetooth task and only set flags; `loop()` does the work. Advertising is restarted from `loop()` after every closed link, counted by `bleDisconnectCount`. `loop()` handles new credentials before it reads the clock: `startWifi()` notes when the join started, and a `now` read earlier than that made every join from the app fail at once with `timeout`. A push button on pin 5 does three things: a short press allows setup for 2 minutes, 2 seconds starts over (`startOver(false)`, on release), and 10 seconds also makes a new board ID (`startOver(true)`). Starting over clears the `wifi` Preferences namespace and the Wi-Fi driver's own copy of the network, closes the link and restarts. It must leave the `radio` namespace alone. The button only counts after it has read released once, so a button wired across two joined legs cannot wipe the board on every start.

**Radio correction.** `radio_check` stores a per-board frequency correction in flash (Preferences namespace `radio`, key `trim_khz`, in kHz; the same two names are in all three sketches, and the value survives uploads). `applyRadioCorrection()` in the main and test sketches applies it after `BLEDevice::init()` with two internal functions of Espressif's radio library: `chip_v7_set_chan_offset(trim)` moves every channel of the radio and also switches on a resampler meant for Wi-Fi, and `phy_freq_correct(0, 0)` switches that resampler off again. Keep both calls, in that order. With the resampler on, the board receives but its replies no longer reach a phone: the test phone found nothing in 45 seconds, against a connect within two seconds with it off. Nothing else in the SDK calls these functions, so the correction lasts until the next reset. On the development board the correction is −168 kHz, and any value from −60 to −300 connects; without it the Android phone never connected.

**Cloud upload.** While Wi-Fi is connected the board stores one reading a minute as a row in a Supabase table: an HTTPS POST to `<SUPABASE_URL>/rest/v1/readings` with the publishable key, checked against the root certificates built into the core (`_binary_x509_crt_bundle_start`). The address and key come from `cloud_config.h`, which is git-ignored (copy `cloud_config.example.h`); without it the upload code is compiled out and the sketch says `Cloud upload is off`. The request runs on its own task (`cloudTask`), fed from `loop()` through a one-slot queue, because it blocks for a second or more and `loop()` must keep serving the phone, the LEDs and the button. The column names in `uploadReading()` must match `backend/supabase/schema.sql`. The key may only insert (row level security), so the request asks for no row back (`Prefer: return=minimal`); the app reads the rows with the same key, which the table's select policy allows.

**Setup and encryption.** A board with a saved network accepts credentials, and hands out its ID, only while `pairingAllowed()`: within 2 minutes of a short press, or on a link that was opened in that time. The app reads this right after connecting (`pairing_closed`). The credentials and the ID are encrypted with one-time keys (X25519, SHA-256, AES-256-GCM) in `pairing.ts` and `pairing_crypto.h`. The system's Bluetooth pairing is left out on purpose: its stored keys go stale when the board or phone is reset, and Android then fails to connect. A setup is `done` when a reading has arrived and the ID is stored on the phone. `pairing_crypto.h` has no Arduino code and `pairing.ts` no React Native imports, so the two can be tested against each other on a computer (mbedtls 2.28).

## Debugging Bluetooth on a phone

- Dev builds log each scan and connect step with the prefix `[ble]` (Metro console, or `adb logcat -s ReactNativeJS`).
- Every scan ends with `scan stopped: N packets, M from our boards`. A board on the table that hears the phone accounts for hundreds of packets in a 60 second scan. A handful, together with `was silent for … ms` lines, means the board is not hearing the phone's scan requests: check the distance, then run `firmware/radio_check` on the board.
- `adb shell dumpsys bluetooth_manager` shows, for the app's package, how many scans it started and how many results each got, and a "Connection Events" list with the radio's disconnect reason (62 is 0x3E, the link was never established; 8 is a timeout; 22 is the phone closing the link; 19 is the board closing it).
- The firmware prints every link that opens and closes, with the reason, on the serial port at 115200 baud. A failed attempt that never prints "BLE link opened" did not reach the board.
