export const APP_DISPLAY_NAME = import.meta.env.MODE === "prototype" ? "LazyTerm Prototype" : "LazyTerm";

export const IS_ANDROID = typeof navigator !== "undefined"
  && /\bAndroid\b/i.test(navigator.userAgent);

export const IS_IOS = typeof navigator !== "undefined"
  && (/\b(iPad|iPhone|iPod)\b/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export const IS_MOBILE = IS_ANDROID || IS_IOS;
export const IS_DESKTOP = !IS_MOBILE;

export const IS_SSH_BACKGROUND_MODE_SUPPORTED = IS_DESKTOP || IS_ANDROID;

export function isMobileConnectionType(type: string): boolean {
  return type === "ssh";
}
