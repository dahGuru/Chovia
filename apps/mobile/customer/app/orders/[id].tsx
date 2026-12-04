import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import type { GeoJsonLineString, MapClientConfig, MapMarker } from "@chovia/types";
import { ScreenHeader } from "../../components/AccountHeader";
import { Button } from "../../components/Button";
import { ChoviaMapView } from "../../components/ChoviaMapView";
import { OrderReviewSection } from "../../components/OrderReviewSection";
import {
  BikeIcon,
  ChatIcon,
  CloseIcon,
  HomeTabIcon,
  PhoneIcon,
  ShopIcon,
  SparkleIcon,
} from "../../components/Icons";
import { ErrorState, LoadingView } from "../../components/StateViews";
import {
  useCancelOrder,
  useDeliveryTracking,
  useInitializePayment,
  useOrder,
} from "../../hooks/useCustomerQueries";
import { useCustomerOrderRoom } from "../../hooks/useCustomerRealtime";
import { ApiClientError } from "../../services/api";
import { locationService } from "../../services/locationService";
import { formatShortDate, getOrderStatusMeta } from "../../utils/formatters";
import { COLORS } from "../../utils/theme";
import avatarRiderImg from "../../assets/images/avatar_rider.png";

const CANCELLABLE_STATUSES = new Set(["PENDING_PAYMENT", "PENDING", "CONFIRMED"]);

function getProgressStep(status: string, deliveryStatus?: string): number {
  if (status === "DELIVERED" || deliveryStatus === "DELIVERED") return 4;
  if (
    status === "OUT_FOR_DELIVERY" ||
    deliveryStatus === "OUT_FOR_DELIVERY" ||
    deliveryStatus === "PICKED_UP"
  ) {
    return 3;
  }
  if (
    status === "PREPARING" ||
    status === "READY_FOR_PICKUP" ||
    deliveryStatus === "ASSIGNED"
  ) {
    return 2;
  }
  return 1;
}

export default function CustomerOrderDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = typeof id === "string" ? id : "";
  useCustomerOrderRoom(orderId);

  const {
    data: order,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useOrder(orderId);

  const { data: tracking, refetch: refetchTracking } = useDeliveryTracking(orderId);
  const cancelOrder = useCancelOrder();
  const initializePayment = useInitializePayment();
  const [mapConfig, setMapConfig] = useState<MapClientConfig | null>(null);
  const [routeGeometry, setRouteGeometry] = useState<GeoJsonLineString | null>(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);

  useEffect(() => {
    void locationService.getMapConfig().then(setMapConfig).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!tracking?.restaurant || !tracking?.destination) return;
    void locationService
      .calculateRoute(
        { latitude: tracking.restaurant.latitude, longitude: tracking.restaurant.longitude },
        { latitude: tracking.destination.latitude, longitude: tracking.destination.longitude }
      )
      .then((res) => setRouteGeometry(res.geometry ?? null))
      .catch(() => undefined);
  }, [
    tracking?.restaurant?.latitude,
    tracking?.restaurant?.longitude,
    tracking?.destination?.latitude,
    tracking?.destination?.longitude,
  ]);

  const trackingMarkers = useMemo<MapMarker[]>(() => {
    if (!tracking) return [];
    const list: MapMarker[] = [
      {
        id: "restaurant",
        latitude: tracking.restaurant.latitude,
        longitude: tracking.restaurant.longitude,
        title: tracking.restaurant.name,
        subtitle: tracking.restaurant.address,
        kind: "restaurant",
      },
      {
        id: "destination",
        latitude: tracking.destination.latitude,
        longitude: tracking.destination.longitude,
        title: "Delivery Destination",
        subtitle: tracking.destination.addressText,
        kind: "customer",
      },
    ];
    if (
      typeof tracking.rider?.lastLatitude === "number" &&
      typeof tracking.rider?.lastLongitude === "number"
    ) {
      list.push({
        id: "rider",
        latitude: tracking.rider.lastLatitude,
        longitude: tracking.rider.lastLongitude,
        title: tracking.rider.name,
        subtitle: tracking.rider.isLocationStale ? "Signal stale" : "Live GPS",
        kind: "rider",
      });
    }
    return list;
  }, [tracking]);

  const handleCancel = () => {
    Alert.alert("Cancel Order?", "Are you sure you want to cancel this order?", [
      { text: "Keep Order", style: "cancel" },
      {
        text: "Cancel Order",
        style: "destructive",
        onPress: () => {
          void cancelOrder
            .mutateAsync({ id: orderId, reason: "Cancelled by customer" })
            .catch((err) => {
              Alert.alert(
                "Unable to cancel",
                err instanceof ApiClientError ? err.message : "Order could not be cancelled."
              );
            });
        },
      },
    ]);
  };

  const handlePayNow = async () => {
    try {
      const paymentInit = await initializePayment.mutateAsync({ orderId });
      await Linking.openURL(paymentInit.authorizationUrl);
    } catch (err) {
      Alert.alert(
        "Payment initialization failed",
        err instanceof ApiClientError ? err.message : "Unable to start payment."
      );
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ScreenHeader title="Delivery Order" />
        <LoadingView label="Loading order details..." />
      </SafeAreaView>
    );
  }

  if (isError || !order) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ScreenHeader title="Delivery Order" />
        <View className="px-5 pt-6">
          <ErrorState
            message={
              error instanceof ApiClientError ? error.message : "Unable to load order details."
            }
            onRetry={() => void refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const statusMeta = getOrderStatusMeta(order.status);
  const step = getProgressStep(order.status, tracking?.deliveryStatus);
  const riderFirstName = tracking?.rider?.name?.split(" ")[0] || "your rider";

  const headline =
    step >= 4
      ? "Order delivered"
      : step === 3
        ? "Heading your way"
        : step === 2
          ? "Preparing your meal"
          : "Order received";

  const stageSubhead =
    step >= 4
      ? "Completed"
      : step === 3
        ? "Arriving now"
        : `${statusMeta.label}`;

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["bottom"]}>
      <View className="flex-1 bg-chovia-background">
        {/* Top Map Stage */}
        <View className="relative flex-1 bg-[#ECEAE4]">
          {tracking?.restaurant ? (
            <ChoviaMapView
              config={mapConfig}
              center={
                typeof tracking.rider?.lastLatitude === "number" &&
                typeof tracking.rider?.lastLongitude === "number"
                  ? {
                      latitude: tracking.rider.lastLatitude,
                      longitude: tracking.rider.lastLongitude,
                    }
                  : {
                      latitude: tracking.destination.latitude,
                      longitude: tracking.destination.longitude,
                    }
              }
              zoom={14}
              markers={trackingMarkers}
              routeGeometry={routeGeometry}
              interactive
              height={460}
            />
          ) : (
            <View className="flex-1 items-center justify-center px-6">
              <Text className="text-center font-manrope-medium text-[14px] text-chovia-muted">
                Live route map will appear once dispatch coordinates are active.
              </Text>
            </View>
          )}

          {/* Floating Map Header */}
          <SafeAreaView
            edges={["top"]}
            className="absolute left-0 right-0 top-0 flex-row items-center justify-between px-5 pt-2"
          >
            <TouchableOpacity
              onPress={() => router.back()}
              activeOpacity={0.75}
              style={styles.circleBtn}
              accessibilityLabel="Close"
            >
              <CloseIcon size={20} color={COLORS.deep} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push("/profile/help")}
              activeOpacity={0.85}
              style={styles.helpBtn}
            >
              <Text className="font-manrope-medium text-[12px] leading-[20px] text-chovia-deep">
                Help
              </Text>
            </TouchableOpacity>
          </SafeAreaView>
        </View>

        {/* Bottom Delivery Tracking Sheet matching Figma 1:5532 */}
        <View style={styles.sheet}>
          <View className="mb-3 h-[3px] w-9 self-center rounded-full bg-[#CBD8D1]" />

          <View className="gap-5">
            <View className="gap-3">
              <Text className="font-manrope-semibold text-[18px] leading-[24px] text-chovia-deep">
                {headline}
              </Text>

              <View className="gap-2">
                <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
                  {stageSubhead}
                </Text>

                {/* 4-Step Progress Stepper */}
                <View className="h-8 flex-row items-center justify-between">
                  <View
                    className={`h-8 w-8 items-center justify-center rounded-full ${
                      step >= 1 ? "bg-chovia-green" : "bg-chovia-background"
                    }`}
                  >
                    <SparkleIcon size={15} color={step >= 1 ? COLORS.white : COLORS.muted} />
                  </View>
                  <View
                    className={`mx-1 h-[3px] flex-1 rounded-full ${
                      step >= 2 ? "bg-chovia-green" : "bg-chovia-background"
                    }`}
                  />
                  <View
                    className={`h-8 w-8 items-center justify-center rounded-full ${
                      step >= 2 ? "bg-chovia-green" : "bg-chovia-background"
                    }`}
                  >
                    <ShopIcon size={15} color={step >= 2 ? COLORS.white : COLORS.muted} />
                  </View>
                  <View
                    className={`mx-1 h-[3px] flex-1 rounded-full ${
                      step >= 3 ? "bg-chovia-green" : "bg-chovia-background"
                    }`}
                  />
                  <View
                    className={`h-8 w-8 items-center justify-center rounded-full ${
                      step >= 3 ? "bg-chovia-green" : "bg-chovia-background"
                    }`}
                  >
                    <BikeIcon size={15} color={step >= 3 ? COLORS.white : COLORS.muted} />
                  </View>
                  <View
                    className={`mx-1 h-[3px] flex-1 rounded-full ${
                      step >= 4 ? "bg-chovia-green" : "bg-chovia-background"
                    }`}
                  />
                  <View
                    className={`h-8 w-8 items-center justify-center rounded-full ${
                      step >= 4 ? "bg-chovia-green" : "bg-chovia-background"
                    }`}
                  >
                    <HomeTabIcon
                      size={15}
                      color={step >= 4 ? COLORS.white : COLORS.muted}
                      filled
                    />
                  </View>
                </View>

                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  {tracking?.rider
                    ? `Give ${riderFirstName} a moment to drop off your order.`
                    : `${order.restaurantName} is handling your order (#${order.orderNumber}).`}
                </Text>
              </View>
            </View>

            {/* Pending Payment Prompt */}
            {order.status === "PENDING_PAYMENT" && (
              <Button
                label="Pay Now via Paystack"
                onPress={() => void handlePayNow()}
                loading={initializePayment.isPending}
              />
            )}

            {/* Deliverer Row */}
            {tracking?.rider && (
              <View className="flex-row items-center justify-between">
                <View className="flex-1 flex-row items-center gap-2.5 pr-2">
                  <View className="h-10 w-10 overflow-hidden rounded-full bg-[#FFDEBD]">
                    <Image
                      source={avatarRiderImg}
                      className="h-full w-full"
                      resizeMode="cover"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
                      Deliverer
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted"
                    >
                      {tracking.rider.name}
                    </Text>
                  </View>
                </View>

                <View className="flex-row items-center gap-4">
                  <TouchableOpacity
                    onPress={() =>
                      Alert.alert(
                        "Rider Contact",
                        `You can reach ${tracking.rider!.name} via phone call.`
                      )
                    }
                    activeOpacity={0.75}
                    className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background"
                    accessibilityLabel="Message rider"
                  >
                    <ChatIcon size={20} color={COLORS.deep} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => void Linking.openURL(`tel:${tracking.rider!.phone}`)}
                    activeOpacity={0.75}
                    className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background"
                    accessibilityLabel="Call rider"
                  >
                    <PhoneIcon size={20} color={COLORS.deep} />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View className="gap-2">
              {order.status === "DELIVERED" && (
                <Button
                  label="Rate Restaurant & Rider"
                  variant="secondary"
                  onPress={() => setShowDetailsModal(true)}
                />
              )}
              <Button label="Order Details" onPress={() => setShowDetailsModal(true)} />
            </View>
          </View>
        </View>
      </View>

      {/* Full Order Details Modal */}
      <Modal
        visible={showDetailsModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowDetailsModal(false)}
      >
        <SafeAreaView className="flex-1 bg-chovia-background" edges={["top", "bottom"]}>
          <ScreenHeader
            title={`Order #${order.orderNumber}`}
            rightSlot={
              <TouchableOpacity onPress={() => setShowDetailsModal(false)}>
                <Text className="font-manrope-semibold text-[14px] text-chovia-green">Done</Text>
              </TouchableOpacity>
            }
          />
          <ScrollView
            className="flex-1 px-5"
            contentContainerClassName="pb-8 pt-2 gap-4"
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => {
                  void refetch();
                  void refetchTracking();
                }}
                tintColor={COLORS.primary}
              />
            }
          >
            <View className="gap-1.5 rounded-[16px] bg-chovia-card p-4">
              <Text className="font-manrope-bold text-[17px] text-chovia-deep">
                {order.restaurantName}
              </Text>
              <Text className="font-manrope text-[12px] text-chovia-subtle">
                Placed on {formatShortDate(order.createdAt)} • {statusMeta.label}
              </Text>
              <Text className="mt-1 font-manrope-medium text-[13px] text-chovia-muted">
                Drop-off: {order.deliveryAddressText}
              </Text>
            </View>

            <View className="gap-2 rounded-[16px] bg-chovia-card p-4">
              <Text className="font-manrope-semibold text-[15px] text-chovia-deep">Items</Text>
              {order.items.map((item) => (
                <View key={item.id} className="flex-row justify-between py-1">
                  <Text className="flex-1 font-manrope text-[13px] text-chovia-deep">
                    {item.quantity}x {item.itemName}
                  </Text>
                  <Text className="font-manrope-medium text-[13px] text-chovia-deep">
                    {item.lineTotalFormatted}
                  </Text>
                </View>
              ))}
              <View className="my-1 h-[1px] bg-chovia-border" />
              <View className="flex-row justify-between">
                <Text className="font-manrope text-[13px] text-chovia-muted">Subtotal</Text>
                <Text className="font-manrope-medium text-[13px] text-chovia-deep">
                  {order.subtotalFormatted}
                </Text>
              </View>
              <View className="flex-row justify-between">
                <Text className="font-manrope text-[13px] text-chovia-muted">Delivery Fee</Text>
                <Text className="font-manrope-medium text-[13px] text-chovia-deep">
                  {order.deliveryFeeFormatted}
                </Text>
              </View>
              <View className="flex-row justify-between">
                <Text className="font-manrope text-[13px] text-chovia-muted">Platform Fee</Text>
                <Text className="font-manrope-medium text-[13px] text-chovia-deep">
                  {order.platformFeeFormatted}
                </Text>
              </View>
              <View className="flex-row justify-between pt-1">
                <Text className="font-manrope-bold text-[15px] text-chovia-deep">Total</Text>
                <Text className="font-manrope-bold text-[15px] text-chovia-green">
                  {order.totalAmountFormatted}
                </Text>
              </View>
            </View>

            {order.statusHistory && order.statusHistory.length > 0 && (
              <View className="gap-3 rounded-[16px] bg-chovia-card p-4">
                <Text className="font-manrope-semibold text-[15px] text-chovia-deep">
                  Order Timeline
                </Text>
                {order.statusHistory.map((hist) => (
                  <View key={hist.id} className="flex-row items-start gap-3">
                    <View className="mt-1.5 h-2.5 w-2.5 rounded-full bg-chovia-green" />
                    <View className="flex-1">
                      <Text className="font-manrope-semibold text-[13px] text-chovia-deep">
                        {getOrderStatusMeta(hist.toStatus).label}
                      </Text>
                      {hist.reason && (
                        <Text className="font-manrope text-[12px] text-chovia-muted">
                          {hist.reason}
                        </Text>
                      )}
                      <Text className="font-manrope text-[11px] text-chovia-subtle">
                        {formatShortDate(hist.createdAt)}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            <OrderReviewSection
              orderId={order.id}
              restaurantId={order.restaurantId}
              isDelivered={order.status === "DELIVERED"}
            />

            {CANCELLABLE_STATUSES.has(order.status) && (
              <Button
                label="Cancel Order"
                variant="secondary"
                onPress={handleCancel}
                loading={cancelOrder.isPending}
              />
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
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
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  helpBtn: {
    backgroundColor: "#FFFFFF",
    borderRadius: 99,
    paddingHorizontal: 16,
    paddingVertical: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 4,
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 24,
    marginTop: -20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 10,
  },
});
