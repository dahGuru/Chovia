import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { accountService, type UpdateUserRequestDto } from "../services/accountService";
import {
  addressService,
  type CreateAddressRequestDto,
  type UpdateAddressRequestDto,
} from "../services/addressService";
import { cartService, type AddCartItemRequestDto, type CartResponseDto } from "../services/cartService";
import { orderService, type CheckoutRequestDto } from "../services/orderService";
import { paymentService, type InitializePaymentRequestDto } from "../services/paymentService";
import { restaurantService, type ListRestaurantsQuery } from "../services/restaurantService";
import { reviewService, type ReviewPayload } from "../services/reviewService";
import { taxonomyService } from "../services/taxonomyService";
import { useAuthStore } from "../store/useAuthStore";
import { useLocationStore } from "../store/useLocationStore";

export const queryKeys = {
  restaurants: (q?: ListRestaurantsQuery) => ["restaurants", q] as const,
  restaurant: (id: string) => ["restaurant", id] as const,
  menu: (restaurantId: string) => ["menu", restaurantId] as const,
  cuisines: ["taxonomy", "cuisines"] as const,
  cart: (addressId?: string | null) => ["cart", addressId ?? "default"] as const,
  addresses: ["addresses"] as const,
  orders: (status?: string) => ["orders", status ?? "all"] as const,
  order: (id: string) => ["order", id] as const,
  tracking: (orderId: string) => ["tracking", orderId] as const,
  favorites: ["favorites"] as const,
  notifications: ["notifications"] as const,
  profile: ["profile"] as const,
  orderReviews: (orderId: string) => ["orderReviews", orderId] as const,
  restaurantReviews: (restaurantId: string, page = 1) =>
    ["restaurantReviews", restaurantId, page] as const,
};

export function useCuisines() {
  return useQuery({
    queryKey: queryKeys.cuisines,
    queryFn: () => taxonomyService.listCuisines(),
    staleTime: 2 * 60_000,
  });
}

export function useRestaurants(query?: ListRestaurantsQuery) {
  return useQuery({
    queryKey: queryKeys.restaurants(query),
    queryFn: () => restaurantService.list(query),
  });
}

export function useRestaurant(id: string) {
  return useQuery({
    queryKey: queryKeys.restaurant(id),
    queryFn: () => restaurantService.getById(id),
    enabled: Boolean(id),
  });
}

export function useRestaurantMenu(restaurantId: string) {
  return useQuery({
    queryKey: queryKeys.menu(restaurantId),
    queryFn: () => restaurantService.getMenu(restaurantId),
    enabled: Boolean(restaurantId),
  });
}

export function useCart(addressId?: string | null) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.cart(addressId),
    queryFn: () => cartService.getCart(addressId ?? undefined),
    enabled: isAuthenticated,
  });
}

function formatNgn(minor: number): string {
  return `NGN ${(minor / 100).toFixed(2)}`;
}

function applyOptimisticCartPricing(cart: CartResponseDto, items: CartResponseDto["items"]): CartResponseDto {
  let subtotalMinor = 0;
  let itemCount = 0;
  for (const item of items) {
    subtotalMinor += item.itemTotalMinor;
    itemCount += item.quantity;
  }
  const deliveryFeeMinor = items.length > 0 ? cart.pricing.deliveryFeeMinor : 0;
  // Preserve server's platformFee policy ratio when optimistic (0 when platformFeeMinor was 0)
  const platformFeeMinor =
    items.length === 0
      ? 0
      : cart.pricing.platformFeeMinor === 0
        ? 0
        : Math.max(10_000, Math.round(subtotalMinor * 0.03));
  const totalMinor = subtotalMinor + deliveryFeeMinor + platformFeeMinor;

  return {
    ...cart,
    restaurantId: items.length > 0 ? (cart.restaurantId ?? null) : null,
    restaurantName: items.length > 0 ? (cart.restaurantName ?? null) : null,
    items,
    itemCount,
    pricing: {
      ...cart.pricing,
      subtotalMinor,
      subtotalFormatted: formatNgn(subtotalMinor),
      deliveryFeeMinor,
      deliveryFeeFormatted: formatNgn(deliveryFeeMinor),
      platformFeeMinor,
      platformFeeFormatted: formatNgn(platformFeeMinor),
      totalMinor,
      totalFormatted: formatNgn(totalMinor),
    },
  };
}

export interface AddToCartInput extends AddCartItemRequestDto {
  optimistic?: {
    name: string;
    priceMinor: number;
    imageUrl?: string | null;
    restaurantId: string;
    restaurantName: string;
  };
}

export function useAddToCart() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["cart-mutation"],
    mutationFn: (input: AddToCartInput) => {
      const addressId = useLocationStore.getState().selectedAddressId ?? undefined;
      return cartService.addItem(
        {
          menuItemId: input.menuItemId,
          ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
          ...(input.clearCartIfDifferentRestaurant !== undefined
            ? { clearCartIfDifferentRestaurant: input.clearCartIfDifferentRestaurant }
            : {}),
        },
        addressId
      );
    },
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: ["cart"] });
      const previousCarts = qc.getQueriesData<CartResponseDto>({ queryKey: ["cart"] });
      const deltaQty = input.quantity ?? 1;

      for (const [key, current] of previousCarts) {
        if (!current) continue;
        const existing = current.items.find((it) => it.menuItemId === input.menuItemId);
        if (existing && !input.clearCartIfDifferentRestaurant) {
          const nextItems = current.items.map((it) => {
            if (it.menuItemId !== input.menuItemId) return it;
            const nextQty = it.quantity + deltaQty;
            const nextTotal = it.priceMinor * nextQty;
            return {
              ...it,
              quantity: nextQty,
              itemTotalMinor: nextTotal,
              itemTotalFormatted: formatNgn(nextTotal),
            };
          });
          qc.setQueryData<CartResponseDto>(key, applyOptimisticCartPricing(current, nextItems));
        } else if (input.optimistic) {
          const itemTotalMinor = input.optimistic.priceMinor * deltaQty;
          const optimisticItem: CartResponseDto["items"][number] = {
            id: `optimistic-${input.menuItemId}`,
            menuItemId: input.menuItemId,
            name: input.optimistic.name,
            priceMinor: input.optimistic.priceMinor,
            priceFormatted: formatNgn(input.optimistic.priceMinor),
            quantity: deltaQty,
            itemTotalMinor,
            itemTotalFormatted: formatNgn(itemTotalMinor),
            imageUrl: input.optimistic.imageUrl ?? null,
            availability: "AVAILABLE",
          };
          const baseItems = input.clearCartIfDifferentRestaurant ? [] : current.items;
          const nextCart = applyOptimisticCartPricing(
            {
              ...current,
              restaurantId: input.optimistic.restaurantId,
              restaurantName: input.optimistic.restaurantName,
            },
            [...baseItems, optimisticItem]
          );
          qc.setQueryData<CartResponseDto>(key, nextCart);
        }
      }

      return { previousCarts };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previousCarts) {
        for (const [key, data] of ctx.previousCarts) {
          qc.setQueryData(key, data);
        }
      }
    },
    onSuccess: (serverCart) => {
      if (qc.isMutating({ mutationKey: ["cart-mutation"] }) <= 1) {
        qc.setQueriesData<CartResponseDto>({ queryKey: ["cart"] }, serverCart);
      }
    },
  });
}

export function useUpdateCartItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["cart-mutation"],
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) => {
      const addressId = useLocationStore.getState().selectedAddressId ?? undefined;
      return cartService.updateItemQuantity(itemId, quantity, addressId);
    },
    onMutate: async ({ itemId, quantity }) => {
      await qc.cancelQueries({ queryKey: ["cart"] });
      const previousCarts = qc.getQueriesData<CartResponseDto>({ queryKey: ["cart"] });

      for (const [key, current] of previousCarts) {
        if (!current) continue;
        const nextItems = current.items.map((it) => {
          if (it.id !== itemId) return it;
          const nextTotal = it.priceMinor * quantity;
          return {
            ...it,
            quantity,
            itemTotalMinor: nextTotal,
            itemTotalFormatted: formatNgn(nextTotal),
          };
        });
        qc.setQueryData<CartResponseDto>(key, applyOptimisticCartPricing(current, nextItems));
      }

      return { previousCarts };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previousCarts) {
        for (const [key, data] of ctx.previousCarts) {
          qc.setQueryData(key, data);
        }
      }
    },
    onSuccess: (serverCart) => {
      if (qc.isMutating({ mutationKey: ["cart-mutation"] }) <= 1) {
        qc.setQueriesData<CartResponseDto>({ queryKey: ["cart"] }, serverCart);
      }
    },
  });
}

export function useRemoveCartItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["cart-mutation"],
    mutationFn: (itemId: string) => {
      const addressId = useLocationStore.getState().selectedAddressId ?? undefined;
      return cartService.removeItem(itemId, addressId);
    },
    onMutate: async (itemId) => {
      await qc.cancelQueries({ queryKey: ["cart"] });
      const previousCarts = qc.getQueriesData<CartResponseDto>({ queryKey: ["cart"] });

      for (const [key, current] of previousCarts) {
        if (!current) continue;
        const nextItems = current.items.filter((it) => it.id !== itemId);
        qc.setQueryData<CartResponseDto>(key, applyOptimisticCartPricing(current, nextItems));
      }

      return { previousCarts };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previousCarts) {
        for (const [key, data] of ctx.previousCarts) {
          qc.setQueryData(key, data);
        }
      }
    },
    onSuccess: (serverCart) => {
      if (qc.isMutating({ mutationKey: ["cart-mutation"] }) <= 1) {
        qc.setQueriesData<CartResponseDto>({ queryKey: ["cart"] }, serverCart);
      }
    },
  });
}

export function useClearCart() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["cart-mutation"],
    mutationFn: () => cartService.clearCart(),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: ["cart"] });
      const previousCarts = qc.getQueriesData<CartResponseDto>({ queryKey: ["cart"] });

      for (const [key, current] of previousCarts) {
        if (!current) continue;
        qc.setQueryData<CartResponseDto>(key, applyOptimisticCartPricing(current, []));
      }

      return { previousCarts };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previousCarts) {
        for (const [key, data] of ctx.previousCarts) {
          qc.setQueryData(key, data);
        }
      }
    },
    onSuccess: (serverCart) => {
      qc.setQueriesData<CartResponseDto>({ queryKey: ["cart"] }, serverCart);
    },
  });
}

export function useAddresses() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.addresses,
    queryFn: () => addressService.list(),
    enabled: isAuthenticated,
  });
}

export function useCreateAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateAddressRequestDto) => addressService.create(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.addresses });
      void qc.invalidateQueries({ queryKey: ["cart"] });
    },
  });
}

export function useUpdateAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateAddressRequestDto }) =>
      addressService.update(id, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.addresses });
    },
  });
}

export function useSetDefaultAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => addressService.setDefault(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.addresses });
      void qc.invalidateQueries({ queryKey: ["cart"] });
    },
  });
}

export function useDeleteAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => addressService.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.addresses });
    },
  });
}

export function useOrders(status?: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.orders(status),
    queryFn: () => orderService.list(status ? { status } : undefined),
    enabled: isAuthenticated,
  });
}

export function useOrder(id: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.order(id),
    queryFn: () => orderService.getById(id),
    enabled: isAuthenticated && Boolean(id),
    refetchInterval: 15_000,
  });
}

export function useDeliveryTracking(orderId: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.tracking(orderId),
    queryFn: () => orderService.trackDelivery(orderId),
    enabled: isAuthenticated && Boolean(orderId),
    refetchInterval: (query) => {
      const status = query.state.data?.deliveryStatus;
      if (status === "ASSIGNED" || status === "OUT_FOR_DELIVERY") {
        return 5_000;
      }
      return 15_000;
    },
  });
}

export function useCheckout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CheckoutRequestDto) => orderService.checkout(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cart"] });
      void qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

export function useCancelOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => orderService.cancel(id, reason),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: queryKeys.order(vars.id) });
    },
  });
}

export function useInitializePayment() {
  return useMutation({
    mutationFn: (payload: InitializePaymentRequestDto) => paymentService.initialize(payload),
  });
}

export function useVerifyPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reference: string) => paymentService.verify(reference),
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: queryKeys.order(data.orderId) });
    },
  });
}

export function useFavorites() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.favorites,
    queryFn: () => accountService.listFavorites(),
    enabled: isAuthenticated,
  });
}

export function useToggleFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (menuItemId: string) => accountService.toggleFavorite(menuItemId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.favorites });
    },
  });
}

export function useNotifications() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => accountService.listNotifications(),
    enabled: isAuthenticated,
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => accountService.markNotificationRead(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => accountService.markAllNotificationsRead(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  const hydrate = useAuthStore((s) => s.hydrate);
  return useMutation({
    mutationFn: (payload: UpdateUserRequestDto) => accountService.updateProfile(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.profile });
      void hydrate();
    },
  });
}

export function useOrderReviews(orderId: string, enabled = true) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.orderReviews(orderId),
    queryFn: () => reviewService.getOrderReviews(orderId),
    enabled: isAuthenticated && Boolean(orderId) && enabled,
  });
}

export function useRestaurantReviews(restaurantId: string, page = 1, limit = 10) {
  return useQuery({
    queryKey: queryKeys.restaurantReviews(restaurantId, page),
    queryFn: () => reviewService.listRestaurantReviews(restaurantId, { page, limit }),
    enabled: Boolean(restaurantId),
  });
}

export function useSubmitRestaurantReview(orderId: string, restaurantId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReviewPayload) => reviewService.submitRestaurantReview(orderId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.orderReviews(orderId) });
      void qc.invalidateQueries({ queryKey: ["restaurants"] });
      if (restaurantId) {
        void qc.invalidateQueries({ queryKey: queryKeys.restaurant(restaurantId) });
        void qc.invalidateQueries({ queryKey: ["restaurantReviews", restaurantId] });
      }
    },
  });
}

export function useEditRestaurantReview(orderId: string, restaurantId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReviewPayload) => reviewService.editRestaurantReview(orderId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.orderReviews(orderId) });
      void qc.invalidateQueries({ queryKey: ["restaurants"] });
      if (restaurantId) {
        void qc.invalidateQueries({ queryKey: queryKeys.restaurant(restaurantId) });
        void qc.invalidateQueries({ queryKey: ["restaurantReviews", restaurantId] });
      }
    },
  });
}

export function useSubmitRiderReview(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReviewPayload) => reviewService.submitRiderReview(orderId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.orderReviews(orderId) });
    },
  });
}

export function useEditRiderReview(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReviewPayload) => reviewService.editRiderReview(orderId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.orderReviews(orderId) });
    },
  });
}
