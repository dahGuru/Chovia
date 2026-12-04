import React, { useState } from "react";
import {
  Alert,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Button } from "./Button";
import { StarIcon } from "./Icons";
import {
  useEditRestaurantReview,
  useEditRiderReview,
  useOrderReviews,
  useSubmitRestaurantReview,
  useSubmitRiderReview,
} from "../hooks/useCustomerQueries";
import { ApiClientError } from "../services/api";
import type { ReviewItemDto } from "../services/reviewService";
import { formatShortDate } from "../utils/formatters";
import { COLORS } from "../utils/theme";

interface ReviewCardProps {
  title: string;
  subtitle: string;
  existing: ReviewItemDto | null;
  canCreate: boolean;
  unavailableReason?: string | undefined;
  isSubmitting: boolean;
  onSubmit: (rating: number, comment: string | null) => Promise<void>;
}

function ReviewTargetCard({
  title,
  subtitle,
  existing,
  canCreate,
  unavailableReason,
  isSubmitting,
  onSubmit,
}: ReviewCardProps) {
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState<number>(existing?.rating ?? 5);
  const [comment, setComment] = useState<string>(existing?.comment ?? "");

  const showForm = (!existing && canCreate) || editing;

  const handlePressSubmit = async () => {
    const trimmed = comment.trim();
    await onSubmit(rating, trimmed.length > 0 ? trimmed : null);
    setEditing(false);
  };

  return (
    <View className="gap-3 rounded-[16px] bg-chovia-card p-4">
      <View className="flex-row items-center justify-between">
        <View className="flex-1 pr-2">
          <Text className="font-manrope-semibold text-[15px] text-chovia-deep">{title}</Text>
          <Text className="font-manrope text-[12px] text-chovia-muted">{subtitle}</Text>
        </View>
        {existing && existing.canEdit && !editing && (
          <TouchableOpacity
            onPress={() => {
              setRating(existing.rating);
              setComment(existing.comment ?? "");
              setEditing(true);
            }}
            className="rounded-full bg-chovia-background px-3 py-1"
          >
            <Text className="font-manrope-semibold text-[12px] text-chovia-green">Edit</Text>
          </TouchableOpacity>
        )}
      </View>

      {existing && !editing ? (
        <View className="gap-1.5 rounded-[12px] bg-chovia-background p-3">
          <View className="flex-row items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <StarIcon
                key={star}
                size={16}
                color={star <= existing.rating ? COLORS.gold : "#D1D5DB"}
              />
            ))}
            <Text className="ml-1.5 font-manrope-semibold text-[13px] text-chovia-deep">
              {existing.rating}.0
            </Text>
          </View>
          {existing.comment ? (
            <Text className="font-manrope text-[13px] leading-[18px] text-chovia-deep">
              {existing.comment}
            </Text>
          ) : (
            <Text className="font-manrope text-[12px] italic text-chovia-subtle">
              No written comment
            </Text>
          )}
          <Text className="font-manrope text-[11px] text-chovia-subtle">
            Submitted {formatShortDate(existing.createdAt)}
            {existing.canEdit ? " • Editable once within 24h" : ""}
          </Text>
        </View>
      ) : showForm ? (
        <View className="gap-3">
          <View className="flex-row items-center gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <TouchableOpacity
                key={star}
                onPress={() => setRating(star)}
                activeOpacity={0.75}
                className="p-1"
                accessibilityLabel={`Rate ${star} star${star === 1 ? "" : "s"}`}
              >
                <StarIcon size={28} color={star <= rating ? COLORS.gold : "#D1D5DB"} />
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Share optional feedback (max 500 chars)..."
            placeholderTextColor="#8B9691"
            multiline
            maxLength={500}
            className="min-h-[76px] rounded-[12px] border border-chovia-border bg-white px-3 py-2.5 font-manrope text-[13px] text-chovia-deep"
          />
          <View className="flex-row gap-2">
            {editing && (
              <View className="flex-1">
                <Button
                  label="Cancel"
                  variant="secondary"
                  onPress={() => setEditing(false)}
                />
              </View>
            )}
            <View className="flex-1">
              <Button
                label={editing ? "Save Changes" : "Submit Rating"}
                onPress={() => void handlePressSubmit()}
                loading={isSubmitting}
              />
            </View>
          </View>
        </View>
      ) : (
        <Text className="font-manrope text-[12px] text-chovia-subtle">
          {unavailableReason || "Review is not available for this order."}
        </Text>
      )}
    </View>
  );
}

interface OrderReviewSectionProps {
  orderId: string;
  restaurantId: string;
  isDelivered: boolean;
}

export function OrderReviewSection({
  orderId,
  restaurantId,
  isDelivered,
}: OrderReviewSectionProps) {
  const { data: orderReviews, isLoading } = useOrderReviews(orderId, isDelivered);
  const submitRestaurant = useSubmitRestaurantReview(orderId, restaurantId);
  const editRestaurant = useEditRestaurantReview(orderId, restaurantId);
  const submitRider = useSubmitRiderReview(orderId);
  const editRider = useEditRiderReview(orderId);

  if (!isDelivered) {
    return null;
  }

  if (isLoading || !orderReviews) {
    return (
      <View className="rounded-[16px] bg-chovia-card p-4">
        <Text className="font-manrope-medium text-[13px] text-chovia-muted">
          Loading review status...
        </Text>
      </View>
    );
  }

  const handleRestaurantSubmit = async (rating: number, comment: string | null) => {
    try {
      if (orderReviews.restaurantReview) {
        await editRestaurant.mutateAsync({ rating, comment });
      } else {
        await submitRestaurant.mutateAsync({ rating, comment });
      }
      Alert.alert("Thank you!", "Your restaurant rating has been saved.");
    } catch (err) {
      Alert.alert(
        "Unable to save review",
        err instanceof ApiClientError ? err.message : "Please try again."
      );
    }
  };

  const handleRiderSubmit = async (rating: number, comment: string | null) => {
    try {
      if (orderReviews.riderReview) {
        await editRider.mutateAsync({ rating, comment });
      } else {
        await submitRider.mutateAsync({ rating, comment });
      }
      Alert.alert("Thank you!", "Your rider rating has been saved.");
    } catch (err) {
      Alert.alert(
        "Unable to save review",
        err instanceof ApiClientError ? err.message : "Please try again."
      );
    }
  };

  return (
    <View className="gap-3">
      <ReviewTargetCard
        title={`Rate ${orderReviews.restaurantName}`}
        subtitle="How was the food quality and packaging?"
        existing={orderReviews.restaurantReview}
        canCreate={orderReviews.canReviewRestaurant}
        isSubmitting={submitRestaurant.isPending || editRestaurant.isPending}
        onSubmit={handleRestaurantSubmit}
      />

      <ReviewTargetCard
        title={
          orderReviews.riderDisplayName
            ? `Rate Rider (${orderReviews.riderDisplayName})`
            : "Rate Delivery Rider"
        }
        subtitle="How was the delivery speed and professionalism?"
        existing={orderReviews.riderReview}
        canCreate={orderReviews.canReviewRider}
        unavailableReason={
          orderReviews.riderAssigned
            ? undefined
            : "No rider was assigned to this delivery."
        }
        isSubmitting={submitRider.isPending || editRider.isPending}
        onSubmit={handleRiderSubmit}
      />
    </View>
  );
}
