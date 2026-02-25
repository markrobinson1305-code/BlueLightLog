import { initializeApp } from "firebase/app";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getFirestore } from "firebase/firestore";
import {
  initializeAuth,
  getReactNativePersistence,
} from "firebase/auth";

// ✅ KEEP YOUR REAL VALUES HERE
const firebaseConfig = {
  apiKey: "AIzaSyApHEmcK5QQ68eMqAX96kltqJJPNT3zG68",
  authDomain: "bluelightdutylog.firebaseapp.com",
  projectId: "bluelightdutylog",
  storageBucket: "bluelightdutylog.firebasestorage.app",
  messagingSenderId: "830516489355",
  appId: "1:830516489355:web:3889f65bc45a4baeaff88e"
};

const app = initializeApp(firebaseConfig);

// ✅ THIS IS THE FIX: persistent auth storage in RN
export const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage),
});

export const db = getFirestore(app);