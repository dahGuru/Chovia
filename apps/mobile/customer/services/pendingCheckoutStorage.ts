import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const PENDING_CHECKOUT_KEY = "chovia_customer_pending_checkout";

export interface PendingCheckout {
  userId: string;
  orderId: string;
  orderNumber: string;
  amountFormatted: string;
  reference?: string;
  authorizationUrl?: string;
}

export const pendingCheckoutStorage = {
  async get(): Promise<PendingCheckout | null> {
    if (Platform.OS === "web") return null;
    const value = await SecureStore.getItemAsync(PENDING_CHECKOUT_KEY);
    if (!value) return null;

    try {
      const parsed: unknown = JSON.parse(value);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "userId" in parsed &&
        typeof parsed.userId === "string" &&
        "orderId" in parsed &&
        typeof parsed.orderId === "string" &&
        "orderNumber" in parsed &&
        typeof parsed.orderNumber === "string" &&
        "amountFormatted" in parsed &&
        typeof parsed.amountFormatted === "string"
      ) {
        return parsed as PendingCheckout;
      }
    } catch {
      // A corrupt local record must not prevent checkout from loading.
    }
    await SecureStore.deleteItemAsync(PENDING_CHECKOUT_KEY);
    return null;
  },

  async set(value: PendingCheckout): Promise<void> {
    if (Platform.OS === "web") return;
    await SecureStore.setItemAsync(PENDING_CHECKOUT_KEY, JSON.stringify(value));
  },

  async clear(): Promise<void> {
    if (Platform.OS === "web") return;
    await SecureStore.deleteItemAsync(PENDING_CHECKOUT_KEY);
  },
};
