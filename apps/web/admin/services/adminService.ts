"use client";

import { ApiClientError } from "@chovia/web-ui";
import { adminApi } from "./api";
import type {
  AdminBonusGrantDto,
  AdminCouponDto,
  AdminCuisineDto,
  AdminCustomerDto,
  AdminGlobalCategoryDto,
  AdminIdentityChangeRequestDto,
  AdminOrderDto,
  AdminOverviewDto,
  AdminPaymentDto,
  AdminPricingConfigsDto,
  AdminRefundDto,
  AdminRestaurantDto,
  AdminReviewDto,
  AdminRiderDto,
  AdminSettlementDto,
  AdminWalletRefundDto,
  AuditLogDto,
  PaginatedResponse,
  PaymentStatus,
  RefundStatus,
  RestaurantStatus,
  ReviewModerationStatus,
  ReviewTargetType,
  RiderKycApplicationDto,
  RiderKycStatus,
  RiderStatus,
  UserStatus,
} from "../types/admin-portal";

const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function readFileAsDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read file."));
    };
    reader.onerror = () => reject(new Error("Unable to read image file."));
    reader.readAsDataURL(file);
  });
}

export const adminService = {
  async getOverview(): Promise<AdminOverviewDto> {
    const { data } = await adminApi.get<AdminOverviewDto>("/admin/overview");
    return data;
  },

  async listRestaurants(params: {
    status?: RestaurantStatus;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminRestaurantDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminRestaurantDto>>(
      "/admin/restaurants",
      { params },
    );
    return data;
  },

  async updateRestaurantStatus(
    restaurantId: string,
    status: RestaurantStatus,
    reason?: string,
  ): Promise<{ status: string }> {
    const { data } = await adminApi.patch<{ status: string }>(
      `/admin/restaurants/${restaurantId}/status`,
      { status, ...(reason ? { reason } : {}) },
    );
    return data;
  },

  async listRiders(params: {
    status?: RiderStatus;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminRiderDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminRiderDto>>("/admin/riders", {
      params,
    });
    return data;
  },

  async updateRiderStatus(
    riderId: string,
    status: RiderStatus,
    reason?: string,
  ): Promise<{ status: string }> {
    const { data } = await adminApi.patch<{ status: string }>(`/admin/riders/${riderId}/status`, {
      status,
      ...(reason ? { reason } : {}),
    });
    return data;
  },

  async listKycApplications(params: {
    status?: RiderKycStatus;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<RiderKycApplicationDto>> {
    const { data } = await adminApi.get<PaginatedResponse<RiderKycApplicationDto>>(
      "/admin/riders/applications",
      { params },
    );
    return data;
  },

  async getKycApplicationById(id: string): Promise<RiderKycApplicationDto> {
    const { data } = await adminApi.get<RiderKycApplicationDto>(`/admin/riders/applications/${id}`);
    return data;
  },

  async approveKycApplication(id: string, notes?: string): Promise<RiderKycApplicationDto> {
    const { data } = await adminApi.post<RiderKycApplicationDto>(
      `/admin/riders/applications/${id}/approve`,
      notes ? { notes } : {},
    );
    return data;
  },

  async rejectKycApplication(
    id: string,
    reason: string,
    notes?: string,
  ): Promise<RiderKycApplicationDto> {
    const { data } = await adminApi.post<RiderKycApplicationDto>(
      `/admin/riders/applications/${id}/reject`,
      { reason, ...(notes ? { notes } : {}) },
    );
    return data;
  },

  async listCustomers(params: {
    status?: UserStatus;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminCustomerDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminCustomerDto>>("/admin/customers", {
      params,
    });
    return data;
  },

  async updateUserStatus(
    userId: string,
    status: UserStatus,
    reason?: string,
  ): Promise<{ id: string; status: string }> {
    const { data } = await adminApi.patch<{ id: string; status: string }>(
      `/admin/users/${userId}/status`,
      { status, ...(reason ? { reason } : {}) },
    );
    return data;
  },

  async listCuisines(): Promise<AdminCuisineDto[]> {
    const { data } = await adminApi.get<AdminCuisineDto[]>("/admin/cuisines");
    return data;
  },

  async createCuisine(payload: {
    name: string;
    imageUrl?: string | null;
    isActive: boolean;
  }): Promise<AdminCuisineDto> {
    const { data } = await adminApi.post<AdminCuisineDto>("/admin/cuisines", payload);
    return data;
  },

  async updateCuisine(
    cuisineId: string,
    payload: { name?: string; imageUrl?: string | null; isActive?: boolean },
  ): Promise<AdminCuisineDto> {
    const { data } = await adminApi.patch<AdminCuisineDto>(`/admin/cuisines/${cuisineId}`, payload);
    return data;
  },

  async listGlobalCategories(kind?: "FOOD" | "DRINK"): Promise<AdminGlobalCategoryDto[]> {
    const { data } = await adminApi.get<AdminGlobalCategoryDto[]>("/admin/categories", {
      params: kind ? { kind } : undefined,
    });
    return data;
  },

  async createGlobalCategory(payload: {
    name: string;
    slug?: string;
    kind: "FOOD" | "DRINK";
    description?: string | null;
    imageUrl?: string | null;
    sortOrder: number;
    isActive: boolean;
  }): Promise<AdminGlobalCategoryDto> {
    const { data } = await adminApi.post<AdminGlobalCategoryDto>("/admin/categories", payload);
    return data;
  },

  async updateGlobalCategory(
    categoryId: string,
    payload: {
      name?: string;
      slug?: string;
      kind?: "FOOD" | "DRINK";
      description?: string | null;
      imageUrl?: string | null;
      sortOrder?: number;
      isActive?: boolean;
    },
  ): Promise<AdminGlobalCategoryDto> {
    const { data } = await adminApi.patch<AdminGlobalCategoryDto>(
      `/admin/categories/${categoryId}`,
      payload,
    );
    return data;
  },

  async uploadTaxonomyImage(file: File, folder: "cuisines" | "categories"): Promise<string> {
    if (
      !ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])
    ) {
      throw new ApiClientError(
        400,
        "INVALID_FILE_TYPE",
        "Only JPG, PNG, and WEBP images are allowed.",
      );
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      throw new ApiClientError(400, "FILE_TOO_LARGE", "Image must be under 5 MB.");
    }
    const dataUri = await readFileAsDataUri(file);
    const { data } = await adminApi.post<{ secureUrl: string }>("/users/upload-image", {
      file: dataUri,
      folder,
      mimeType: file.type,
      fileSizeBytes: file.size,
    });
    return data.secureUrl;
  },

  async listOrders(params: {
    status?: string;
    paymentStatus?: PaymentStatus;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminOrderDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminOrderDto>>("/admin/orders", {
      params,
    });
    return data;
  },

  async getOrderById(orderId: string): Promise<AdminOrderDto> {
    const { data } = await adminApi.get<AdminOrderDto>(`/orders/${orderId}`);
    return data;
  },

  async cancelOrder(orderId: string, reason: string): Promise<AdminOrderDto> {
    const { data } = await adminApi.post<AdminOrderDto>(`/orders/${orderId}/cancel`, { reason });
    return data;
  },

  async listPayments(params: {
    status?: PaymentStatus;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminPaymentDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminPaymentDto>>("/admin/payments", {
      params,
    });
    return data;
  },

  async listRefunds(params: {
    status?: RefundStatus;
    orderId?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminRefundDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminRefundDto>>("/admin/refunds", {
      params,
    });
    return data;
  },

  async reconcilePayment(
    paymentId: string,
    reason: string,
  ): Promise<{ reconciled: boolean; status: string; reason?: string }> {
    const { data } = await adminApi.post<{ reconciled: boolean; status: string; reason?: string }>(
      `/admin/payments/${paymentId}/reconcile`,
      { reason },
    );
    return data;
  },

  async requestRefund(payload: {
    orderId: string;
    amountMinor?: number;
    reason?: string;
  }): Promise<AdminRefundDto> {
    const { data } = await adminApi.post<AdminRefundDto>("/payments/refund", payload);
    return data;
  },

  async listAuditLogs(params: {
    entityType?: string;
    action?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AuditLogDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AuditLogDto>>("/admin/audit-logs", {
      params,
    });
    return data;
  },

  async getPricingConfigsReadOnly(): Promise<AdminPricingConfigsDto> {
    const { data } = await adminApi.get<AdminPricingConfigsDto>("/admin/pricing-configs");
    return data;
  },

  async listIdentityChangeRequests(params: {
    status?: "PENDING" | "APPROVED" | "REJECTED";
    restaurantId?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminIdentityChangeRequestDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminIdentityChangeRequestDto>>(
      "/admin/identity-change-requests",
      { params },
    );
    return data;
  },

  async approveIdentityChangeRequest(
    requestId: string,
    notes?: string,
  ): Promise<AdminIdentityChangeRequestDto> {
    const { data } = await adminApi.post<AdminIdentityChangeRequestDto>(
      `/admin/identity-change-requests/${requestId}/approve`,
      notes ? { notes } : {},
    );
    return data;
  },

  async rejectIdentityChangeRequest(
    requestId: string,
    reason: string,
  ): Promise<AdminIdentityChangeRequestDto> {
    const { data } = await adminApi.post<AdminIdentityChangeRequestDto>(
      `/admin/identity-change-requests/${requestId}/reject`,
      { reason },
    );
    return data;
  },

  async updateDefaultCommissionRate(rateBps: number, idempotencyKey: string) {
    const { data } = await adminApi.put(
      "/admin/pricing-configs/restaurant-commission",
      { rateBps },
      { headers: { "Idempotency-Key": idempotencyKey } },
    );
    return data;
  },

  async updateRestaurantCommissionRate(
    restaurantId: string,
    rateBps: number,
    idempotencyKey: string,
  ) {
    const { data } = await adminApi.put(
      `/admin/restaurants/${restaurantId}/commission-config`,
      { rateBps },
      { headers: { "Idempotency-Key": idempotencyKey } },
    );
    return data;
  },

  async listSettlements(params: {
    restaurantId?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminSettlementDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminSettlementDto>>(
      "/admin/settlements",
      { params },
    );
    return data;
  },

  async generateWeeklySettlements(
    payload: { periodStart: string; periodEnd: string; restaurantId?: string },
    idempotencyKey: string,
  ) {
    const { data } = await adminApi.post("/admin/settlements/generate", payload, {
      headers: { "Idempotency-Key": idempotencyKey },
    });
    return data;
  },

  async approveSettlement(settlementId: string, reason: string): Promise<AdminSettlementDto> {
    const { data } = await adminApi.post<AdminSettlementDto>(
      `/admin/settlements/${settlementId}/approve`,
      { reason },
    );
    return data;
  },

  async rejectSettlement(settlementId: string, reason: string): Promise<AdminSettlementDto> {
    const { data } = await adminApi.post<AdminSettlementDto>(
      `/admin/settlements/${settlementId}/reject`,
      { reason },
    );
    return data;
  },

  async initiateSettlementPayout(
    settlementId: string,
    idempotencyKey: string,
    reason?: string,
  ): Promise<AdminSettlementDto> {
    const { data } = await adminApi.post<AdminSettlementDto>(
      `/admin/settlements/${settlementId}/payout`,
      reason ? { reason } : {},
      { headers: { "Idempotency-Key": idempotencyKey } },
    );
    return data;
  },

  async reconcileSettlement(settlementId: string, reason: string): Promise<AdminSettlementDto> {
    const { data } = await adminApi.post<AdminSettlementDto>(
      `/admin/settlements/${settlementId}/reconcile`,
      { reason },
    );
    return data;
  },

  async reconcileWithdrawal(
    withdrawalId: string,
    reason: string,
  ): Promise<{ id: string; status: string; providerStatus: string }> {
    const { data } = await adminApi.post<{ id: string; status: string; providerStatus: string }>(
      `/admin/withdrawals/${withdrawalId}/reconcile`,
      { reason },
    );
    return data;
  },

  async createWalletRefund(
    payload: {
      orderId: string;
      amountMinor: number;
      eligibilityType: "CUSTOMER_CHOICE" | "SERVICE_RECOVERY_EXCEPTION";
      reason: string;
    },
    idempotencyKey: string,
  ): Promise<AdminWalletRefundDto> {
    const { data } = await adminApi.post<AdminWalletRefundDto>("/admin/wallet-refunds", payload, {
      headers: { "Idempotency-Key": idempotencyKey },
    });
    return data;
  },

  async listWalletRefunds(params: {
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminWalletRefundDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminWalletRefundDto>>(
      "/admin/wallet-refunds",
      { params },
    );
    return data;
  },

  async approveWalletRefund(
    walletRefundId: string,
    reason: string,
  ): Promise<AdminWalletRefundDto> {
    const { data } = await adminApi.post<AdminWalletRefundDto>(
      `/admin/wallet-refunds/${walletRefundId}/approve`,
      { reason },
    );
    return data;
  },

  async rejectWalletRefund(
    walletRefundId: string,
    reason: string,
  ): Promise<AdminWalletRefundDto> {
    const { data } = await adminApi.post<AdminWalletRefundDto>(
      `/admin/wallet-refunds/${walletRefundId}/reject`,
      { reason },
    );
    return data;
  },

  async listBonuses(params: {
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminBonusGrantDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminBonusGrantDto>>("/admin/bonuses", {
      params,
    });
    return data;
  },

  async issueBonus(
    payload: {
      customerUserId: string;
      amountMinor: number;
      reason: string;
      fundingClassification: "PLATFORM_BONUS" | "SERVICE_RECOVERY_NONWITHDRAWABLE" | "MARKETING_CAMPAIGN";
      grantReference: string;
      expiresAt: string;
    },
    idempotencyKey: string,
  ): Promise<AdminBonusGrantDto> {
    const { data } = await adminApi.post<AdminBonusGrantDto>("/admin/bonuses", payload, {
      headers: { "Idempotency-Key": idempotencyKey },
    });
    return data;
  },

  async reverseBonus(bonusGrantId: string, reason: string): Promise<AdminBonusGrantDto> {
    const { data } = await adminApi.post<AdminBonusGrantDto>(
      `/admin/bonuses/${bonusGrantId}/reverse`,
      { reason },
    );
    return data;
  },

  async listCoupons(): Promise<{ items: AdminCouponDto[] }> {
    const { data } = await adminApi.get<{ items: AdminCouponDto[] }>("/admin/coupons");
    return data;
  },

  async createCoupon(payload: {
    code: string;
    name: string;
    discountType: "FIXED_MINOR" | "PERCENTAGE_BPS";
    discountValue: number;
    minOrderSubtotalMinor: number;
    expiresAt: string;
  }): Promise<AdminCouponDto> {
    const { data } = await adminApi.post<AdminCouponDto>("/admin/coupons", payload);
    return data;
  },

  async restoreCoupon(
    payload: {
      orderId: string;
      triggerType: "APPROVED_REFUND" | "QUALIFYING_CANCELLATION";
      reason: string;
    },
    idempotencyKey: string,
  ) {
    const { data } = await adminApi.post("/admin/coupons/restore", payload, {
      headers: { "Idempotency-Key": idempotencyKey },
    });
    return data;
  },

  async listReviews(params: {
    target?: "ALL" | ReviewTargetType;
    moderationStatus?: ReviewModerationStatus;
    rating?: number;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<AdminReviewDto>> {
    const { data } = await adminApi.get<PaginatedResponse<AdminReviewDto>>("/admin/reviews", {
      params,
    });
    return data;
  },

  async moderateReview(
    target: ReviewTargetType,
    reviewId: string,
    payload: { moderationStatus: ReviewModerationStatus; moderationNote?: string | null },
  ): Promise<AdminReviewDto> {
    const { data } = await adminApi.patch<AdminReviewDto>(
      `/admin/reviews/${target}/${reviewId}/moderation`,
      payload,
    );
    return data;
  },
};
