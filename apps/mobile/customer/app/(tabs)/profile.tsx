import React, { useEffect, useState } from "react";
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  CardIcon,
  ChevronRightIcon,
  HeartIcon,
  HelpQuestionIcon,
  OrdersTabIcon,
  PinIcon,
  SettingsIcon,
} from "../../components/Icons";
import { EmptyState } from "../../components/StateViews";
import { useAddresses, useFavorites, useOrders } from "../../hooks/useCustomerQueries";
import { useAuthStore } from "../../store/useAuthStore";
import { COLORS } from "../../utils/theme";
import avatarCustomerImg from "../../assets/images/avatar_customer.png";

interface ProfileMenuRowProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onPress: () => void;
}

const ProfileMenuRow: React.FC<ProfileMenuRowProps> = ({ icon, title, subtitle, onPress }) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.75}
    className="flex-row items-center justify-between"
  >
    <View className="flex-1 flex-row items-center gap-3 pr-2">
      <View className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background">
        {icon}
      </View>
      <View className="flex-1">
        <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
          {title}
        </Text>
        <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
          {subtitle}
        </Text>
      </View>
    </View>
    <ChevronRightIcon size={16} color={COLORS.deep} />
  </TouchableOpacity>
);

export default function CustomerProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);
  const [avatarError, setAvatarError] = useState(false);

  const { data: orders } = useOrders();
  const { data: favorites } = useFavorites();
  const { data: addresses } = useAddresses();

  useEffect(() => {
    setAvatarError(false);
  }, [user?.image]);

  if (!isAuthenticated || !user) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
        <View className="flex-1 justify-center px-5">
          <EmptyState
            title="Your CHOVIA Profile"
            description="Sign in to manage your delivery addresses, favourites, and account settings."
            actionLabel="Log in"
            onAction={() => router.push("/(auth)/login")}
          />
        </View>
      </SafeAreaView>
    );
  }

  const fullName =
    [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "CHOVIA Customer";

  const handleSettingsPress = () => {
    Alert.alert("Account Settings", undefined, [
      { text: "Notifications", onPress: () => router.push("/profile/notifications") },
      { text: "Edit Profile", onPress: () => router.push("/profile/edit") },
      {
        text: "Log out",
        style: "destructive",
        onPress: () => {
          void logout().then(() => {
            router.replace("/(auth)/login");
          });
        },
      },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerClassName="pb-8 pt-2 gap-5"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Bar */}
        <View className="flex-row items-center justify-between">
          <Text className="font-manrope-semibold text-[18px] leading-[24px] text-chovia-deep">
            Profile
          </Text>
          <TouchableOpacity
            onPress={handleSettingsPress}
            activeOpacity={0.75}
            style={styles.circleBtn}
            accessibilityLabel="Account settings"
          >
            <SettingsIcon size={20} color={COLORS.deep} />
          </TouchableOpacity>
        </View>

        {/* User Info + Stats Card matching Figma 1:696 */}
        <View style={styles.card} className="gap-4 p-3">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1 flex-row items-center gap-3">
              <View className="h-16 w-16 overflow-hidden rounded-full bg-[#FFD5BE]">
                <Image
                  source={
                    user.image && !avatarError ? { uri: user.image } : avatarCustomerImg
                  }
                  onError={() => setAvatarError(true)}
                  className="h-full w-full"
                  resizeMode="cover"
                />
              </View>
              <Text
                numberOfLines={1}
                className="flex-1 font-manrope-semibold text-[20px] leading-[24px] text-chovia-deep"
              >
                {fullName}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => router.push("/profile/edit")}
              activeOpacity={0.75}
              className="rounded-full bg-chovia-background px-4 py-1.5"
            >
              <Text className="font-manrope-medium text-[12px] leading-[16px] text-chovia-green">
                Edit
              </Text>
            </TouchableOpacity>
          </View>

          <View className="h-[1px] w-full bg-chovia-border" />

          <View className="flex-row items-center gap-4">
            <TouchableOpacity
              onPress={() => router.push("/(tabs)/orders")}
              activeOpacity={0.8}
              className="h-[68px] flex-1 items-center justify-between rounded-[12px] bg-chovia-background px-3 py-2.5"
            >
              <Text className="font-manrope-semibold text-[18px] leading-[28px] text-chovia-deep">
                {orders?.length ?? 0}
              </Text>
              <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                Orders
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => router.push("/profile/favorites")}
              activeOpacity={0.8}
              className="h-[68px] flex-1 items-center justify-between rounded-[12px] bg-chovia-background px-3 py-2.5"
            >
              <Text className="font-manrope-semibold text-[18px] leading-[28px] text-chovia-deep">
                {favorites?.length ?? 0}
              </Text>
              <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                Favorites
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => router.push("/profile/addresses")}
              activeOpacity={0.8}
              className="h-[68px] flex-1 items-center justify-between rounded-[12px] bg-chovia-background px-3 py-2.5"
            >
              <Text className="font-manrope-semibold text-[18px] leading-[28px] text-chovia-deep">
                {addresses?.length ?? 0}
              </Text>
              <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                Addresses
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Primary Menu Card */}
        <View style={styles.card} className="gap-4 p-3">
          <ProfileMenuRow
            icon={<OrdersTabIcon size={20} color={COLORS.deep} />}
            title="My Orders"
            subtitle="View past & ongoing orders"
            onPress={() => router.push("/(tabs)/orders")}
          />
          <View className="h-[1px] w-full bg-chovia-border" />
          <ProfileMenuRow
            icon={<HeartIcon size={20} color={COLORS.deep} />}
            title="Favorites"
            subtitle="See your saved dishes"
            onPress={() => router.push("/profile/favorites")}
          />
          <View className="h-[1px] w-full bg-chovia-border" />
          <ProfileMenuRow
            icon={<PinIcon size={20} color={COLORS.deep} />}
            title="Addresses"
            subtitle="Manage your delivery locations"
            onPress={() => router.push("/profile/addresses")}
          />
          <View className="h-[1px] w-full bg-chovia-border" />
          <ProfileMenuRow
            icon={<CardIcon size={20} color={COLORS.deep} />}
            title="Payment Methods"
            subtitle="Paystack Checkout"
            onPress={() =>
              Alert.alert(
                "Payment Methods",
                "CHOVIA processes all payments securely per checkout session via Paystack."
              )
            }
          />
        </View>

        {/* Help & Support Card */}
        <View style={styles.card} className="p-3">
          <ProfileMenuRow
            icon={<HelpQuestionIcon size={20} color={COLORS.deep} />}
            title="Help & Support"
            subtitle="Contact us or FAQs"
            onPress={() => router.push("/profile/help")}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 99,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 3,
    elevation: 2,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
});
