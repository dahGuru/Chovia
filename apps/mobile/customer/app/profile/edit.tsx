import React, { useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { router } from "expo-router";
import { AUTH_CONSTRAINTS, normalizeNigerianPhone } from "../../utils/validation";
import { ScreenHeader } from "../../components/AccountHeader";
import { Button } from "../../components/Button";
import { PhoneIcon, UserIcon } from "../../components/Icons";
import { InputField } from "../../components/InputField";
import { useUpdateProfile } from "../../hooks/useCustomerQueries";
import { accountService } from "../../services/accountService";
import { ApiClientError } from "../../services/api";
import { useAuthStore } from "../../store/useAuthStore";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const editProfileSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(100),
  lastName: z.string().trim().min(1, "Last name is required").max(100),
  phone: z
    .string()
    .trim()
    .transform((val, ctx) => {
      const normalized = normalizeNigerianPhone(val);
      if (!normalized || !AUTH_CONSTRAINTS.phone.pattern.test(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a valid Nigerian number (e.g. 08054093095) or E.164 number (+2348054093095)",
        });
        return z.NEVER;
      }
      return normalized;
    }),
});

type EditProfileValues = z.infer<typeof editProfileSchema>;

interface PendingAvatar {
  previewUri: string;
  dataUri: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  fileSizeBytes?: number;
}

function resolveImageMimeType(mime?: string | null, fileName?: string | null): "image/jpeg" | "image/png" | "image/webp" | null {
  const normalized = mime?.toLowerCase();
  if (normalized === "image/jpg") return "image/jpeg";
  if (normalized && ALLOWED_MIME_TYPES.has(normalized)) {
    return normalized as "image/jpeg" | "image/png" | "image/webp";
  }
  const lower = fileName?.toLowerCase() ?? "";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return null;
}

export default function CustomerEditProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const updateProfile = useUpdateProfile();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingAvatar, setPendingAvatar] = useState<PendingAvatar | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<EditProfileValues>({
    resolver: zodResolver(editProfileSchema),
    defaultValues: {
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
      phone: user?.phone ?? "",
    },
  });

  const handlePickAvatar = async () => {
    setErrorMsg(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Photo Access Needed",
        "Allow CHOVIA to access your photo library to choose a profile picture."
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
      base64: true,
    });

    if (result.canceled || !result.assets?.[0]) {
      return;
    }

    const asset = result.assets[0];
    const mimeType = resolveImageMimeType(asset.mimeType, asset.fileName ?? asset.uri);
    if (!mimeType) {
      setErrorMsg("Unsupported image format. Choose a JPG, PNG, or WEBP photo.");
      return;
    }

    if (asset.fileSize && asset.fileSize > MAX_AVATAR_BYTES) {
      setErrorMsg("Selected image exceeds the 5 MB limit. Please choose a smaller photo.");
      return;
    }

    if (!asset.base64) {
      setErrorMsg("Unable to read image data from the selected photo.");
      return;
    }

    setPendingAvatar({
      previewUri: asset.uri,
      dataUri: `data:${mimeType};base64,${asset.base64}`,
      mimeType,
      ...(asset.fileSize ? { fileSizeBytes: asset.fileSize } : {}),
    });
  };

  const onSubmit = async (values: EditProfileValues) => {
    setErrorMsg(null);
    try {
      let avatarPayload: { image: string; avatarPublicId: string } | undefined;
      if (pendingAvatar) {
        setUploadingAvatar(true);
        const uploaded = await accountService.uploadAndVerifyAvatar({
          fileDataUri: pendingAvatar.dataUri,
          mimeType: pendingAvatar.mimeType,
          ...(pendingAvatar.fileSizeBytes ? { fileSizeBytes: pendingAvatar.fileSizeBytes } : {}),
        });
        avatarPayload = {
          image: uploaded.secureUrl,
          avatarPublicId: uploaded.publicId,
        };
      }

      await updateProfile.mutateAsync({
        ...values,
        ...(avatarPayload ?? {}),
      });
      Alert.alert("Profile updated", "Your changes have been saved.", [
        { text: "OK", onPress: () => router.back() },
      ]);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Could not update your profile."
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const avatarPreview = pendingAvatar?.previewUri ?? user?.image ?? null;
  const fullName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || "CHOVIA Customer";

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScreenHeader title="Edit Profile" />
        <ScrollView className="flex-1 px-5" contentContainerClassName="pt-4 pb-8 gap-4">
          {errorMsg && (
            <View className="rounded-[12px] border border-red-200 bg-red-50 p-3">
              <Text className="font-manrope text-[13px] text-chovia-error">{errorMsg}</Text>
            </View>
          )}

          {/* Profile Picture Preview & Picker */}
          <View className="items-center gap-3 rounded-[16px] bg-chovia-card p-4">
            {avatarPreview ? (
              <Image
                source={{ uri: avatarPreview }}
                className="h-24 w-24 rounded-full border-2 border-chovia-green bg-chovia-background"
                resizeMode="cover"
              />
            ) : (
              <View className="h-24 w-24 items-center justify-center rounded-full bg-chovia-green">
                <Text className="font-manrope-bold text-[32px] text-white">
                  {fullName.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            <View className="flex-row items-center gap-3">
              <TouchableOpacity
                onPress={() => void handlePickAvatar()}
                className="rounded-full border border-chovia-green px-4 py-1.5"
              >
                <Text className="font-manrope-semibold text-[12px] text-chovia-green">
                  {avatarPreview ? "Change Photo" : "Upload Photo"}
                </Text>
              </TouchableOpacity>
              {pendingAvatar && (
                <TouchableOpacity onPress={() => setPendingAvatar(null)}>
                  <Text className="font-manrope-medium text-[12px] text-chovia-muted">Undo</Text>
                </TouchableOpacity>
              )}
            </View>
            <Text className="font-manrope text-[11px] text-chovia-subtle">
              JPG, PNG, or WEBP • max 5 MB
            </Text>
          </View>

          <Controller
            control={control}
            name="firstName"
            render={({ field: { onChange, onBlur, value } }) => (
              <InputField
                label="First name"
                leadingIcon={<UserIcon size={20} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.firstName?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="lastName"
            render={({ field: { onChange, onBlur, value } }) => (
              <InputField
                label="Last name"
                leadingIcon={<UserIcon size={20} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.lastName?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="phone"
            render={({ field: { onChange, onBlur, value } }) => (
              <InputField
                label="Phone number"
                keyboardType="phone-pad"
                leadingIcon={<PhoneIcon size={20} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.phone?.message}
              />
            )}
          />

          <View className="mt-4">
            <Button
              label="Save Changes"
              onPress={handleSubmit(onSubmit)}
              loading={uploadingAvatar || updateProfile.isPending}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
