"use client";

import { create } from "zustand";

const ACTIVE_RESTAURANT_STORAGE_KEY = "chovia_restaurant_active_id";

function readStoredActiveRestaurantId(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage.getItem(ACTIVE_RESTAURANT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredActiveRestaurantId(id: string | null): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (id) {
      window.localStorage.setItem(ACTIVE_RESTAURANT_STORAGE_KEY, id);
    } else {
      window.localStorage.removeItem(ACTIVE_RESTAURANT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private browsing failures
  }
}

interface RestaurantSelectionState {
  activeRestaurantId: string | null;
  setActiveRestaurantId: (id: string | null) => void;
  clearActiveRestaurantId: () => void;
}

export const useRestaurantStore = create<RestaurantSelectionState>((set) => ({
  activeRestaurantId: readStoredActiveRestaurantId(),
  setActiveRestaurantId: (id) => {
    writeStoredActiveRestaurantId(id);
    set({ activeRestaurantId: id });
  },
  clearActiveRestaurantId: () => {
    writeStoredActiveRestaurantId(null);
    set({ activeRestaurantId: null });
  },
}));
