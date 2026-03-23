import { TestIds } from "react-native-google-mobile-ads";
import Constants from "expo-constants";

/**
 * Your real **Banner** ad unit from AdMob (this is NOT the app ID with `~`).
 *
 * AdMob console → Your app → Ad units → Add ad unit → **Banner**
 * It should look like: ca-app-pub-3202361570964642/xxxxxxxxxx
 *
 * If this stays empty AND app.json `extra.admobAndroidBannerUnitId` is empty,
 * the Google **demo** unit is used and the creative will always say **"Test ad"**.
 */
export const ANDROID_BANNER_AD_UNIT_ID = "ca-app-pub-3202361570964642/8364652970";

/** Google's demo adaptive banner — only for fallback; always labeled "Test ad". */
const DEMO_ADAPTIVE_BANNER = "ca-app-pub-3940256099942544/9214589741";

function getConfiguredProductionBannerId() {
  const fromExpo = Constants.expoConfig?.extra?.admobAndroidBannerUnitId;
  const fromExtra =
    typeof fromExpo === "string" && fromExpo.trim().length > 0
      ? fromExpo.trim()
      : "";
  const fromCode =
    typeof ANDROID_BANNER_AD_UNIT_ID === "string" &&
    ANDROID_BANNER_AD_UNIT_ID.trim().length > 0
      ? ANDROID_BANNER_AD_UNIT_ID.trim()
      : "";
  return fromExtra || fromCode;
}

/**
 * @returns {string} Banner unit ID for the current build.
 */
export function getAndroidBannerUnitId() {
  if (__DEV__) {
    return TestIds.ADAPTIVE_BANNER;
  }
  const productionId = getConfiguredProductionBannerId();
  if (productionId) {
    return productionId;
  }
  return DEMO_ADAPTIVE_BANNER;
}
