import { createContext } from 'react';

/**
 * A warning that belongs to the whole app, such as that the phone has no
 * internet. The root layout sets it and ScreenLayout shows it, so no screen or
 * route has to pass it on.
 */
export const NoticeContext = createContext<string | undefined>(undefined);
