import React, { useEffect, useState } from "react";
import { Alert, Image, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, type Href } from "expo-router";
import { Button } from "../../components/Button";
import { ChevronRightIcon } from "../../components/Icons";
import { EmptyState } from "../../components/StateViews";
import { useRiderReviews, useRiderSessionProfile } from "../../hooks/useRiderQueries";
import { useAuthStore } from "../../store/useAuthStore";

const ProfileRow: React.FC<{ title: string; subtitle?: string; onPress: () => void }> = ({
  title,
  subtitle,
  onPress,
}) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.75}
    className="flex-row items-center justify-between border-b border-chovia-border py-3.5 last:border-b-0"
  >
    <View className="flex-1 pr-3">
      <Text className="font-manrope-semibold text-[15px] text-chovia-deep">{title}</Text>
      {subtitle && (
        <Text className="mt-0.5 font-manrope text-[12px] text-chovia-muted">{subtitle}</Text>
      )}
    </View>
    <ChevronRightIcon size={18} />
  </TouchableOpacity>
);

export default function RiderProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);
  const [avatarError, setAvatarError] = useState(false);
  const { data: sessionProfile } = useRiderSessionProfile();
  const { data: reviewsData } = useRiderReviews(1, 5);

  useEffect(() => {
    setAvatarError(false);
  }, [user?.image]);

  if (!isAuthenticated || !user) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
        <View className="flex-1 justify-center px-5">
          <EmptyState
            title="Rider Profile"
            description="Log in with your CHOVIA Rider account to view your profile."
            actionLabel="Log in"
            onAction={() => router.replace("/(auth)/login")}
          />
        </View>
      </SafeAreaView>
    );
  }

  const fullName =
    [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "CHOVIA Rider";

  const handleLogout = () => {
    Alert.alert("Log out?", "End your current rider session?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out",
        style: "destructive",
        onPress: () => {
          void logout().then(() => router.replace("/(auth)/login"));
        },
      },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
      <ScrollView className="flex-1 px-5" contentContainerClassName="pb-8 pt-4 gap-4">
        <Text className="font-manrope-bold text-[24px] text-chovia-deep">Profile</Text>

        <View className="flex-row items-center gap-4 rounded-[20px] bg-chovia-card p-4">
          {user.image && !avatarError ? (
            <Image
              source={{ uri: user.image }}
              onError={() => setAvatarError(true)}
              className="h-14 w-14 rounded-full bg-chovia-background"
              resizeMode="cover"
            />
          ) : (
            <View className="h-14 w-14 items-center justify-center rounded-full bg-chovia-green">
              <Text className="font-manrope-bold text-[20px] text-white">
                {fullName.charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          <View className="flex-1">
            <Text className="font-manrope-bold text-[17px] text-chovia-deep">{fullName}</Text>
            <Text className="font-manrope text-[13px] text-chovia-muted">{user.email}</Text>
            <Text className="mt-0.5 font-manrope-semibold text-[11px] text-chovia-green">
              ROLE: {user.role} • {user.status}
            </Text>
          </View>
        </View>

        <View className="rounded-[20px] bg-chovia-card p-4 gap-3">
          <View className="flex-row items-center justify-between">
            <View>
              <Text className="font-manrope-bold text-[16px] text-chovia-deep">
                Rider Rating
              </Text>
              <Text className="font-manrope text-[12px] text-chovia-muted">
                Based on customer delivery reviews
              </Text>
            </View>
            <View className="items-end">
              <Text className="font-manrope-bold text-[22px] text-chovia-deep">
                {(reviewsData?.summary.ratingCount ?? sessionProfile?.ratingCount ?? 0) > 0
                  ? `${(
                      reviewsData?.summary.averageRating ??
                      sessionProfile?.averageRating ??
                      0
                    ).toFixed(1)} ★`
                  : "New"}
              </Text>
              <Text className="font-manrope text-[12px] text-chovia-muted">
                {reviewsData?.summary.ratingCount ?? sessionProfile?.ratingCount ?? 0} ratings
              </Text>
            </View>
          </View>

          {reviewsData && reviewsData.items.length > 0 ? (
            <View className="gap-2 border-t border-chovia-border pt-2.5">
              {reviewsData.items.slice(0, 3).map((rev) => (
                <View key={rev.id} className="gap-0.5 rounded-[12px] bg-chovia-background p-2.5">
                  <View className="flex-row items-center justify-between">
                    <Text className="font-manrope-semibold text-[12px] text-chovia-deep">
                      {rev.customerDisplayName}
                    </Text>
                    <Text className="font-manrope-semibold text-[12px] text-chovia-gold">
                      {"★".repeat(rev.rating)} ({rev.rating}.0)
                    </Text>
                  </View>
                  {rev.comment && (
                    <Text className="font-manrope text-[12px] text-chovia-muted">
                      {rev.comment}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          ) : (
            <Text className="font-manrope text-[12px] text-chovia-muted">
              No customer feedback yet. Complete deliveries to earn ratings.
            </Text>
          )}
        </View>

        <View className="rounded-[20px] bg-chovia-card px-4 py-1">
          <ProfileRow
            title="Wallet & withdrawals"
            subtitle="Earnings, bank accounts, and transfer status"
            onPress={() => router.push("/profile/wallet" as Href)}
          />
          <ProfileRow
            title="Edit Profile"
            subtitle="Update name and contact phone"
            onPress={() => router.push("/profile/edit")}
          />
          <ProfileRow
            title="Notifications"
            subtitle="Dispatch alerts and updates"
            onPress={() => router.push("/profile/notifications")}
          />
          <ProfileRow
            title="Verification & KYC Status"
            subtitle="View or update your identity, vehicle & bank KYC"
            onPress={() => router.push("/(auth)/application-status")}
          />
          <ProfileRow
            title="Help & Support"
            subtitle="Rider guidelines and dispatch support"
            onPress={() => router.push("/profile/help")}
          />
          <ProfileRow
            title="Settings"
            subtitle="Shift and app preferences"
            onPress={() => router.push("/settings")}
          />
        </View>

        <View className="mt-2">
          <Button label="Log out" variant="secondary" onPress={handleLogout} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
