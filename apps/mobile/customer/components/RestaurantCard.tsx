import React, { useEffect, useState } from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { RestaurantResponseDto } from "../services/restaurantService";
import { COLORS } from "../utils/theme";
import { HeartIcon, StarIcon } from "./Icons";
import fallbackLogoImg from "../assets/images/res_victorious.png";

interface RestaurantCardProps {
  restaurant: RestaurantResponseDto;
  onPress: () => void;
  compact?: boolean;
  isSaved?: boolean;
  onToggleSaved?: () => void;
}

export const RestaurantCard: React.FC<RestaurantCardProps> = ({
  restaurant,
  onPress,
  compact = false,
  isSaved = false,
  onToggleSaved,
}) => {
  const isOpen = restaurant.availability === "OPEN";
  // User requirement: Display restaurant logo instead of store banner
  const logoUri = restaurant.logoUrl || null;
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [logoUri]);

  const showLogoImage = Boolean(logoUri) && !logoError;
  const etaLabel =
    typeof restaurant.distanceKm === "number"
      ? `${Math.max(15, Math.round(15 + restaurant.distanceKm * 4))} mins`
      : "25 mins";

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.card, compact ? { width: "48%" } : { width: "100%" }]}
    >
      <View className="relative h-[112px] w-full items-center justify-center overflow-hidden rounded-[12px] bg-[#FAFBFA]">
        <Image
          source={showLogoImage && logoUri ? { uri: logoUri } : fallbackLogoImg}
          onError={() => setLogoError(true)}
          className="h-full w-full"
          resizeMode="contain"
        />
        {!isOpen && (
          <View className="absolute left-1.5 top-1.5 rounded-full bg-slate-700/85 px-2 py-0.5">
            <Text className="font-manrope-medium text-[10px] text-white">Closed</Text>
          </View>
        )}
      </View>

      <View className="mt-2 gap-1">
        <View className="flex-row items-center justify-between gap-1.5">
          <Text
            numberOfLines={1}
            className="flex-1 font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep"
          >
            {restaurant.name}
          </Text>
          {onToggleSaved ? (
            <TouchableOpacity
              onPress={onToggleSaved}
              hitSlop={8}
              accessibilityLabel={isSaved ? "Remove saved restaurant" : "Save restaurant"}
            >
              <HeartIcon size={18} color={COLORS.primary} filled={isSaved} />
            </TouchableOpacity>
          ) : (
            <HeartIcon size={18} color={COLORS.primary} filled={isSaved} />
          )}
        </View>

        <View className="flex-row items-center gap-1.5">
          <StarIcon size={13} color={COLORS.gold} />
          <Text className="font-manrope-medium text-[12px] leading-[18px] text-chovia-muted">
            {(restaurant.ratingCount ?? 0) > 0
              ? `${(restaurant.averageRating ?? 0).toFixed(1)} (${restaurant.ratingCount})`
              : "New"}
          </Text>
          <View className="h-[2px] w-[2px] rounded-full bg-chovia-muted" />
          <Text className="font-manrope-medium text-[12px] leading-[18px] text-chovia-muted">
            {etaLabel}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
});
