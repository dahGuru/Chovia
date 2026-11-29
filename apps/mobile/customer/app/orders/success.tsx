import React from "react";
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { CloseIcon, HomeTabIcon } from "../../components/Icons";
import { useOrder } from "../../hooks/useCustomerQueries";
import { COLORS } from "../../utils/theme";
import resVictoriousImg from "../../assets/images/res_victorious.png";
import sushiEtaIcon from "../../assets/images/sushi_eta_icon.png";
import unlockDeliveryBike from "../../assets/images/unlock_delivery_bike.png";

export default function OrderSuccessScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const resolvedId = typeof orderId === "string" ? orderId : "";
  const { data: order } = useOrder(resolvedId);

  const restaurantName = order?.restaurantName || "Victorious Kitchen";

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top", "bottom"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerClassName="pb-6 pt-2 gap-5"
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          onPress={() => router.replace("/(tabs)/orders")}
          activeOpacity={0.75}
          style={styles.circleBtn}
          accessibilityLabel="Close"
        >
          <CloseIcon size={20} color={COLORS.deep} />
        </TouchableOpacity>

        <View className="gap-4">
          <Text className="font-manrope-semibold text-[18px] leading-[24px] text-chovia-deep">
            Hang in there, we’re on it!
          </Text>

          {/* Main Order Status Card */}
          <View style={styles.card} className="gap-4 p-4">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-1 flex-row items-center gap-2">
                <View className="h-7 w-7 overflow-hidden rounded-full bg-[#FFE3D3]">
                  <Image
                    source={resVictoriousImg}
                    className="h-full w-full"
                    resizeMode="cover"
                  />
                </View>
                <Text
                  numberOfLines={1}
                  className="flex-1 font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep"
                >
                  {restaurantName}
                </Text>
              </View>
              <View className="rounded-[4px] bg-chovia-background px-2 py-1">
                <Text className="font-manrope-medium text-[10px] leading-[14px] text-chovia-green">
                  Preparing Order
                </Text>
              </View>
            </View>

            <View className="flex-row items-center justify-between">
              <View className="gap-1">
                <Text className="font-manrope-medium text-[14px] leading-[16px] text-chovia-muted">
                  Estimated arrival
                </Text>
                <Text className="font-manrope-semibold text-[20px] leading-[24px] text-chovia-deep">
                  30-49 minutes
                </Text>
              </View>
              <Image
                source={sushiEtaIcon}
                className="h-11 w-11"
                resizeMode="contain"
              />
            </View>
          </View>

          {/* Reassurance Note */}
          <View className="flex-row items-start gap-2 rounded-[16px] bg-chovia-background p-3">
            <Text className="text-[14px]">👍</Text>
            <Text className="flex-1 font-manrope-medium text-[14px] leading-[18px] text-chovia-muted">
              {restaurantName} is preparing your order. Your meal will be on its way soon!
            </Text>
          </View>

          {/* Promo Banner Card */}
          <View className="flex-row items-center justify-between rounded-[16px] bg-chovia-background p-4">
            <View className="flex-1 gap-2 pr-2">
              <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
                Unlock Free Delivery!
              </Text>
              <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                Get more exclusive deals and discounts.
              </Text>
              <TouchableOpacity
                onPress={() => router.replace("/(tabs)/menu")}
                activeOpacity={0.85}
                className="self-start rounded-full bg-white px-3.5 py-1.5"
              >
                <Text className="font-manrope-medium text-[12px] leading-[18px] text-chovia-deep">
                  Explore Now
                </Text>
              </TouchableOpacity>
            </View>
            <Image
              source={unlockDeliveryBike}
              className="h-[100px] w-[100px]"
              resizeMode="contain"
            />
          </View>
        </View>
      </ScrollView>

      {/* Bottom Delivering To Bar */}
      <TouchableOpacity
        onPress={() =>
          resolvedId
            ? router.replace(`/orders/${resolvedId}`)
            : router.replace("/(tabs)/orders")
        }
        activeOpacity={0.85}
        style={styles.bottomBar}
      >
        <View className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background">
          <HomeTabIcon size={20} color={COLORS.deep} filled />
        </View>
        <View className="flex-1">
          <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
            Delivering to
          </Text>
          <Text
            numberOfLines={1}
            className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep"
          >
            {order?.deliveryAddressText
              ? `${order.deliveryAddressText}`
              : "Home, Expected in 25 mins"}
          </Text>
        </View>
      </TouchableOpacity>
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
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  bottomBar: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
});
