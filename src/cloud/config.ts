/**
 * Where the app reads readings from: the Supabase project the boards upload
 * to. The two values come from .env.local (copy .env.example), which is not
 * committed to git.
 *
 * Expo only fills in `process.env.EXPO_PUBLIC_...` when it is written out in
 * full, with dot notation. Do not read these through a variable or by
 * destructuring.
 */

export type CloudConfig = {
  /** Project address without a trailing slash. */
  url: string;
  /** Publishable key. Never a secret key: everything in the app can be read out. */
  key: string;
};

/** Returns null when the address or the key is missing or the address is not https. */
export function getCloudConfig(): CloudConfig | null {
  const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const key = (process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '').trim();
  if (!/^https:\/\/[^/\s]+$/.test(url) || key.length === 0) return null;
  return { url, key };
}
