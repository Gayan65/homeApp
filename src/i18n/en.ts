/**
 * English translation keys:
 */
export const en = {
  'app.welcome': 'Welcome to HomeApp',
  'start.title': 'Climate Monitor',
  'start.subtitle': 'Connect your ESP32 and see live temperature and humidity from anywhere.',
  'start.action': 'Start',
  'start.hint': 'Make sure your ESP32 is powered on and Bluetooth is turned on.',
  'scan.title': 'Find your device',
  'scan.subtitle': 'Looking for nearby ESP32 devices over Bluetooth.',
  'scan.status.scanning': 'Scanning... {{count}} devices found',
  'scan.status.found': '{{count}} devices found',
  'scan.status.foundOne': '1 device found',
  'scan.nearby': 'Nearby devices',
  'scan.connect': 'Connect',
  'scan.again': 'Scan again',
  'field.showPassword': 'Show password',
  'field.hidePassword': 'Hide password',
  'scan.signal': 'Signal {{rssi}} dBm',
  'scan.error.bluetooth_off': 'Turn on Bluetooth to scan for your device.',
  'scan.error.location_off': 'Turn on Location to scan for Bluetooth devices.',
  'scan.error.permission_denied': 'Allow Bluetooth permission to scan for your device.',
  'scan.error.scan_failed': 'Scan failed. Try again.',
  'scan.error.connect_failed': 'Could not connect. Move closer and try again.',
} as const;
