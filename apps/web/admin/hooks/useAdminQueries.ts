"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAdminAuthStore } from "../store/useAuthStore";
import { adminService } from "../services/adminService";
import type {
  PaymentStatus,
  RefundStatus,
  RestaurantStatus,
  RiderKycStatus,
  RiderStatus,
  UserStatus,
} from "../types/admin-portal";

export const adminQueryKeys = {
  overview: ["admin", "overview"] as const,
  restaurants: (params: Record<string, unknown>) => ["admin", "restaurants", params] as const,
  riders: (params: Record<string, unknown>) => ["admin", "riders", params] as const,
  kycApplications: (params: Record<string, unknown>) => ["admin", "kyc", params] as const,
  kycDetail: (id: string) => ["admin", "kyc", "detail", id] as const,
  customers: (params: Record<string, unknown>) => ["admin", "customers", params] as const,
  cuisines: ["admin", "cuisines"] as const,
  globalCategories: (kind?: "FOOD" | "DRINK") =>
    ["admin", "globalCategories", kind ?? "ALL"] as const,
  orders: (params: Record<string, unknown>) => ["admin", "orders", params] as const,
  orderDetail: (id: string) => ["admin", "orders", "detail", id] as const,
  payments: (params: Record<string, unknown>) => ["admin", "payments", params] as const,
  refunds: (params: Record<string, unknown>) => ["admin", "refunds", params] as const,
  auditLogs: (params: Record<string, unknown>) => ["admin", "auditLogs", params] as const,
  pricingConfigs: ["admin", "pricingConfigs"] as const,
  identityChangeRequests: (params: Record<string, unknown>) =>
    ["admin", "identityChangeRequests", params] as const,
};

function useIsAdminReady(): boolean {
  const isAuthenticated = useAdminAuthStore((s) => s.isAuthenticated);
  const role = useAdminAuthStore((s) => s.user?.role);
  return isAuthenticated && role === "ADMIN";
}

export function useAdminOverview() {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.overview,
    queryFn: () => adminService.getOverview(),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useAdminRestaurants(params: {
  status?: RestaurantStatus;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.restaurants(params),
    queryFn: () => adminService.listRestaurants(params),
    enabled,
  });
}

export function useUpdateRestaurantStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { restaurantId: string; status: RestaurantStatus; reason?: string }) =>
      adminService.updateRestaurantStatus(vars.restaurantId, vars.status, vars.reason),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "restaurants"] });
      void qc.invalidateQueries({ queryKey: adminQueryKeys.overview });
      void qc.invalidateQueries({ queryKey: ["admin", "auditLogs"] });
    },
  });
}

export function useAdminRiders(params: {
  status?: RiderStatus;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.riders(params),
    queryFn: () => adminService.listRiders(params),
    enabled,
    refetchInterval: 15_000,
  });
}

export function useUpdateRiderStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { riderId: string; status: RiderStatus; reason?: string }) =>
      adminService.updateRiderStatus(vars.riderId, vars.status, vars.reason),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "riders"] });
      void qc.invalidateQueries({ queryKey: adminQueryKeys.overview });
      void qc.invalidateQueries({ queryKey: ["admin", "auditLogs"] });
    },
  });
}

export function useKycApplications(params: {
  status?: RiderKycStatus;
  page?: number;
  limit?: number;
}) {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.kycApplications(params),
    queryFn: () => adminService.listKycApplications(params),
    enabled,
  });
}

export function useKycApplicationDetail(id: string | null) {
  const enabled = useIsAdminReady() && Boolean(id);
  return useQuery({
    queryKey: adminQueryKeys.kycDetail(id ?? ""),
    queryFn: () => adminService.getKycApplicationById(id ?? ""),
    enabled,
  });
}

export function useKycMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["admin", "kyc"] });
    void qc.invalidateQueries({ queryKey: ["admin", "riders"] });
    void qc.invalidateQueries({ queryKey: adminQueryKeys.overview });
    void qc.invalidateQueries({ queryKey: ["admin", "auditLogs"] });
  };

  const approve = useMutation({
    mutationFn: (vars: { id: string; notes?: string }) =>
      adminService.approveKycApplication(vars.id, vars.notes),
    onSuccess: invalidate,
  });

  const reject = useMutation({
    mutationFn: (vars: { id: string; reason: string; notes?: string }) =>
      adminService.rejectKycApplication(vars.id, vars.reason, vars.notes),
    onSuccess: invalidate,
  });

  return { approve, reject };
}

export function useAdminCustomers(params: {
  status?: UserStatus;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.customers(params),
    queryFn: () => adminService.listCustomers(params),
    enabled,
  });
}

export function useUpdateUserStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { userId: string; status: UserStatus; reason?: string }) =>
      adminService.updateUserStatus(vars.userId, vars.status, vars.reason),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "customers"] });
      void qc.invalidateQueries({ queryKey: ["admin", "riders"] });
      void qc.invalidateQueries({ queryKey: ["admin", "auditLogs"] });
    },
  });
}

export function useAdminCuisines() {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.cuisines,
    queryFn: () => adminService.listCuisines(),
    enabled,
  });
}

export function useAdminGlobalCategories(kind?: "FOOD" | "DRINK") {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.globalCategories(kind),
    queryFn: () => adminService.listGlobalCategories(kind),
    enabled,
  });
}

export function useTaxonomyMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: adminQueryKeys.cuisines });
    void qc.invalidateQueries({ queryKey: ["admin", "globalCategories"] });
    void qc.invalidateQueries({ queryKey: ["admin", "auditLogs"] });
  };

  const createCuisine = useMutation({
    mutationFn: (payload: { name: string; imageUrl?: string | null; isActive: boolean }) =>
      adminService.createCuisine(payload),
    onSuccess: invalidate,
  });

  const updateCuisine = useMutation({
    mutationFn: (vars: {
      id: string;
      payload: { name?: string; imageUrl?: string | null; isActive?: boolean };
    }) => adminService.updateCuisine(vars.id, vars.payload),
    onSuccess: invalidate,
  });

  const createCategory = useMutation({
    mutationFn: (payload: {
      name: string;
      slug?: string;
      kind: "FOOD" | "DRINK";
      description?: string | null;
      imageUrl?: string | null;
      sortOrder: number;
      isActive: boolean;
    }) => adminService.createGlobalCategory(payload),
    onSuccess: invalidate,
  });

  const updateCategory = useMutation({
    mutationFn: (vars: {
      id: string;
      payload: {
        name?: string;
        slug?: string;
        kind?: "FOOD" | "DRINK";
        description?: string | null;
        imageUrl?: string | null;
        sortOrder?: number;
        isActive?: boolean;
      };
    }) => adminService.updateGlobalCategory(vars.id, vars.payload),
    onSuccess: invalidate,
  });

  return { createCuisine, updateCuisine, createCategory, updateCategory };
}

export function useAdminOrders(params: {
  status?: string;
  paymentStatus?: PaymentStatus;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.orders(params),
    queryFn: () => adminService.listOrders(params),
    enabled,
    refetchInterval: 20_000,
  });
}

export function useAdminOrderDetail(orderId: string | null) {
  const enabled = useIsAdminReady() && Boolean(orderId);
  return useQuery({
    queryKey: adminQueryKeys.orderDetail(orderId ?? ""),
    queryFn: () => adminService.getOrderById(orderId ?? ""),
    enabled,
  });
}

export function useAdminCancelOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { orderId: string; reason: string }) =>
      adminService.cancelOrder(vars.orderId, vars.reason),
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      void qc.invalidateQueries({ queryKey: adminQueryKeys.orderDetail(vars.orderId) });
      void qc.invalidateQueries({ queryKey: adminQueryKeys.overview });
      void qc.invalidateQueries({ queryKey: ["admin", "auditLogs"] });
    },
  });
}

export function useAdminPayments(params: {
  status?: PaymentStatus;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.payments(params),
    queryFn: () => adminService.listPayments(params),
    enabled,
  });
}

export function useAdminRefunds(params: {
  status?: RefundStatus;
  orderId?: string;
  page?: number;
  limit?: number;
}) {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.refunds(params),
    queryFn: () => adminService.listRefunds(params),
    enabled,
  });
}

export function useRequestRefund() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { orderId: string; amountMinor?: number; reason?: string }) =>
      adminService.requestRefund(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "payments"] });
      void qc.invalidateQueries({ queryKey: ["admin", "refunds"] });
      void qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      void qc.invalidateQueries({ queryKey: adminQueryKeys.overview });
      void qc.invalidateQueries({ queryKey: ["admin", "auditLogs"] });
    },
  });
}

export function useAuditLogs(params: {
  entityType?: string;
  action?: string;
  page?: number;
  limit?: number;
}) {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.auditLogs(params),
    queryFn: () => adminService.listAuditLogs(params),
    enabled,
  });
}

export function useAdminPricingConfigs() {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.pricingConfigs,
    queryFn: () => adminService.getPricingConfigsReadOnly(),
    enabled,
  });
}

export function useIdentityChangeRequests(params: {
  status?: "PENDING" | "APPROVED" | "REJECTED";
  restaurantId?: string;
  page?: number;
  limit?: number;
}) {
  const enabled = useIsAdminReady();
  return useQuery({
    queryKey: adminQueryKeys.identityChangeRequests(params),
    queryFn: () => adminService.listIdentityChangeRequests(params),
    enabled,
  });
}

export function useApproveIdentityChangeRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { requestId: string; notes?: string }) =>
      adminService.approveIdentityChangeRequest(vars.requestId, vars.notes),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "identityChangeRequests"] });
      void qc.invalidateQueries({ queryKey: ["admin", "restaurants"] });
      void qc.invalidateQueries({ queryKey: ["admin", "auditLogs"] });
    },
  });
}

export function useRejectIdentityChangeRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { requestId: string; reason: string }) =>
      adminService.rejectIdentityChangeRequest(vars.requestId, vars.reason),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "identityChangeRequests"] });
      void qc.invalidateQueries({ queryKey: ["admin", "auditLogs"] });
    },
  });
}
