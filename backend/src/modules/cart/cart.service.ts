import { prisma } from "../../database/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../common/errors/api-error.js";
import {
  formatCurrency,
  CURRENCY,
  calculatePlatformFee,
  BASE_DELIVERY_FEE_MINOR,
  calculateDeliveryFee,
} from "../../utils/money.js";
import { calculateHaversineDistanceKm } from "../../utils/geo.js";
import type {
  AddCartItemRequestDto,
  UpdateCartItemRequestDto,
  CartResponseDto,
  CartItemResponseDto,
} from "./dto/cart.dto.js";

interface CartContext {
  cartId: string;
  customerId: string;
  restaurantId: string | null;
}

interface CartItemRow {
  id: string;
  menuItemId: string;
  quantity: number;
  menuItem: {
    name: string;
    price: unknown;
    imageUrl: string | null;
    availability: "AVAILABLE" | "UNAVAILABLE";
  };
}

interface RestaurantCoords {
  name: string;
  latitude: unknown;
  longitude: unknown;
}

const CART_ITEMS_SELECT = {
  id: true,
  menuItemId: true,
  quantity: true,
  menuItem: {
    select: {
      name: true,
      price: true,
      imageUrl: true,
      availability: true,
    },
  },
} as const;

export class CartService {
  // Immutable per-user identity cache (userId -> { cartId, customerId }) to avoid repeated lookups
  private readonly cartIdentityCache = new Map<string, { cartId: string; customerId: string }>();
  // In-process per-cart mutex so concurrent taps serialize before starting a DB transaction timeout
  private readonly cartLocks = new Map<string, Promise<void>>();

  private async withCartLock<T>(cartId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.cartLocks.get(cartId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => current, () => current);
    this.cartLocks.set(cartId, chained);

    await previous.catch(() => undefined);
    try {
      return await work();
    } finally {
      release();
      if (this.cartLocks.get(cartId) === chained) {
        this.cartLocks.delete(cartId);
      }
    }
  }
  // In-process per-user serialization queue so rapid taps wait in memory before opening a DB transaction
  private readonly userMutationQueue = new Map<string, Promise<unknown>>();

  private async withUserLock<T>(userId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.userMutationQueue.get(userId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(work);
    this.userMutationQueue.set(userId, next);
    try {
      return await next;
    } finally {
      if (this.userMutationQueue.get(userId) === next) {
        this.userMutationQueue.delete(userId);
      }
    }
  }

  private setCachedIdentity(userId: string, identity: { cartId: string; customerId: string }) {
    if (this.cartIdentityCache.size >= 5000) {
      const oldestKey = this.cartIdentityCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cartIdentityCache.delete(oldestKey);
      }
    }
    this.cartIdentityCache.set(userId, identity);
  }

  /**
   * Resolves the customer's cart ID and customerId with an in-memory cache hit
   * or a single read query in the common case, falling back to creation on first access.
   */
  private async ensureCartContext(userId: string): Promise<CartContext> {
    const cached = this.cartIdentityCache.get(userId);
    if (cached) {
      return {
        cartId: cached.cartId,
        customerId: cached.customerId,
        restaurantId: null,
      };
    }

    const existingProfile = await prisma.customerProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        cart: {
          select: {
            id: true,
            restaurantId: true,
          },
        },
      },
    });

    if (existingProfile?.cart) {
      this.setCachedIdentity(userId, {
        cartId: existingProfile.cart.id,
        customerId: existingProfile.id,
      });
      return {
        cartId: existingProfile.cart.id,
        customerId: existingProfile.id,
        restaurantId: existingProfile.cart.restaurantId,
      };
    }

    let customerId = existingProfile?.id;
    if (!customerId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true },
      });
      const parts = (user?.name || "Customer").split(" ");
      const firstName = parts[0] || "Customer";
      const lastName = parts.slice(1).join(" ") || "Customer";

      const profile = await prisma.customerProfile.upsert({
        where: { userId },
        create: { userId, firstName, lastName },
        update: {},
        select: { id: true },
      });
      customerId = profile.id;
    }

    const cart = await prisma.cart.upsert({
      where: { customerId },
      create: { customerId },
      update: {},
      select: { id: true, restaurantId: true },
    });

    this.setCachedIdentity(userId, {
      cartId: cart.id,
      customerId,
    });

    return {
      cartId: cart.id,
      customerId,
      restaurantId: cart.restaurantId,
    };
  }

  private buildCartResponse(params: {
    cartId: string;
    restaurantId: string | null;
    restaurant: RestaurantCoords | null;
    rawItems: CartItemRow[];
    address: { latitude: unknown; longitude: unknown } | null;
  }): CartResponseDto {
    let subtotalMinor = 0;
    let itemCount = 0;

    const items: CartItemResponseDto[] = params.rawItems.map((item) => {
      const priceMinor = Math.round(Number(item.menuItem.price) * 100);
      const itemTotalMinor = priceMinor * item.quantity;
      subtotalMinor += itemTotalMinor;
      itemCount += item.quantity;

      return {
        id: item.id,
        menuItemId: item.menuItemId,
        name: item.menuItem.name,
        priceMinor,
        priceFormatted: formatCurrency(priceMinor),
        quantity: item.quantity,
        itemTotalMinor,
        itemTotalFormatted: formatCurrency(itemTotalMinor),
        imageUrl: item.menuItem.imageUrl,
        availability: item.menuItem.availability,
      };
    });

    let deliveryFeeMinor = items.length > 0 ? BASE_DELIVERY_FEE_MINOR : 0;

    if (items.length > 0 && params.restaurant && params.address) {
      const distKm = calculateHaversineDistanceKm(
        Number(params.restaurant.latitude),
        Number(params.restaurant.longitude),
        Number(params.address.latitude),
        Number(params.address.longitude)
      );
      deliveryFeeMinor = calculateDeliveryFee(distKm);
    }

    const platformFeeMinor = items.length > 0 ? calculatePlatformFee(subtotalMinor) : 0;
    const totalMinor = subtotalMinor + deliveryFeeMinor + platformFeeMinor;

    return {
      id: params.cartId,
      restaurantId: items.length > 0 ? params.restaurantId : null,
      restaurantName: items.length > 0 ? (params.restaurant?.name ?? null) : null,
      items,
      itemCount,
      pricing: {
        currency: CURRENCY,
        subtotalMinor,
        subtotalFormatted: formatCurrency(subtotalMinor),
        deliveryFeeMinor,
        deliveryFeeFormatted: formatCurrency(deliveryFeeMinor),
        platformFeeMinor,
        platformFeeFormatted: formatCurrency(platformFeeMinor),
        totalMinor,
        totalFormatted: formatCurrency(totalMinor),
      },
    };
  }

  private async resolveAddressCoords(
    customerId: string,
    addressId?: string
  ): Promise<{ latitude: unknown; longitude: unknown } | null> {
    if (addressId) {
      return prisma.address.findFirst({
        where: { id: addressId, customerId },
        select: { latitude: true, longitude: true },
      });
    }
    return prisma.address.findFirst({
      where: { customerId, isDefault: true },
      select: { latitude: true, longitude: true },
    });
  }

  private async hydrateCartResponse(
    txOrPrisma: Prisma.TransactionClient | typeof prisma,
    ctx: CartContext,
    addressId?: string,
    preloadedRestaurant?: RestaurantCoords | null
  ): Promise<CartResponseDto> {
    const [rawItems, restaurant, address] = await Promise.all([
      txOrPrisma.cartItem.findMany({
        where: { cartId: ctx.cartId },
        select: CART_ITEMS_SELECT,
        orderBy: { createdAt: "asc" },
      }),
      ctx.restaurantId
        ? preloadedRestaurant !== undefined
          ? Promise.resolve(preloadedRestaurant)
          : txOrPrisma.restaurant.findUnique({
              where: { id: ctx.restaurantId },
              select: { name: true, latitude: true, longitude: true },
            })
        : Promise.resolve(null),
      ctx.restaurantId
        ? addressId
          ? txOrPrisma.address.findFirst({
              where: { id: addressId, customerId: ctx.customerId },
              select: { latitude: true, longitude: true },
            })
          : txOrPrisma.address.findFirst({
              where: { customerId: ctx.customerId, isDefault: true },
              select: { latitude: true, longitude: true },
            })
        : Promise.resolve(null),
    ]);

    return this.buildCartResponse({
      cartId: ctx.cartId,
      restaurantId: ctx.restaurantId,
      restaurant,
      rawItems,
      address,
    });
  }

  async getCart(userId: string, addressId?: string): Promise<CartResponseDto> {
    const ctx = await this.ensureCartContext(userId);
    const cartRow = await prisma.cart.findUnique({
      where: { id: ctx.cartId },
      select: { restaurantId: true },
    });
    if (!cartRow) {
      this.cartIdentityCache.delete(userId);
      const freshCtx = await this.ensureCartContext(userId);
      if (!freshCtx.restaurantId) {
        return this.buildCartResponse({
          cartId: freshCtx.cartId,
          restaurantId: null,
          restaurant: null,
          rawItems: [],
          address: null,
        });
      }
      return this.hydrateCartResponse(prisma, freshCtx, addressId);
    }

    if (!cartRow.restaurantId) {
      return this.buildCartResponse({
        cartId: ctx.cartId,
        restaurantId: null,
        restaurant: null,
        rawItems: [],
        address: null,
      });
    }

    return this.hydrateCartResponse(
      prisma,
      { ...ctx, restaurantId: cartRow.restaurantId },
      addressId
    );
  }

  async addItem(
    userId: string,
    dto: AddCartItemRequestDto,
    addressId?: string
  ): Promise<CartResponseDto> {
    return this.withUserLock(userId, () => this.executeAddItem(userId, dto, addressId));
  }

  private async executeAddItem(
    userId: string,
    dto: AddCartItemRequestDto,
    addressId?: string
  ): Promise<CartResponseDto> {
    const [menuItem, initialCtx] = await Promise.all([
      prisma.menuItem.findUnique({
        where: { id: dto.menuItemId },
        select: {
          id: true,
          isArchived: true,
          availability: true,
          maxQuantity: true,
          category: {
            select: {
              restaurantId: true,
              restaurant: {
                select: {
                  id: true,
                  name: true,
                  latitude: true,
                  longitude: true,
                },
              },
            },
          },
        },
      }),
      this.ensureCartContext(userId),
    ]);

    if (!menuItem || menuItem.isArchived) {
      throw new NotFoundError("Menu item not found");
    }

    if (menuItem.availability !== "AVAILABLE") {
      throw new BadRequestError("This menu item is currently unavailable");
    }

    const itemRestaurant = menuItem.category.restaurant;
    const itemRestaurantId = menuItem.category.restaurantId;

    let ctx = initialCtx;
    const addressPromise = this.resolveAddressCoords(ctx.customerId, addressId);

    const runAddTransaction = async (activeCtx: CartContext) =>
      this.withCartLock(activeCtx.cartId, () =>
        prisma.$transaction(
          async (tx) => {
        // Lock the cart row and read its current restaurantId in one query
        const lockedRows = await tx.$queryRaw<Array<{ restaurantId: string | null }>>`
          SELECT "restaurantId" FROM carts WHERE id = ${activeCtx.cartId}::uuid FOR UPDATE
        `;
        if (lockedRows.length === 0) {
          return null;
        }

        const currentRestaurantId = lockedRows[0]?.restaurantId ?? null;
        const existingItems = await tx.cartItem.findMany({
          where: { cartId: activeCtx.cartId },
          select: CART_ITEMS_SELECT,
          orderBy: { createdAt: "asc" },
        });

        const currentItemCount = existingItems.length;
        const existingCartItem = existingItems.find((i) => i.menuItemId === dto.menuItemId);

        if (
          currentRestaurantId &&
          currentRestaurantId !== itemRestaurantId &&
          currentItemCount > 0
        ) {
          if (!dto.clearCartIfDifferentRestaurant) {
            throw new ConflictError(
              "Your cart already contains items from a different restaurant. Would you like to clear your cart and start a new order?",
              {
                differentRestaurant: true,
                currentRestaurantId,
                newRestaurantId: itemRestaurantId,
              }
            );
          }

          await Promise.all([
            tx.cartItem.deleteMany({ where: { cartId: activeCtx.cartId } }),
            tx.cart.update({
              where: { id: activeCtx.cartId },
              data: { restaurantId: itemRestaurantId },
            }),
          ]);

          if (dto.quantity > menuItem.maxQuantity) {
            throw new BadRequestError(
              `Cannot add more than ${menuItem.maxQuantity} of this item to cart`
            );
          }

          const created = await tx.cartItem.create({
            data: {
              cartId: activeCtx.cartId,
              menuItemId: dto.menuItemId,
              quantity: dto.quantity,
            },
            select: CART_ITEMS_SELECT,
          });
          return [created];
        }

        const previousQuantity =
          currentRestaurantId && currentRestaurantId !== itemRestaurantId
            ? 0
            : (existingCartItem?.quantity ?? 0);
        const newQuantity = previousQuantity + dto.quantity;

        if (newQuantity > menuItem.maxQuantity) {
          throw new BadRequestError(
            `Cannot add more than ${menuItem.maxQuantity} of this item to cart`
          );
        }

        const needsRestaurantUpdate =
          (!currentRestaurantId || currentItemCount === 0) &&
          currentRestaurantId !== itemRestaurantId;

        if (existingCartItem && currentRestaurantId === itemRestaurantId) {
          const [updated] = await Promise.all([
            tx.cartItem.update({
              where: { id: existingCartItem.id },
              data: { quantity: newQuantity },
              select: CART_ITEMS_SELECT,
            }),
            ...(needsRestaurantUpdate
              ? [
                  tx.cart.update({
                    where: { id: activeCtx.cartId },
                    data: { restaurantId: itemRestaurantId },
                  }),
                ]
              : []),
          ]);
          return existingItems.map((row) => (row.id === updated.id ? updated : row));
        }

        const [created] = await Promise.all([
          tx.cartItem.create({
            data: {
              cartId: activeCtx.cartId,
              menuItemId: dto.menuItemId,
              quantity: dto.quantity,
            },
            select: CART_ITEMS_SELECT,
          }),
          ...(needsRestaurantUpdate
            ? [
                tx.cart.update({
                  where: { id: activeCtx.cartId },
                  data: { restaurantId: itemRestaurantId },
                }),
              ]
            : []),
        ]);
        return [...existingItems, created];
          },
          { maxWait: 10_000, timeout: 15_000 }
        )
      );

    let txResult = await runAddTransaction(ctx);
    if (txResult === null) {
      // Cached cartId no longer exists (e.g. DB reset); refresh identity once
      this.cartIdentityCache.delete(userId);
      ctx = await this.ensureCartContext(userId);
      txResult = await runAddTransaction(ctx);
    }

    const address = await addressPromise;

    return this.buildCartResponse({
      cartId: ctx.cartId,
      restaurantId: itemRestaurantId,
      restaurant: itemRestaurant,
      rawItems: txResult ?? [],
      address,
    });
  }

  async updateItemQuantity(
    userId: string,
    cartItemId: string,
    dto: UpdateCartItemRequestDto,
    addressId?: string
  ): Promise<CartResponseDto> {
    const cartItem = await prisma.cartItem.findFirst({
      where: {
        id: cartItemId,
        cart: { customer: { userId } },
      },
      select: {
        id: true,
        cartId: true,
        menuItem: {
          select: {
            maxQuantity: true,
            availability: true,
            isArchived: true,
          },
        },
        cart: {
          select: {
            customerId: true,
            restaurantId: true,
          },
        },
      },
    });

    if (!cartItem) {
      throw new NotFoundError("Cart item not found");
    }

    if (cartItem.menuItem.isArchived || cartItem.menuItem.availability !== "AVAILABLE") {
      throw new BadRequestError("This menu item is currently unavailable");
    }

    if (dto.quantity > cartItem.menuItem.maxQuantity) {
      throw new BadRequestError(
        `Cannot set quantity higher than ${cartItem.menuItem.maxQuantity}`
      );
    }

    const [, rawItems, restaurant, address] = await Promise.all([
      prisma.cartItem.update({
        where: { id: cartItemId },
        data: { quantity: dto.quantity },
      }),
      prisma.cartItem.findMany({
        where: { cartId: cartItem.cartId },
        select: CART_ITEMS_SELECT,
        orderBy: { createdAt: "asc" },
      }),
      cartItem.cart.restaurantId
        ? prisma.restaurant.findUnique({
            where: { id: cartItem.cart.restaurantId },
            select: { name: true, latitude: true, longitude: true },
          })
        : Promise.resolve(null),
      this.resolveAddressCoords(cartItem.cart.customerId, addressId),
    ]);

    // Replace the updated item quantity deterministically in case read ran concurrently
    const normalizedItems = rawItems.map((row) =>
      row.id === cartItemId ? { ...row, quantity: dto.quantity } : row
    );

    return this.buildCartResponse({
      cartId: cartItem.cartId,
      restaurantId: cartItem.cart.restaurantId,
      restaurant,
      rawItems: normalizedItems,
      address,
    });
  }

  async removeItem(
    userId: string,
    cartItemId: string,
    addressId?: string
  ): Promise<CartResponseDto> {
    const cartItem = await prisma.cartItem.findFirst({
      where: {
        id: cartItemId,
        cart: { customer: { userId } },
      },
      select: {
        id: true,
        cartId: true,
        cart: {
          select: {
            customerId: true,
            restaurantId: true,
          },
        },
      },
    });

    if (!cartItem) {
      throw new NotFoundError("Cart item not found");
    }

    const { remainingItems } = await this.withCartLock(cartItem.cartId, () =>
      prisma.$transaction(
        async (tx) => {
          await tx.cartItem.delete({
            where: { id: cartItemId },
          });

          const items = await tx.cartItem.findMany({
            where: { cartId: cartItem.cartId },
            select: CART_ITEMS_SELECT,
            orderBy: { createdAt: "asc" },
          });

          if (items.length === 0) {
            await tx.cart.update({
              where: { id: cartItem.cartId },
              data: { restaurantId: null },
            });
          }

          return { remainingItems: items };
        },
        { maxWait: 10_000, timeout: 15_000 }
      )
    );

    if (remainingItems.length === 0) {
      return this.buildCartResponse({
        cartId: cartItem.cartId,
        restaurantId: null,
        restaurant: null,
        rawItems: [],
        address: null,
      });
    }

    const [restaurant, address] = await Promise.all([
      cartItem.cart.restaurantId
        ? prisma.restaurant.findUnique({
            where: { id: cartItem.cart.restaurantId },
            select: { name: true, latitude: true, longitude: true },
          })
        : Promise.resolve(null),
      this.resolveAddressCoords(cartItem.cart.customerId, addressId),
    ]);

    return this.buildCartResponse({
      cartId: cartItem.cartId,
      restaurantId: cartItem.cart.restaurantId,
      restaurant,
      rawItems: remainingItems,
      address,
    });
  }

  async clearCart(userId: string): Promise<CartResponseDto> {
    const ctx = await this.ensureCartContext(userId);

    await prisma.$transaction([
      prisma.cartItem.deleteMany({ where: { cartId: ctx.cartId } }),
      prisma.cart.update({
        where: { id: ctx.cartId },
        data: { restaurantId: null },
      }),
    ]);

    return this.buildCartResponse({
      cartId: ctx.cartId,
      restaurantId: null,
      restaurant: null,
      rawItems: [],
      address: null,
    });
  }
}

export const cartService = new CartService();
