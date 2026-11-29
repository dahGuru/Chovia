import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  BackIcon,
  BikeIcon,
  CheckIcon,
  DiscountIcon,
  FlameIcon,
} from "../../components/Icons";
import { EmptyState, ErrorState, LoadingView } from "../../components/StateViews";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import { formatShortDate } from "../../utils/formatters";
import { COLORS } from "../../utils/theme";

type NotificationFilter = "All" | "Orders" | "Promotions";

function isOrderNotification(title: string, body: string): boolean {
  const text = `${title} ${body}`.toLowerCase();
  return (
    text.includes("order") ||
    text.includes("deliver") ||
    text.includes("rider") ||
    text.includes("picked up") ||
    text.includes("preparing")
  );
}

function NotificationLeadingIcon({ title, body }: { title: string; body: string }) {
  const text = `${title} ${body}`.toLowerCase();
  if (text.includes("delivered") || text.includes("completed")) {
    return <CheckIcon size={20} color={COLORS.primary} />;
  }
  if (text.includes("on the way") || text.includes("picked up") || text.includes("rider")) {
    return <BikeIcon size={20} color={COLORS.primary} />;
  }
  if (text.includes("off") || text.includes("voucher") || text.includes("discount")) {
    return <DiscountIcon size={20} color={COLORS.primary} />;
  }
  return <FlameIcon size={20} color={COLORS.primary} />;
}

export default function CustomerNotificationsScreen() {
  const [filter, setFilter] = useState<NotificationFilter>("All");
  const { data: notifications, isLoading, isError, error, refetch } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const hasUnread = (notifications ?? []).some((n) => !n.isRead);

  const filtered = useMemo(() => {
    const list = notifications ?? [];
    if (filter === "All") return list;
    if (filter === "Orders") {
      return list.filter((n) => isOrderNotification(n.title, n.body));
    }
    return list.filter((n) => !isOrderNotification(n.title, n.body));
  }, [notifications, filter]);

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top", "bottom"]}>
      {/* Top Header matching Figma 1:928 */}
      <View className="flex-row items-center justify-between px-5 pb-4 pt-2">
        <TouchableOpacity
          onPress={() => router.back()}
          activeOpacity={0.75}
          style={styles.circleBtn}
          accessibilityLabel="Go back"
        >
          <BackIcon size={20} color={COLORS.deep} />
        </TouchableOpacity>
        <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
          Notifications
        </Text>
        {hasUnread ? (
          <TouchableOpacity
            onPress={() => void markAllRead.mutate()}
            disabled={markAllRead.isPending}
          >
            <Text className="font-manrope-semibold text-[12px] text-chovia-green">
              Mark read
            </Text>
          </TouchableOpacity>
        ) : (
          <View className="h-10 w-10" />
        )}
      </View>

      <ScrollView
        className="flex-1 px-5"
        contentContainerClassName="pb-8 gap-5"
        showsVerticalScrollIndicator={false}
      >
        {/* Filter Pills: All / Orders / Promotions */}
        <View className="flex-row flex-wrap items-center gap-2">
          {(["All", "Orders", "Promotions"] as const).map((tab) => {
            const active = filter === tab;
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => setFilter(tab)}
                activeOpacity={0.85}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text
                  className={`font-manrope-medium text-[12px] leading-[16px] ${
                    active ? "text-white" : "text-chovia-muted"
                  }`}
                >
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {isLoading ? (
          <LoadingView label="Loading notifications..." />
        ) : isError ? (
          <ErrorState
            message={
              error instanceof ApiClientError ? error.message : "Could not load notifications."
            }
            onRetry={() => void refetch()}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="You’re all caught up"
            description="Order status updates and important alerts will appear here."
          />
        ) : (
          <View className="gap-4">
            {filtered.map((item) => (
              <TouchableOpacity
                key={item.id}
                onPress={() => {
                  if (!item.isRead) {
                    void markRead.mutate(item.id);
                  }
                }}
                activeOpacity={0.85}
                style={[styles.card, !item.isRead && styles.unreadCard]}
                className="p-3"
              >
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1 flex-row items-start gap-2.5">
                    <View className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background">
                      <NotificationLeadingIcon title={item.title} body={item.body} />
                    </View>
                    <View className="flex-1 gap-0.5">
                      <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
                        {item.title}
                      </Text>
                      <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                        {item.body}
                      </Text>
                    </View>
                  </View>
                  <View className="items-end gap-1">
                    <Text className="font-manrope-medium text-[10px] leading-[14px] text-chovia-muted">
                      {formatShortDate(item.createdAt)}
                    </Text>
                    {!item.isRead && <View className="h-2 w-2 rounded-full bg-chovia-green" />}
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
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
  pill: {
    backgroundColor: "#FFFFFF",
    borderRadius: 99,
    paddingHorizontal: 16,
    paddingVertical: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  pillActive: {
    backgroundColor: "#235347",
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
  unreadCard: {
    borderWidth: 1,
    borderColor: "rgba(35, 83, 71, 0.25)",
  },
});
