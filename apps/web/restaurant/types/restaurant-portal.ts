export type RestaurantStatus = "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "SUSPENDED";
export type RestaurantAvailability = "OPEN" | "CLOSED" | "SUSPENDED";
export type DayOfWeek =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export interface OperatingHourEntry {
  dayOfWeek: DayOfWeek;
  isClosed: boolean;
  openTime?: string | null;
  closeTime?: string | null;
}

export interface RestaurantDto {
  id: string;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  phone: string;
  email?: string | null;
  address: string;
  placeId?: string | null;
  latitude: number;
  longitude: number;
  maxDeliveryDistanceKm: number;
  status: RestaurantStatus;
  availability: RestaurantAvailability;
  manualClosure?: boolean;
  rejectionReason?: string | null;
  distanceKm?: number | null;
  cuisines?: string[];
  cuisineIds?: string[];
  ownerUserId?: string;
  owner?: {
    id: string;
    name: string;
    email: string;
    phone: string;
  } | null;
  membershipRole?: "RESTAURANT_OWNER" | "RESTAURANT_STAFF" | null;
  operatingHours?: OperatingHourEntry[];
  createdAt: string;
}

export interface IdentityChangeValues {
  restaurantName?: string;
  restaurantEmail?: string;
  restaurantPhone?: string;
  ownerName?: string;
  ownerEmail?: string;
  ownerPhone?: string;
}

export interface IdentityChangeRequestDto {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  requestedByUserId: string;
  requestedByName?: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  currentValues: Record<string, unknown>;
  proposedValues: Record<string, unknown>;
  reason?: string | null;
  rejectionReason?: string | null;
  reviewedByUserId?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateIdentityChangeRequest {
  proposedValues: IdentityChangeValues;
  reason: string;
}

export interface CreateRestaurantRequest {
  name: string;
  description?: string;
  phone: string;
  email?: string;
  address: string;
  placeId?: string | null;
  latitude: number;
  longitude: number;
  maxDeliveryDistanceKm: number;
  cuisineIds?: string[];
}

export interface UpdateRestaurantRequest {
  name?: string;
  description?: string;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  phone?: string;
  email?: string;
  address?: string;
  placeId?: string | null;
  latitude?: number;
  longitude?: number;
  maxDeliveryDistanceKm?: number;
  cuisineIds?: string[];
}

export interface RestaurantMetricsDto {
  restaurantId: string;
  restaurantName: string;
  status: RestaurantStatus;
  availability: RestaurantAvailability;
  todayOrdersCount: number;
  todayGrossRevenueMinor: number;
  countsByStatus: {
    confirmed: number;
    preparing: number;
    ready: number;
    assigned: number;
    outForDelivery: number;
    delivered: number;
    cancelled: number;
    rejected: number;
  };
  financialSummary: {
    completedOrdersCount: number;
    grossSubtotalMinor: number;
    totalCommissionMinor: number;
    estimatedNetAfterCommissionMinor: number;
    totalRefundedMinor: number;
    disclaimer: string;
  };
  dailyTrend: Array<{
    date: string;
    ordersCount: number;
    grossRevenueMinor: number;
  }>;
}

export interface CuisineCategoryDto {
  id: string;
  name: string;
  imageUrl?: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface GlobalCategoryDto {
  id: string;
  name: string;
  slug: string;
  kind: "FOOD" | "DRINK";
  description?: string | null;
  imageUrl?: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

export interface MenuItemDto {
  id: string;
  categoryId: string;
  globalCategoryId?: string | null;
  name: string;
  description?: string | null;
  priceMinor: number;
  priceFormatted: string;
  maxQuantity: number;
  availability: "AVAILABLE" | "UNAVAILABLE";
  imageUrl?: string | null;
  createdAt: string;
}

export interface MenuCategoryWithItemsDto {
  id: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  items: MenuItemDto[];
}

export interface MenuCategoryDto {
  id: string;
  restaurantId: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface CreateMenuCategoryRequest {
  name: string;
  description?: string;
  sortOrder: number;
}

export interface UpdateMenuCategoryRequest {
  name?: string;
  description?: string;
  sortOrder?: number;
}

export interface CreateMenuItemRequest {
  categoryId: string;
  globalCategoryId?: string | null;
  name: string;
  description?: string;
  priceMinor: number;
  maxQuantity: number;
  imageUrl?: string | null;
  availability: "AVAILABLE" | "UNAVAILABLE";
}

export interface UpdateMenuItemRequest {
  categoryId?: string;
  globalCategoryId?: string | null;
  name?: string;
  description?: string;
  priceMinor?: number;
  maxQuantity?: number;
  imageUrl?: string | null;
  availability?: "AVAILABLE" | "UNAVAILABLE";
}

export interface OrderItemDto {
  id: string;
  itemName: string;
  unitPriceMinor: number;
  unitPriceFormatted: string;
  quantity: number;
  lineTotalMinor: number;
  lineTotalFormatted: string;
}

export interface OrderStatusHistoryDto {
  id: string;
  fromStatus?: string | null;
  toStatus: string;
  reason?: string | null;
  createdAt: string;
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  restaurantId: string;
  restaurantName: string;
  customerId: string;
  customerName?: string | null;
  customerPhone?: string | null;
  status: string;
  subtotalMinor: number;
  subtotalFormatted: string;
  platformFeeMinor: number;
  platformFeeFormatted: string;
  deliveryFeeMinor: number;
  deliveryFeeFormatted: string;
  totalAmountMinor: number;
  totalAmountFormatted: string;
  restaurantCommissionMinor?: number;
  restaurantCommissionFormatted?: string;
  restaurantNetMinor?: number;
  restaurantNetFormatted?: string;
  deliveryAddressText: string;
  deliveryDistanceKm?: number | null;
  deliveryStatus?: string | null;
  riderName?: string | null;
  refundedAmountMinor?: number;
  items: OrderItemDto[];
  statusHistory?: OrderStatusHistoryDto[];
  paymentStatus?: string;
  rejectionReason?: string | null;
  cancelledReason?: string | null;
  createdAt: string;
}

export interface PaginatedOrdersDto {
  items: OrderDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ListOrdersParams {
  restaurantId?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface StaffMemberDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  role?: "RESTAURANT_OWNER" | "RESTAURANT_STAFF";
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
}

export interface StaffInvitationDto {
  id: string;
  email: string;
  restaurantId: string;
  role: string;
  status?: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
  expiresAt: string;
  acceptedAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
}

export interface AcceptStaffInvitationRequest {
  token: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;
}

export interface NotificationDto {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface UploadedImageDto {
  publicId: string;
  secureUrl: string;
  deliveryType?: "upload" | "authenticated";
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
  resourceType?: string;
}

export interface RestaurantReviewDto {
  id: string;
  targetType: "RESTAURANT" | "RIDER";
  orderId: string;
  rating: number;
  comment: string | null;
  customerDisplayName: string;
  moderationStatus: "PUBLISHED" | "FLAGGED" | "HIDDEN";
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedRestaurantReviewsDto {
  summary: {
    averageRating: number;
    ratingCount: number;
    distribution: { "1": number; "2": number; "3": number; "4": number; "5": number };
  };
  items: RestaurantReviewDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
