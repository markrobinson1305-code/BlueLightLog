import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import {
  getAuth,
  initializeAuth,
  getReactNativePersistence,
  onAuthStateChanged,
} from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const firebaseConfig = {
  apiKey: "AIzaSyApHEmcK5QQ68eMqAX96kltqJJPNT3zG68",
  authDomain: "bluelightdutylog.firebaseapp.com",
  projectId: "bluelightdutylog",
  storageBucket: "bluelightdutylog.firebasestorage.app",
  messagingSenderId: "830516489355",
  appId: "1:830516489355:web:3889f65bc45a4baeaff88e",
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const db = getFirestore(app);

// Auth: use getAuth on web. On native, try persistent auth first; fallback to getAuth to avoid startup crash (Expo/Hermes).
let authInstance;
if (Platform.OS === "web") {
  authInstance = getAuth(app);
} else {
  try {
    authInstance = initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch (e) {
    authInstance = getAuth(app);
  }
}
export const auth = authInstance;

/**
 * Firebase `authStateReady()` can resolve before React Native AsyncStorage persistence
 * has attached `currentUser`. Do NOT resolve early on a one-shot `onAuthStateChanged`
 * — its first callback is often `null` and races persistence.
 */
export async function waitForAuthReady() {
  try {
    if (typeof auth.authStateReady === "function") {
      await auth.authStateReady();
    }
  } catch (e) {
    console.warn("waitForAuthReady:", e?.message ?? e);
  }
}

/**
 * True for Google / email / phone accounts. Pure anonymous sessions have no email/providers.
 * Some edge builds reported wrong `isAnonymous`; `email` is a reliable back-up signal.
 */
export function isRegisteredFirebaseUser(u) {
  if (!u) return false;
  if (!u.isAnonymous) return true;
  if (u.email && String(u.email).trim().length > 0) return true;
  const ids = u.providerData?.map((p) => p.providerId) ?? [];
  if (ids.some((id) => id === "google.com" || id === "password" || id === "phone")) {
    return true;
  }
  return false;
}

/**
 * Only `auth.currentUser` can issue valid ID tokens and Firestore requests.
 * Do NOT trust a React `user` fallback when `currentUser` is null — that caused
 * callable "Sign in required" and flaky cloud checks.
 */
export async function getResolvedFirebaseUser() {
  await waitForAuthReady();

  const pick = () => {
    const a = auth.currentUser;
    if (a && isRegisteredFirebaseUser(a)) return a;
    return null;
  };

  let u = pick();
  if (u) return u;

  // Prefer auth listener over blind polling — RN persistence often sets `currentUser`
  // shortly after the first `authStateReady`, and the listener fires when it’s ready.
  u = await new Promise((resolve) => {
    let finished = false;
    let ticks = 0;
    /** @type {() => void} */
    let unsub = () => {};

    const finish = (val) => {
      if (finished) return;
      finished = true;
      try {
        unsub();
      } catch (_) {
        /* ignore */
      }
      clearInterval(iv);
      clearTimeout(to);
      resolve(val);
    };

    unsub = onAuthStateChanged(auth, () => {
      const cur = pick();
      if (cur) finish(cur);
    });

    const iv = setInterval(() => {
      ticks += 1;
      const cur = pick();
      if (cur) finish(cur);
      else if (ticks % 10 === 0 && auth.currentUser) {
        void auth.currentUser.reload().catch(() => {});
      }
    }, 200);

    const to = setTimeout(() => finish(pick()), 20000);
  });

  return u;
}

// For Google Sign-In: get from Firebase Console → Authentication → Sign-in method → Google → Web client ID
export const GOOGLE_WEB_CLIENT_ID =
  "830516489355-dtjuvcg51a8fe4k75627unfl4c5e4ku9.apps.googleusercontent.com";