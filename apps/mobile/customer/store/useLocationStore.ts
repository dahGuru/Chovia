import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { create } from "zustand";

const PROMPT_KEY = "chovia_customer_location_prompt_done";

export interface TemporaryLiveLocation {
  addressText: string;
  latitude: number;
  longitude: number;
  placeId?: string | null;
}

interface LocationState {
  selectedAddressId: string | null;
  liveLocation: TemporaryLiveLocation | null;
  permissionStatus: "unknown" | "granted" | "denied" | "blocked";
  hasPromptedLocation: boolean;
  promptHydrated: boolean;
  setSelectedAddressId: (id: string | null) => void;
  setLiveLocation: (loc: TemporaryLiveLocation | null) => void;
  setPermissionStatus: (status: "unknown" | "granted" | "denied" | "blocked") => void;
  hydratePromptFlag: () => Promise<boolean>;
  markPromptCompleted: () => Promise<void>;
}

async function readPromptFlag(): Promise<boolean> {
  try {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      return window.localStorage.getItem(PROMPT_KEY) === "1";
    }
    const v = await SecureStore.getItemAsync(PROMPT_KEY);
    return v === "1";
  } catch {
    return false;
  }
}

async function writePromptFlag(): Promise<void> {
  try {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.localStorage.setItem(PROMPT_KEY, "1");
      return;
    }
    await SecureStore.setItemAsync(PROMPT_KEY, "1");
  } catch {
    // Non-fatal persistence failure
  }
}

export const useLocationStore = create<LocationState>((set) => ({
  selectedAddressId: null,
  liveLocation: null,
  permissionStatus: "unknown",
  hasPromptedLocation: false,
  promptHydrated: false,

  setSelectedAddressId: (selectedAddressId) => set({ selectedAddressId }),
  setLiveLocation: (liveLocation) => set({ liveLocation }),
  setPermissionStatus: (permissionStatus) => set({ permissionStatus }),

  hydratePromptFlag: async () => {
    const done = await readPromptFlag();
    set({ hasPromptedLocation: done, promptHydrated: true });
    return done;
  },

  markPromptCompleted: async () => {
    set({ hasPromptedLocation: true, promptHydrated: true });
    await writePromptFlag();
  },
}));
