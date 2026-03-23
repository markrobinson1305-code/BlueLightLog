// services/syncService.js

import AsyncStorage from "@react-native-async-storage/async-storage";

const QUEUE_KEY = "syncQueue";

// Add action to queue
export const addToQueue = async (action) => {
  try {
    const existing = await AsyncStorage.getItem(QUEUE_KEY);
    const queue = existing ? JSON.parse(existing) : [];

    queue.push(action);

    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch (error) {
    console.log("Queue add error:", error);
  }
};

// Process queue when online
export const processQueue = async (processorFn) => {
  try {
    const existing = await AsyncStorage.getItem(QUEUE_KEY);
    if (!existing) return;

    const queue = JSON.parse(existing);

    for (let action of queue) {
      await processorFn(action);
    }

    await AsyncStorage.removeItem(QUEUE_KEY);
  } catch (error) {
    console.log("Queue process error:", error);
  }
};