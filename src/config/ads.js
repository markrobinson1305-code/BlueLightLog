import { TestIds } from "react-native-google-mobile-ads";

/**
 * Android banner ad unit (AdMob → your app → Ad units → Banner).
 * Replace the default with your real unit ID before Play Store release;
 * until then, Google’s sample adaptive banner ID is used so the slot loads.
 */
export const ANDROID_BANNER_AD_UNIT_ID =
  "ca-app-pub-3940256099942544/9214589741";

/**
 * @returns {string} Banner unit ID for the current build.
 */
export function getAndroidBannerUnitId() {
  if (__DEV__) return TestIds.ADAPTIVE_BANNER;
  return ANDROID_BANNER_AD_UNIT_ID;
}
