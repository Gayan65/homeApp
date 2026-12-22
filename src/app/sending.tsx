import { Stack, useRouter } from 'expo-router';

import { cancelWifiSetup, disconnect } from '../bluetooth/bleService';
import { expectBoard } from '../cloud/cloudService';
import { useTranslation } from '../i18n';
import {
  SendingCredentialsScreen,
  type SendingStatus,
  type SendingStep,
} from '../screens/SendingCredentialsScreen';
import {
  selectSelectedDevice,
  useDeviceStore,
  type SetupPhase,
  type WifiSetup,
} from '../store/deviceStore';

/** Ring progress for each step while it is running. */
const STEP_PROGRESS: Record<SendingStep, number> = {
  bluetooth: 0.1,
  sending: 0.3,
  joining: 0.6,
  receiving: 0.85,
};

/** Maps the store's setup phase to what the screen shows. */
function toScreenState(setup: WifiSetup): { step: SendingStep; status: SendingStatus } {
  const phaseToStep: Record<Exclude<SetupPhase, 'done' | 'failed'>, SendingStep> = {
    idle: 'sending',
    sending: 'sending',
    joining: 'joining',
    receiving: 'receiving',
  };

  switch (setup.phase) {
    case 'done':
      return { step: 'receiving', status: 'done' };
    case 'failed':
      return { step: phaseToStep[setup.failedAt ?? 'sending'], status: 'failed' };
    default:
      return { step: phaseToStep[setup.phase], status: 'in_progress' };
  }
}

/**
 * Sending route: "/sending". Shows the Wi-Fi setup as it runs. The setup
 * itself lives in the BLE service, so it keeps going even while this screen
 * re-renders.
 */
export default function SendingRoute() {
  const router = useRouter();
  const { t } = useTranslation();

  const setup = useDeviceStore((s) => s.setup);
  const deviceName = useDeviceStore((s) => selectSelectedDevice(s)?.name ?? 'ESP32');

  const ssid = setup.ssid ?? '';
  const { step, status } = toScreenState(setup);
  const errorMessage = setup.failure ? t(`sending.error.${setup.failure}`, { ssid }) : undefined;

  // Back to the Wi-Fi screen, which still has the details filled in.
  const backToWifi = () => {
    cancelWifiSetup();
    router.back();
  };

  // Bluetooth was only needed for the setup. A board that stays linked does
  // not advertise, so no phone (this one included) would find it in a scan.
  //
  // Then on to the dashboard, with the start screen under it for the back
  // button. The board stores its first reading a few seconds after it joins
  // Wi-Fi, which may be after this tap, so the dashboard is told to wait for it.
  const finish = () => {
    void disconnect();
    expectBoard();
    router.dismissTo('/');
    router.push('/dashboard');
  };

  return (
    <>
      {/* No swipe-back while a setup runs; Cancel is the way out. */}
      <Stack.Screen options={{ gestureEnabled: status !== 'in_progress' }} />
      <SendingCredentialsScreen
        deviceName={deviceName}
        ssid={ssid}
        currentStep={step}
        status={status}
        progress={STEP_PROGRESS[step]}
        errorMessage={errorMessage}
        onCancel={backToWifi}
        onRetry={backToWifi}
        onDone={finish}
      />
    </>
  );
}
