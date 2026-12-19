import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Asks for the Bluetooth permissions Android needs before scanning.
 * iOS asks on first use through the Info.plist text set in app.json.
 * Android 12 (API 31) and later use the BLUETOOTH_* permissions; older
 * versions need location for BLE scans.
 */
export async function requestBluetoothPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;

  const apiLevel = Number(Platform.Version);
  const permissions =
    apiLevel >= 31
      ? [
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        ]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];

  const results = await PermissionsAndroid.requestMultiple(permissions);
  return permissions.every((p) => results[p] === PermissionsAndroid.RESULTS.GRANTED);
}
