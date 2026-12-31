import * as native from '../../lib/platform';

export { APP_DISPLAY_NAME, isMobileConnectionType } from '../../lib/platform';

// Only the desktop prototype aliases this module. Resizing the desktop
// never selects a device. Each embedded app resolves its own constants once.
const frame = window.frameElement;
export const device = frame?.tagName === 'IFRAME' && window.parent === window.top
  ? frame.getAttribute('data-lazy-device') : undefined;
export const IS_ANDROID = device ? device === 'android' : native.IS_ANDROID;
export const IS_IOS = device ? device === 'ios' : native.IS_IOS;
export const IS_MOBILE = IS_ANDROID || IS_IOS;
export const IS_DESKTOP = !IS_MOBILE;
export const IS_SSH_BACKGROUND_MODE_SUPPORTED = IS_DESKTOP || IS_ANDROID;
