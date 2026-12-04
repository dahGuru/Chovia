export type RestaurantStatus = "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "SUSPENDED";
export type RestaurantAvailability = "OPEN" | "CLOSED" | "SUSPENDED";
export type RiderStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
export type RiderKycStatus = "PENDING" | "UNDER_REVIEW" | "APPROVED" | "REJECTED";
export type UserStatus = "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
export type PaymentStatus = "PENDING" | "SUCCESS" | "FAILED" | "ABANDONED";
export type RefundStatus = "REFUND_PENDING" | "PROCESSING" | "REFUNDED" | "FAILED";

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PlatformMetricsDto {
  users: {
    total: number;
    customers: number;
    riders: number;
    restaurantStaff: number;
  };
  restaurants: {
    total: number;
    active: number;
    pendingApproval: number;
  };
  orders: {
    total: number;
    delivered: number;
    cancelled: number;
    pending: number;
    gmvMinor: number;
    gmvFormatted: string;
  };
}

export interface AdminOverviewDto {
  metrics: PlatformMetricsDto;
  riders: {
    total: number;
    active: number;
    online: number;
    pendingKyc: number;
  };
  refunds: {
    totalCount: number;
    pendingOrProcessingCount: number;
    refundedTotalMinor: number;
    refundedTotalFormatted: string;
  };
  dailyTrend: Array<{
    date: string;
    ordersCount: number;
    gmvMinor: number;
  }>;
}

export interface AdminRestaurantDto {
  id: string;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  phone: string;
  email?: string | null;
  address: string;
  latitude: number;
  longitude: number;
  maxDeliveryDistanceKm: number;
  status: RestaurantStatus;
  availability: RestaurantAvailability;
  manualClosure: boolean;
  rejectionReason?: string | null;
  placeId?: string | null;
  ownerUserId?: string;
  owner?: {
    id: string;
    name: string;
    email: string;
    phone: string;
  } | null;
  cuisines: string[];
  staffCount: number;
  ordersCount: number;
  approvedAt?: string | null;
  suspendedAt?: string | null;
  createdAt: string;
}

export interface AdminRiderDto {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  userStatus: UserStatus;
  status: RiderStatus;
  kycStatus: RiderKycStatus | null;
  kycApplicationId: string | null;
  isOnline: boolean;
  isAvailable: boolean;
  operatingCity?: string | null;
  vehicleType?: string | null;
  vehiclePlateNumber?: string | null;
  lastLatitude?: number | null;
  lastLongitude?: number | null;
  lastLocationUpdatedAt?: string | null;
  deliveriesCount: number;
  createdAt: string;
}

export interface RiderDocumentDto {
  id: string;
  documentType: "GOVERNMENT_ID" | "DRIVER_LICENSE" | "VEHICLE_REGISTRATION" | "SELFIE";
  publicId: string;
  resourceType: string;
  deliveryType: string;
  format?: string | null;
  bytes?: number | null;
  signedAccessUrl: string;
  verifiedAt?: string | null;
}

export interface RiderKycApplicationDto {
  id: string;
  riderProfileId: string;
  userId?: string;
  email?: string;
  status: RiderKycStatus;
  riderStatus: RiderStatus;
  firstName: string;
  lastName: string;
  phone: string;
  operatingCity: string;
  homeAddress?: string | null;
  vehicleType: string;
  vehiclePlateNumber?: string | null;
  governmentIdType: string;
  governmentIdMasked: string;
  bankName: string;
  bankCode?: string | null;
  accountHolderName: string;
  bankAccountMasked: string;
  submittedAt: string;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  reviewNotes?: string | null;
  documents: RiderDocumentDto[];
}

export interface AdminCustomerDto {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  userStatus: UserStatus;
  emailVerified: boolean;
  phoneVerified: boolean;
  ordersCount: number;
  addressesCount: number;
  createdAt: string;
}

export interface AdminCuisineDto {
  id: string;
  name: string;
  imageUrl?: string | null;
  isActive: boolean;
  restaurantsCount?: number;
  createdAt: string;
}

export interface AdminGlobalCategoryDto {
  id: string;
  name: string;
  slug: string;
  kind: "FOOD" | "DRINK";
  description?: string | null;
  imageUrl?: string | null;
  sortOrder: number;
  isActive: boolean;
  menuItemsCount?: number;
  createdAt: string;
}

export interface AdminOrderItemDto {
  id: string;
  itemName: string;
  unitPriceMinor: number;
  unitPriceFormatted: string;
  quantity: number;
  lineTotalMinor: number;
  lineTotalFormatted: string;
}

export interface AdminOrderDto {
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
  restaurantCommissionRateBps?: number;
  restaurantCommissionFormatted?: string;
  restaurantNetMinor?: number;
  restaurantNetFormatted?: string;
  deliveryCommissionMinor?: number;
  deliveryCommissionFormatted?: string;
  riderEarningsMinor?: number;
  riderEarningsFormatted?: string;
  deliveryAddressText: string;
  deliveryDistanceKm?: number | null;
  deliveryStatus?: string | null;
  riderName?: string | null;
  refundedAmountMinor?: number;
  items: AdminOrderItemDto[];
  statusHistory?: Array<{
    id: string;
    fromStatus?: string | null;
    toStatus: string;
    reason?: string | null;
    createdAt: string;
  }>;
  paymentStatus?: string;
  rejectionReason?: string | null;
  cancelledReason?: string | null;
  createdAt: string;
}

export interface AdminPaymentDto {
  id: string;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  restaurantName: string;
  customerName: string | null;
  provider: string;
  providerReference: string;
  amountMinor: number;
  amountFormatted: string;
  currency: string;
  status: PaymentStatus;
  refundedAmountMinor: number;
  activeReservedRefundMinor: number;
  remainingRefundableMinor: number;
  paidAt?: string | null;
  attempts: Array<{
    reference: string;
    attemptNumber: number;
    status:
      "INITIALIZING" | "PENDING" | "SUCCESS" | "FAILED" | "ABANDONED" | "RECONCILIATION_REQUIRED";
    amountMinor: number;
    currency: string;
    completedAt: string | null;
  }>;
  createdAt: string;
}

export interface AdminRefundDto {
  id: string;
  orderId: string;
  orderNumber: string;
  amountMinor: number;
  amountFormatted: string;
  currency: string;
  status: RefundStatus;
  providerRefundId?: string | null;
  providerReference?: string | null;
  reason?: string | null;
  failureReason?: string | null;
  requestedAt: string;
  completedAt?: string | null;
}

export interface AuditLogDto {
  id: string;
  actorUserId?: string | null;
  actorName?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  createdAt: string;
}

export interface AdminPricingConfigsDto {
  readOnly: true;
  lockNotice: string;
  activeFormula: {
    baseDeliveryFeeMinor: number;
    perKmDeliveryFeeMinor: number;
    baseDeliveryRadiusKm: number;
    platformFeeEnabled: boolean;
    platformFeePercent: number;
    platformFeeMinimumMinor: number;
    restaurantCommissionPercent: number;
    deliveryCommissionPercent: number;
  };
  commissions: Array<{
    id: string;
    type: "RESTAURANT" | "DELIVERY";
    restaurantId?: string | null;
    rateBps?: number | null;
    amount: number;
    status: "ACTIVE" | "INACTIVE";
    effectiveFrom: string;
    effectiveTo?: string | null;
  }>;
  deliveryPricing: Array<{
    id: string;
    name: string;
    baseFeeMinor: number;
    perKmFeeMinor: number;
    minimumFeeMinor: number;
    maximumFeeMinor?: number | null;
    status: "ACTIVE" | "INACTIVE";
    effectiveFrom: string;
    effectiveTo?: string | null;
  }>;
}

export type IdentityChangeRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface AdminIdentityChangeRequestDto {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  requestedByUserId: string;
  requestedByName?: string | null;
  status: IdentityChangeRequestStatus;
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

export interface AdminSettlementDto {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  periodStart: string;
  periodEnd: string;
  grossMinor: number;
  commissionMinor: number;
  adjustmentMinor: number;
  netPayableMinor: number;
  currency: string;
  status: string;
  payoutReference: string | null;
  providerTransferCode: string | null;
  bankAccountId: string | null;
  ledgerTransactionId: string | null;
  reviewReason: string | null;
  failureReason: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  processedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  lineCount?: number;
}

export interface AdminWalletRefundDto {
  id: string;
  orderId: string;
  orderNumber?: string;
  paymentId: string;
  customerUserId: string;
  customerName?: string;
  amountMinor: number;
  currency: string;
  status: string;
  eligibilityType: string;
  reason: string;
  reviewReason: string | null;
  failureReason: string | null;
  ledgerTransactionId: string | null;
  createdAt: string;
  creditedAt: string | null;
}

export interface AdminBonusGrantDto {
  id: string;
  customerUserId: string;
  customerName?: string;
  amountMinor: number;
  remainingMinor: number;
  currency: string;
  reason: string;
  fundingClassification: string;
  grantReference: string;
  status: string;
  expiresAt: string;
  createdAt: string;
}

export interface AdminCouponDto {
  id: string;
  code: string;
  name: string;
  discountType: string;
  discountValue: number;
  maxDiscountMinor: number | null;
  minOrderSubtotalMinor: number;
  fundingSource: string;
  maxTotalRedemptions: number | null;
  maxPerCustomer: number;
  isActive: boolean;
  startsAt: string;
  expiresAt: string;
  createdAt: string;
}

export type ReviewTargetType = "RESTAURANT" | "RIDER";
export type ReviewModerationStatus = "PUBLISHED" | "FLAGGED" | "HIDDEN";

export interface AdminReviewDto {
  id: string;
  targetType: ReviewTargetType;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  restaurantId: string | null;
  restaurantName: string | null;
  riderId: string | null;
  riderName: string | null;
  rating: number;
  comment: string | null;
  editCount: number;
  moderationStatus: ReviewModerationStatus;
  moderationNote: string | null;
  moderatedByUserId: string | null;
  moderatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
