import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, Alert } from "react-native";
import { useIAP } from "react-native-iap";

const productIds = ["premium_lifetime"];
const subscriptionIds = ["premium_monthly", "premium_yearly"];

export default function UpgradeScreen({ theme }) {
  const {
    connected,
    products,
    subscriptions,
    getProducts,
    getSubscriptions,
    requestPurchase,
    requestSubscription,
  } = useIAP();

  React.useEffect(() => {
    if (connected) {
      getProducts({ skus: productIds });
      getSubscriptions({ skus: subscriptionIds });
    }
  }, [connected]);

  const buyLifetime = async () => {
    try {
      await requestPurchase({ sku: "premium_lifetime" });
    } catch (err) {
      Alert.alert("Purchase failed", err.message);
    }
  };

  const buySubscription = async (sku) => {
    try {
      await requestSubscription({ sku });
    } catch (err) {
      Alert.alert("Subscription failed", err.message);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Text style={[styles.title, { color: theme.text }]}>
        Upgrade to Premium
      </Text>

      <TouchableOpacity
        style={[styles.btn, { backgroundColor: theme.button }]}
        onPress={buyLifetime}
      >
        <Text style={{ color: theme.text }}>Buy Lifetime</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.btn, { backgroundColor: theme.quickBtn }]}
        onPress={() => buySubscription("premium_monthly")}
      >
        <Text style={{ color: theme.text }}>Monthly</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.btn, { backgroundColor: theme.quickBtn }]}
        onPress={() => buySubscription("premium_yearly")}
      >
        <Text style={{ color: theme.text }}>Yearly</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, justifyContent: "center" },
  title: { fontSize: 22, fontWeight: "bold", marginBottom: 30 },
  btn: {
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 15,
  },
});