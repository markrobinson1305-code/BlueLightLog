import React, { createContext, useState, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const PremiumContext = createContext();

export const PremiumProvider = ({ children }) => {
  const [isPremium, setIsPremium] = useState(false);

  useEffect(() => {
    loadPremium();
  }, []);

  const loadPremium = async () => {
    const value = await AsyncStorage.getItem("isPremium");
    if (value === "true") setIsPremium(true);
  };

  const activatePremium = async () => {
    setIsPremium(true);
    await AsyncStorage.setItem("isPremium", "true");
  };

  return (
    <PremiumContext.Provider
      value={{ isPremium, activatePremium }}
    >
      {children}
    </PremiumContext.Provider>
  );
};