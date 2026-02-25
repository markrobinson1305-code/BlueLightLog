import AsyncStorage from "@react-native-async-storage/async-storage";
import * as LocalAuthentication from "expo-local-authentication";

export const loadUserSettings = async () => {
  const name = await AsyncStorage.getItem("userName");
  const bio = await AsyncStorage.getItem("biometricEnabled");

  return {
    userName: name || "",
    biometricEnabled: bio === "true",
  };
};

export const authenticateUser = async () => {
  const res = await LocalAuthentication.authenticateAsync({
    promptMessage: "Unlock Blue Light Duty Log",
  });

  return res.success;
};

export const saveBiometricSetting = async (value) => {
  await AsyncStorage.setItem("biometricEnabled", value.toString());
};
