"use client";

import { ApiClientError } from "@chovia/web-ui";
import { api } from "./api";
import type { UploadedImageDto } from "../types/restaurant-portal";

const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function readFileAsDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to read selected file."));
      }
    };
    reader.onerror = () => reject(new Error("Unable to read selected image file."));
    reader.readAsDataURL(file);
  });
}

export const uploadService = {
  async uploadRestaurantImage(
    file: File,
    folder: "restaurants" | "menu",
    restaurantId: string
  ): Promise<UploadedImageDto> {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
      throw new ApiClientError(
        400,
        "INVALID_FILE_TYPE",
        "Only JPG, PNG, and WEBP image files are supported."
      );
    }

    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      throw new ApiClientError(
        400,
        "FILE_TOO_LARGE",
        "Image must be between 1 byte and 5 MB."
      );
    }

    const dataUri = await readFileAsDataUri(file);
    const { data } = await api.post<UploadedImageDto>("/users/upload-image", {
      file: dataUri,
      folder,
      restaurantId,
      mimeType: file.type,
      fileSizeBytes: file.size,
    });
    return data;
  },
};
