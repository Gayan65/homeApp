import { useRouter } from 'expo-router';
import { useState } from 'react';

import { startWifiSetup, validateWifiCredentials } from '../bluetooth/bleService';
import { utf8Bytes } from '../bluetooth/codec';
import { MAX_PASSWORD_LENGTH, MAX_SSID_BYTES, MIN_PASSWORD_LENGTH } from '../bluetooth/constants';
import { useTranslation } from '../i18n';
import { WifiCredentialsScreen } from '../screens/WifiCredentialsScreen';
import { selectSelectedDevice, useDeviceStore } from '../store/deviceStore';

/**
 * Wi-Fi route: "/wifi". Collects the network and password, starts the setup,
 * and moves to the sending screen. The password lives only in this
 * component's state and is never put in the store.
 */
export default function WifiRoute() {
  const router = useRouter();
  const { t } = useTranslation();

  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');

  const connected = useDeviceStore((s) => s.connection === 'connected');
  const deviceName = useDeviceStore((s) => selectSelectedDevice(s)?.name ?? 'ESP32');

  // Errors only once the user has typed something, so the empty form is not red.
  const ssidError =
    utf8Bytes(ssid).length > MAX_SSID_BYTES ? t('wifi.error.ssidLength') : undefined;
  const passwordError =
    password.length > 0 &&
    (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH)
      ? t('wifi.error.passwordLength')
      : undefined;

  const handleSend = () => {
    if (!connected || !validateWifiCredentials(ssid, password)) return;
    void startWifiSetup(ssid, password);
    router.push('/sending');
  };

  // Going back means choosing another device. The scan route drops this
  // connection when it comes back into view, whichever way the user went back.
  const handleBack = () => router.back();

  return (
    <WifiCredentialsScreen
      deviceName={deviceName}
      ssid={ssid}
      password={password}
      onSsidChange={setSsid}
      onPasswordChange={setPassword}
      connected={connected}
      canSend={validateWifiCredentials(ssid, password)}
      ssidError={ssidError}
      passwordError={passwordError}
      onSend={handleSend}
      onBack={handleBack}
    />
  );
}
