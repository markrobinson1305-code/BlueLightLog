import React from "react";
import { View, StyleSheet } from "react-native";
import { BannerAd, BannerAdSize } from "react-native-google-mobile-ads";
import { getAndroidBannerUnitId } from "../config/ads";

/**
 * Anchored adaptive banner below the tab bar.
 * Uses standard (non-large) anchored adaptive — shorter than LARGE_ANCHORED_ADAPTIVE_BANNER.
 */
export default function AdBanner({ theme }) {
  const borderColor = theme?.inputBorder ?? "#ddd";
  const bg = theme?.background ?? "#F4F9FD";

  return (
    <View style={[styles.wrap, { borderTopColor: borderColor, backgroundColor: bg }]}>
      <BannerAd
        unitId={getAndroidBannerUnitId()}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
});
