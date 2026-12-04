"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "../store/useAuthStore";
import { useRestaurantStore } from "../store/useRestaurantStore";
import { restaurantService } from "../services/restaurantService";
import { menuService } from "../services/menuService";
import { orderService } from "../services/orderService";
import { staffService } from "../services/staffService";
import { notificationService } from "../services/notificationService";
import type {
  CreateIdentityChangeRequest,
  CreateMenuCategoryRequest,
  CreateMenuItemRequest,
  CreateRestaurantRequest,
  ListOrdersParams,
  OperatingHourEntry,
  RestaurantAvailability,
  RestaurantDto,
  UpdateMenuCategoryRequest,
  UpdateMenuItemRequest,
  UpdateRestaurantRequest,
} from "../types/restaurant-portal";

export const restaurantQueryKeys = {
  mine: ["restaurants", "mine"] as const,
  detail: (id: string) => ["restaurants", "detail", id] as const,
  metrics: (id: string) => ["restaurants", "metrics", id] as const,
  operatingHours: (id: string) => ["restaurants", "operatingHours", id] as const,
  identityChangeRequests: (id: string) =>
    ["restaurants", "identityChangeRequests", id] as const,
  cuisines: ["taxonomy", "cuisines"] as const,
  globalCategories: (kind?: "FOOD" | "DRINK") =>
    ["taxonomy", "globalCategories", kind ?? "ALL"] as const,
  menu: (restaurantId: string) => ["menu", restaurantId] as const,
  orders: (params: ListOrdersParams) => ["orders", params] as const,
  orderDetail: (orderId: string) => ["orders", "detail", orderId] as const,
  staff: (restaurantId: string) => ["staff", restaurantId] as const,
  invitations: (restaurantId: string) => ["staff", "invitations", restaurantId] as const,
  notifications: ["notifications"] as const,
};

export function useMyRestaurants() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);

  return useQuery({
    queryKey: restaurantQueryKeys.mine,
    queryFn: () => restaurantService.listMine(),
    enabled: isAuthenticated && role === "RESTAURANT_STAFF",
  });
}

export function useActiveRestaurant(): {
  restaurants: RestaurantDto[];
  activeRestaurant: RestaurantDto | null;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
} {
  const query = useMyRestaurants();
  const activeRestaurantId = useRestaurantStore((s) => s.activeRestaurantId);
  const setActiveRestaurantId = useRestaurantStore((s) => s.setActiveRestaurantId);

  const restaurants = query.data ?? [];
  const matched =
    restaurants.find((r) => r.id === activeRestaurantId) ?? restaurants[0] ?? null;

  if (matched && matched.id !== activeRestaurantId) {
    // Schedule state update asynchronously to avoid updating Zustand during render
    queueMicrotask(() => {
      if (useRestaurantStore.getState().activeRestaurantId !== matched.id) {
        setActiveRestaurantId(matched.id);
      }
    });
  }

  return {
    restaurants,
    activeRestaurant: matched,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
  };
}

export function useRestaurantMetrics(restaurantId: string | null | undefined) {
  return useQuery({
    queryKey: restaurantQueryKeys.metrics(restaurantId ?? ""),
    queryFn: () => restaurantService.getMetrics(restaurantId ?? ""),
    enabled: Boolean(restaurantId),
    refetchInterval: 30_000,
  });
}

export function useOperatingHours(restaurantId: string | null | undefined) {
  return useQuery({
    queryKey: restaurantQueryKeys.operatingHours(restaurantId ?? ""),
    queryFn: () => restaurantService.getOperatingHours(restaurantId ?? ""),
    enabled: Boolean(restaurantId),
  });
}

export function useCuisines() {
  return useQuery({
    queryKey: restaurantQueryKeys.cuisines,
    queryFn: () => restaurantService.listCuisines(),
    staleTime: 5 * 60_000,
  });
}

export function useGlobalCategories(kind?: "FOOD" | "DRINK") {
  return useQuery({
    queryKey: restaurantQueryKeys.globalCategories(kind),
    queryFn: () => restaurantService.listGlobalCategories(kind),
    staleTime: 5 * 60_000,
  });
}

export function useCreateRestaurant() {
  const queryClient = useQueryClient();
  const setActiveRestaurantId = useRestaurantStore((s) => s.setActiveRestaurantId);

  return useMutation({
    mutationFn: (payload: CreateRestaurantRequest) => restaurantService.createRestaurant(payload),
    onSuccess: (created) => {
      setActiveRestaurantId(created.id);
      void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.mine });
    },
  });
}

export function useUpdateRestaurant(restaurantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateRestaurantRequest) =>
      restaurantService.updateRestaurant(restaurantId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.mine });
      void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.detail(restaurantId) });
      void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.metrics(restaurantId) });
    },
  });
}

export function useUpdateRestaurantAvailability(restaurantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { availability: RestaurantAvailability; manualClosure?: boolean }) =>
      restaurantService.updateAvailability(restaurantId, vars.availability, vars.manualClosure),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.mine });
      void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.metrics(restaurantId) });
    },
  });
}

export function useUpsertOperatingHours(restaurantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (hours: OperatingHourEntry[]) =>
      restaurantService.upsertOperatingHours(restaurantId, hours),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: restaurantQueryKeys.operatingHours(restaurantId),
      });
      void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.mine });
    },
  });
}

export function useRestaurantMenu(restaurantId: string | null | undefined) {
  return useQuery({
    queryKey: restaurantQueryKeys.menu(restaurantId ?? ""),
    queryFn: () => menuService.getMenu(restaurantId ?? ""),
    enabled: Boolean(restaurantId),
  });
}

export function useMenuMutations(restaurantId: string) {
  const queryClient = useQueryClient();
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.menu(restaurantId) });

  const createCategory = useMutation({
    mutationFn: (payload: CreateMenuCategoryRequest) =>
      menuService.createCategory(restaurantId, payload),
    onSuccess: invalidate,
  });

  const updateCategory = useMutation({
    mutationFn: (vars: { categoryId: string; payload: UpdateMenuCategoryRequest }) =>
      menuService.updateCategory(restaurantId, vars.categoryId, vars.payload),
    onSuccess: invalidate,
  });

  const deleteCategory = useMutation({
    mutationFn: (categoryId: string) => menuService.deleteCategory(restaurantId, categoryId),
    onSuccess: invalidate,
  });

  const createItem = useMutation({
    mutationFn: (payload: CreateMenuItemRequest) => menuService.createMenuItem(restaurantId, payload),
    onSuccess: invalidate,
  });

  const updateItem = useMutation({
    mutationFn: (vars: { itemId: string; payload: UpdateMenuItemRequest }) =>
      menuService.updateMenuItem(restaurantId, vars.itemId, vars.payload),
    onSuccess: invalidate,
  });

  const toggleItemAvailability = useMutation({
    mutationFn: (vars: { itemId: string; availability: "AVAILABLE" | "UNAVAILABLE" }) =>
      menuService.toggleItemAvailability(restaurantId, vars.itemId, vars.availability),
    onSuccess: invalidate,
  });

  const deleteItem = useMutation({
    mutationFn: (itemId: string) => menuService.deleteMenuItem(restaurantId, itemId),
    onSuccess: invalidate,
  });

  return {
    createCategory,
    updateCategory,
    deleteCategory,
    createItem,
    updateItem,
    toggleItemAvailability,
    deleteItem,
  };
}

export function useRestaurantOrders(params: ListOrdersParams, enabled = true) {
  return useQuery({
    queryKey: restaurantQueryKeys.orders(params),
    queryFn: () => orderService.listOrders(params),
    enabled: enabled && Boolean(params.restaurantId),
    refetchInterval: 15_000,
  });
}

export function useOrderDetail(orderId: string | null) {
  return useQuery({
    queryKey: restaurantQueryKeys.orderDetail(orderId ?? ""),
    queryFn: () => orderService.getOrderById(orderId ?? ""),
    enabled: Boolean(orderId),
  });
}

export function useOrderActions(restaurantId: string) {
  const queryClient = useQueryClient();
  const invalidate = (orderId?: string) => {
    void queryClient.invalidateQueries({ queryKey: ["orders"] });
    void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.metrics(restaurantId) });
    if (orderId) {
      void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.orderDetail(orderId) });
    }
  };

  const acceptOrder = useMutation({
    mutationFn: (orderId: string) => orderService.acceptOrder(orderId),
    onSuccess: (_, orderId) => invalidate(orderId),
  });

  const markOrderReady = useMutation({
    mutationFn: (orderId: string) => orderService.markOrderReady(orderId),
    onSuccess: (_, orderId) => invalidate(orderId),
  });

  const rejectOrder = useMutation({
    mutationFn: (vars: { orderId: string; reason: string }) =>
      orderService.rejectOrder(vars.orderId, vars.reason),
    onSuccess: (_, vars) => invalidate(vars.orderId),
  });

  return { acceptOrder, markOrderReady, rejectOrder };
}

export function useStaffList(restaurantId: string | null | undefined) {
  return useQuery({
    queryKey: restaurantQueryKeys.staff(restaurantId ?? ""),
    queryFn: () => staffService.listStaff(restaurantId ?? ""),
    enabled: Boolean(restaurantId),
  });
}

export function useStaffInvitations(restaurantId: string | null | undefined) {
  return useQuery({
    queryKey: restaurantQueryKeys.invitations(restaurantId ?? ""),
    queryFn: () => staffService.listInvitations(restaurantId ?? ""),
    enabled: Boolean(restaurantId),
  });
}

export function useStaffMutations(restaurantId: string) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.staff(restaurantId) });
    void queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.invitations(restaurantId) });
  };

  const inviteStaff = useMutation({
    mutationFn: (email: string) => staffService.inviteStaff(restaurantId, email),
    onSuccess: invalidate,
  });

  const revokeMembership = useMutation({
    mutationFn: (staffId: string) => staffService.revokeMembership(restaurantId, staffId),
    onSuccess: invalidate,
  });

  const revokeInvitation = useMutation({
    mutationFn: (invitationId: string) =>
      staffService.revokeInvitation(restaurantId, invitationId),
    onSuccess: invalidate,
  });

  return { inviteStaff, revokeMembership, revokeInvitation };
}

export function useNotifications() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: restaurantQueryKeys.notifications,
    queryFn: () => notificationService.listNotifications(),
    enabled: isAuthenticated,
    refetchInterval: 20_000,
  });
}

export function useNotificationMutations() {
  const queryClient = useQueryClient();
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: restaurantQueryKeys.notifications });

  const markAsRead = useMutation({
    mutationFn: (id: string) => notificationService.markAsRead(id),
    onSuccess: invalidate,
  });

  const markAllAsRead = useMutation({
    mutationFn: () => notificationService.markAllAsRead(),
    onSuccess: invalidate,
  });

  return { markAsRead, markAllAsRead };
}

export function useIdentityChangeRequests(restaurantId: string | null | undefined) {
  return useQuery({
    queryKey: restaurantQueryKeys.identityChangeRequests(restaurantId ?? ""),
    queryFn: () => restaurantService.listIdentityChangeRequests(restaurantId ?? ""),
    enabled: Boolean(restaurantId),
  });
}

export function useRequestIdentityChange(restaurantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateIdentityChangeRequest) =>
      restaurantService.requestIdentityChange(restaurantId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: restaurantQueryKeys.identityChangeRequests(restaurantId),
      });
    },
  });
}

export function useRestaurantSettlements(restaurantId: string | null | undefined, page = 1) {
  return useQuery({
    queryKey: ["restaurants", restaurantId ?? "", "settlements", page],
    queryFn: () => restaurantService.listSettlements(restaurantId ?? "", page),
    enabled: Boolean(restaurantId),
  });
}

export function useRestaurantSettlementDetail(
  restaurantId: string | null | undefined,
  settlementId: string | null
) {
  return useQuery({
    queryKey: ["restaurants", restaurantId ?? "", "settlements", "detail", settlementId ?? ""],
    queryFn: () => restaurantService.getSettlementDetail(restaurantId ?? "", settlementId ?? ""),
    enabled: Boolean(restaurantId && settlementId),
  });
}

export function useRestaurantBankAccounts(restaurantId: string | null | undefined) {
  return useQuery({
    queryKey: ["restaurants", restaurantId ?? "", "bank-accounts"],
    queryFn: () => restaurantService.listBankAccounts(restaurantId ?? ""),
    enabled: Boolean(restaurantId),
  });
}

export function useAvailableBanks() {
  return useQuery({
    queryKey: ["wallet", "banks"],
    queryFn: () => restaurantService.listBanks(),
    staleTime: 10 * 60_000,
  });
}

export function useAddRestaurantBankAccount(restaurantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { bankCode: string; accountNumber: string; idempotencyKey: string }) =>
      restaurantService.addBankAccount(
        restaurantId,
        { bankCode: vars.bankCode, accountNumber: vars.accountNumber },
        vars.idempotencyKey
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["restaurants", restaurantId, "bank-accounts"],
      });
    },
  });
}

export function useManagedRestaurantReviews(
  restaurantId: string | null | undefined,
  params?: { page?: number; limit?: number; rating?: number }
) {
  return useQuery({
    queryKey: [
      "restaurants",
      restaurantId ?? "",
      "reviews",
      params?.page ?? 1,
      params?.rating ?? "all",
    ],
    queryFn: () => restaurantService.getManagedReviews(restaurantId ?? "", params),
    enabled: Boolean(restaurantId),
  });
}
