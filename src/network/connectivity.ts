/**
 * Whether the phone is without internet. No React Native imports, so it can be
 * run with Node.
 */

export type ConnectivityState = {
  /** There is an active network connection. */
  isConnected?: boolean;
  /** The internet answers on it. On iOS this is always the same as `isConnected`. */
  isInternetReachable?: boolean;
};

/**
 * True only when the system says so. A field that is missing means "not known",
 * and a warning on a guess would be worse than none.
 */
export function isOffline(state: ConnectivityState): boolean {
  return state.isConnected === false || state.isInternetReachable === false;
}
