import { prisma } from "../../database/prisma.js";
import type { OrderWhereInput } from "../../generated/prisma/models.js";
import { BadRequestError, NotFoundError, ForbiddenError } from "../../common/errors/api-error.js";
import {
  formatCurrency,
  calculatePlatformFee,
  calculateDeliveryFee,
  calculateRestaurantCommission,
  calculateDeliveryCommission,
  calculateRiderEarnings,
  toMinorNumber,
} from "../../utils/money.js";
import { locationService } from "../locations/location.service.js";
import { commissionService } from "../pricing/commission.service.js";
import { couponsService } from "../coupons/coupons.service.js";
import { bonusesService } from "../bonuses/bonuses.service.js";
import { queueRealtimeOutboxEvents } from "../../realtime/emit-outbox.js";
import type {
  CheckoutRequestDto,
  CancelOrderRequestDto,
  RejectOrderRequestDto,
  ListOrdersQueryDto,
  OrderResponseDto,
} from "./dto/order.dto.js";

interface OrderRecord {
  id: string;
  orderNumber: string;
  restaurantId: string;
  customerId: string;
  status: string;
  subtotal: unknown;
  platformFee?: unknown;
  deliveryFee: unknown;
  totalAmount: unknown;
  restaurantCommission?: unknown;
  restaurantCommissionRateBps?: number;
  deliveryCommission?: unknown;
  deliveryAddressText: string;
  deliveryDistanceKm?: unknown;
  items?: Array<{
    id: string;
    itemName: string;
    unitPrice: unknown;
    quantity: number;
    lineTotal: unknown;
    menuItem?: { imageUrl?: string | null } | null;
  }>;
  statusHistory?: Array<{
    id: string;
    fromStatus?: string | null;
    toStatus: string;
    reason?: string | null;
    createdAt: Date;
  }>;
  restaurant?: { name: string } | null;
  customer?: {
    firstName?: string | null;
    lastName?: string | null;
    user?: { phone?: string | null } | null;
  } | null;
  delivery?: {
    status?: string | null;
    choviaCommission?: unknown;
    riderEarnings?: unknown;
    rider?: {
      firstName?: string | null;
      lastName?: string | null;
    } | null;
  } | null;
  refunds?: Array<{ amount: unknown; status: string }>;
  payment?: { status: string } | null;
  rejectionReason?: string | null;
  cancelledReason?: string | null;
  createdAt: Date;
}

export function serializeOrder(order: OrderRecord): OrderResponseDto {
  const subtotalMinor = toMinorNumber(order.subtotal);
  const deliveryFeeMinor = toMinorNumber(order.deliveryFee);
  const totalAmountMinor = toMinorNumber(order.totalAmount);
  // Preserve historical snapshot stored on Order.platformFee; fall back to charged delta only for legacy mocks
  const platformFeeMinor =
    order.platformFee !== undefined && order.platformFee !== null
      ? toMinorNumber(order.platformFee)
      : Math.max(0, totalAmountMinor - subtotalMinor - deliveryFeeMinor);
  const restaurantCommissionMinor =
    order.restaurantCommission !== undefined && order.restaurantCommission !== null
      ? toMinorNumber(order.restaurantCommission)
      : undefined;
  const restaurantNetMinor =
    restaurantCommissionMinor !== undefined
      ? Math.max(0, subtotalMinor - restaurantCommissionMinor)
      : undefined;
  const deliveryCommissionMinor =
    order.deliveryCommission !== undefined && order.deliveryCommission !== null
      ? toMinorNumber(order.deliveryCommission)
      : order.delivery?.choviaCommission !== undefined && order.delivery?.choviaCommission !== null
        ? toMinorNumber(order.delivery.choviaCommission)
        : undefined;
  const riderEarningsMinor =
    order.delivery?.riderEarnings !== undefined && order.delivery?.riderEarnings !== null
      ? toMinorNumber(order.delivery.riderEarnings)
      : deliveryCommissionMinor !== undefined
        ? calculateRiderEarnings(deliveryFeeMinor, deliveryCommissionMinor)
        : undefined;

  const refundedAmountMinor = order.refunds
    ? order.refunds
        .filter((r) => r.status === "REFUNDED")
        .reduce((sum, r) => sum + toMinorNumber(r.amount), 0)
    : undefined;

  const customerName = order.customer
    ? `${order.customer.firstName || ""} ${order.customer.lastName || ""}`.trim() || null
    : undefined;
  const customerPhone = order.customer?.user?.phone ?? undefined;
  const riderName = order.delivery?.rider
    ? `${order.delivery.rider.firstName || ""} ${order.delivery.rider.lastName || ""}`.trim() ||
      null
    : undefined;

  const items = (order.items || []).map((item) => {
    const unitPriceMinor = toMinorNumber(item.unitPrice);
    const lineTotalMinor = toMinorNumber(item.lineTotal);
    return {
      id: item.id,
      itemName: item.itemName,
      imageUrl: item.menuItem?.imageUrl ?? null,
      unitPriceMinor,
      unitPriceFormatted: formatCurrency(unitPriceMinor),
      quantity: item.quantity,
      lineTotalMinor,
      lineTotalFormatted: formatCurrency(lineTotalMinor),
    };
  });

  const statusHistory = (order.statusHistory || []).map((sh) => ({
    id: sh.id,
    fromStatus: sh.fromStatus,
    toStatus: sh.toStatus,
    reason: sh.reason,
    createdAt: sh.createdAt.toISOString(),
  }));

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    restaurantId: order.restaurantId,
    restaurantName: order.restaurant?.name || "Restaurant",
    customerId: order.customerId,
    ...(customerName !== undefined ? { customerName } : {}),
    ...(customerPhone !== undefined ? { customerPhone } : {}),
    status: order.status,
    subtotalMinor,
    subtotalFormatted: formatCurrency(subtotalMinor),
    platformFeeMinor,
    platformFeeFormatted: formatCurrency(platformFeeMinor),
    deliveryFeeMinor,
    deliveryFeeFormatted: formatCurrency(deliveryFeeMinor),
    totalAmountMinor,
    totalAmountFormatted: formatCurrency(totalAmountMinor),
    ...(restaurantCommissionMinor !== undefined
      ? {
          restaurantCommissionMinor,
          restaurantCommissionFormatted: formatCurrency(restaurantCommissionMinor),
          ...(order.restaurantCommissionRateBps !== undefined
            ? { restaurantCommissionRateBps: order.restaurantCommissionRateBps }
            : {}),
        }
      : {}),
    ...(restaurantNetMinor !== undefined
      ? {
          restaurantNetMinor,
          restaurantNetFormatted: formatCurrency(restaurantNetMinor),
        }
      : {}),
    ...(deliveryCommissionMinor !== undefined
      ? {
          deliveryCommissionMinor,
          deliveryCommissionFormatted: formatCurrency(deliveryCommissionMinor),
        }
      : {}),
    ...(riderEarningsMinor !== undefined
      ? {
          riderEarningsMinor,
          riderEarningsFormatted: formatCurrency(riderEarningsMinor),
        }
      : {}),
    deliveryAddressText: order.deliveryAddressText,
    deliveryDistanceKm: order.deliveryDistanceKm ? Number(order.deliveryDistanceKm) : null,
    ...(order.delivery ? { deliveryStatus: order.delivery.status ?? null } : {}),
    ...(riderName !== undefined ? { riderName } : {}),
    ...(refundedAmountMinor !== undefined ? { refundedAmountMinor } : {}),
    items,
    statusHistory,
    paymentStatus: order.payment?.status,
    rejectionReason: order.rejectionReason,
    cancelledReason: order.cancelledReason,
    createdAt: order.createdAt.toISOString(),
  };
}

export class OrdersService {
  async checkout(userId: string, dto: CheckoutRequestDto): Promise<OrderResponseDto> {
    const profile = await prisma.customerProfile.findUnique({
      where: { userId },
    });

    if (!profile) {
      throw new NotFoundError("Customer profile not found");
    }

    // Check idempotency if key provided
    if (dto.idempotencyKey) {
      const existing = await prisma.order.findUnique({
        where: { checkoutRequestKey: dto.idempotencyKey },
        include: { items: true, restaurant: true, payment: true, statusHistory: true },
      });
      if (existing) {
        return serializeOrder(existing);
      }
    }

    const cart = await prisma.cart.findUnique({
      where: { customerId: profile.id },
      include: {
        items: {
          include: { menuItem: true },
        },
      },
    });

    if (!cart || cart.items.length === 0 || !cart.restaurantId) {
      throw new BadRequestError("Cannot checkout with an empty cart");
    }

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: cart.restaurantId },
    });

    if (!restaurant) {
      throw new NotFoundError("Restaurant not found");
    }

    if (restaurant.status !== "ACTIVE" || restaurant.availability !== "OPEN") {
      throw new BadRequestError("This restaurant is currently closed or not accepting orders");
    }

    const address = await prisma.address.findUnique({
      where: { id: dto.addressId },
    });

    if (!address || address.customerId !== profile.id) {
      throw new NotFoundError("Delivery address not found");
    }

    // Distance and delivery fee calculations via active mapping provider
    const route = await locationService.calculateRoute(
      { latitude: Number(restaurant.latitude), longitude: Number(restaurant.longitude) },
      { latitude: Number(address.latitude), longitude: Number(address.longitude) },
    );
    const distanceKm = route.distanceKm;

    if (distanceKm > Number(restaurant.maxDeliveryDistanceKm)) {
      throw new BadRequestError(
        `Delivery address is ${distanceKm}km away, which exceeds the restaurant limit of ${restaurant.maxDeliveryDistanceKm}km`,
      );
    }

    const deliveryFeeMinor = calculateDeliveryFee(distanceKm);
    let subtotalMinor = 0;

    for (const item of cart.items) {
      if (item.menuItem.availability !== "AVAILABLE" || item.menuItem.isArchived) {
        throw new BadRequestError(
          `Item "${item.menuItem.name}" is no longer available. Please update your cart.`,
        );
      }
      const itemPriceMinor = toMinorNumber(item.menuItem.price);
      subtotalMinor += itemPriceMinor * item.quantity;
    }

    const platformFeeMinor = calculatePlatformFee(subtotalMinor);
    const totalAmountMinor = subtotalMinor + deliveryFeeMinor + platformFeeMinor;

    // Platform commissions
    const deliveryCommissionMinor = calculateDeliveryCommission(deliveryFeeMinor);

    const orderNumber = `CHV-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;

    const order = await prisma.$transaction(async (tx) => {
      const restaurantCommissionRateBps = await commissionService.getRateBps(restaurant.id, tx);
      const restaurantCommissionMinor = calculateRestaurantCommission(
        subtotalMinor,
        restaurantCommissionRateBps,
      );
      const createdOrder = await tx.order.create({
        data: {
          orderNumber,
          checkoutRequestKey: dto.idempotencyKey ?? null,
          customerId: profile.id,
          restaurantId: restaurant.id,
          addressId: address.id,
          status: "PENDING_PAYMENT",
          subtotal: subtotalMinor / 100,
          platformFee: platformFeeMinor / 100,
          deliveryFee: deliveryFeeMinor / 100,
          totalAmount: totalAmountMinor / 100,
          restaurantCommission: restaurantCommissionMinor / 100,
          restaurantCommissionRateBps,
          deliveryCommission: deliveryCommissionMinor / 100,
          deliveryDistanceKm: distanceKm,
          deliveryAddressText: address.addressText,
          deliveryLatitude: address.latitude,
          deliveryLongitude: address.longitude,
          items: {
            create: cart.items.map((it) => ({
              menuItemId: it.menuItemId,
              itemName: it.menuItem.name,
              unitPrice: it.menuItem.price,
              quantity: it.quantity,
              lineTotal: Number(it.menuItem.price) * it.quantity,
            })),
          },
          statusHistory: {
            create: {
              toStatus: "PENDING_PAYMENT",
              note: dto.notes ?? null,
              actorUserId: userId,
            },
          },
        },
        include: {
          items: true,
          restaurant: true,
          statusHistory: true,
        },
      });

      let couponDiscountMinor = 0n;
      if (dto.couponCode) {
        const applied = await couponsService.applyAtCheckout(tx, {
          couponCode: dto.couponCode,
          customerUserId: userId,
          orderId: createdOrder.id,
          subtotalMinor: BigInt(subtotalMinor),
        });
        couponDiscountMinor = applied.discountMinor;
      }

      let bonusAppliedMinor = 0n;
      if (dto.applyBonusMinor && dto.applyBonusMinor > 0) {
        const maxBonusAllowed = BigInt(totalAmountMinor) - couponDiscountMinor;
        const requestedBonus = BigInt(dto.applyBonusMinor);
        if (requestedBonus > maxBonusAllowed) {
          throw new BadRequestError("Bonus amount cannot exceed remaining order total");
        }
        bonusAppliedMinor = await bonusesService.redeemForOrder(tx, {
          customerUserId: userId,
          orderId: createdOrder.id,
          requestedMinor: requestedBonus,
        });
      }

      const finalOrder =
        couponDiscountMinor > 0n || bonusAppliedMinor > 0n
          ? await tx.order.update({
              where: { id: createdOrder.id },
              data: {
                couponDiscountMinor,
                bonusAppliedMinor,
                totalAmount: (() => {
                  const net = BigInt(totalAmountMinor) - couponDiscountMinor - bonusAppliedMinor;
                  if (net <= 0n) {
                    throw new BadRequestError(
                      "Net payable order total after discounts must remain positive",
                    );
                  }
                  return Number(net) / 100;
                })(),
              },
              include: {
                items: true,
                restaurant: true,
                statusHistory: true,
              },
            })
          : createdOrder;

      // Clear the customer's cart
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null },
      });

      await queueRealtimeOutboxEvents(
        tx,
        [`restaurant:${finalOrder.restaurantId}`, "admin:ops"],
        {
          event: "order.created",
          aggregateType: "ORDER",
          aggregateId: finalOrder.id,
          data: {
            orderId: finalOrder.id,
            orderNumber: finalOrder.orderNumber,
            status: finalOrder.status,
            restaurantId: finalOrder.restaurantId,
          },
        },
      );

      return finalOrder;
    });

    try {
      const { outboxDispatcher } = await import("../../jobs/outbox/outbox.dispatcher.js");
      await outboxDispatcher.dispatchPendingEvents();
    } catch {
      // Safe: outbox record is already durably committed to PostgreSQL
    }

    return serializeOrder(order);
  }

  async list(
    userId: string,
    userRole: string,
    query: ListOrdersQueryDto,
  ): Promise<{
    items: OrderResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: OrderWhereInput = {};

    if (query.status) {
      where.status = query.status;
    }

    if (query.search?.trim()) {
      where.orderNumber = { contains: query.search.trim(), mode: "insensitive" };
    }

    if (userRole === "CUSTOMER") {
      const profile = await prisma.customerProfile.findUnique({ where: { userId } });
      if (!profile)
        return { items: [], total: 0, page: query.page, limit: query.limit, totalPages: 1 };
      where.customerId = profile.id;
    } else if (userRole === "RIDER") {
      const riderProfile = await prisma.riderProfile.findUnique({ where: { userId } });
      if (!riderProfile) {
        return { items: [], total: 0, page: query.page, limit: query.limit, totalPages: 1 };
      }
      where.delivery = { is: { riderId: riderProfile.id } };
    } else if (userRole === "RESTAURANT_STAFF") {
      const memberships = await prisma.restaurantStaffMembership.findMany({
        where: { userId, status: "ACTIVE" },
      });
      const allowedRestaurantIds = memberships.map((m) => m.restaurantId);
      if (query.restaurantId) {
        if (!allowedRestaurantIds.includes(query.restaurantId)) {
          throw new ForbiddenError("You are not authorized to list orders for this restaurant");
        }
        where.restaurantId = query.restaurantId;
      } else {
        where.restaurantId = { in: allowedRestaurantIds };
      }
    } else if (userRole === "ADMIN") {
      if (query.restaurantId) {
        where.restaurantId = query.restaurantId;
      }
    } else {
      throw new ForbiddenError("Your account role is not authorized to list orders");
    }

    const [total, orders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        include: {
          items: { include: { menuItem: { select: { imageUrl: true } } } },
          restaurant: true,
          payment: true,
          statusHistory: true,
          customer: {
            select: {
              firstName: true,
              lastName: true,
              user: { select: { phone: true } },
            },
          },
          delivery: {
            select: {
              status: true,
              choviaCommission: true,
              riderEarnings: true,
              rider: { select: { firstName: true, lastName: true } },
            },
          },
          refunds: { select: { amount: true, status: true } },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return {
      items: orders.map(serializeOrder),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async getById(userId: string, userRole: string, orderId: string): Promise<OrderResponseDto> {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: { include: { menuItem: { select: { imageUrl: true } } } },
        restaurant: true,
        payment: true,
        customer: {
          select: {
            firstName: true,
            lastName: true,
            user: { select: { phone: true } },
          },
        },
        delivery: {
          include: {
            rider: { select: { firstName: true, lastName: true } },
          },
        },
        refunds: { select: { amount: true, status: true } },
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });

    if (!order) {
      throw new NotFoundError("Order not found");
    }

    if (userRole === "CUSTOMER") {
      const profile = await prisma.customerProfile.findUnique({ where: { userId } });
      if (!profile || order.customerId !== profile.id) {
        throw new ForbiddenError("You cannot view this order");
      }
    } else if (userRole === "RIDER") {
      const riderProfile = await prisma.riderProfile.findUnique({ where: { userId } });
      if (!riderProfile || order.delivery?.riderId !== riderProfile.id) {
        throw new ForbiddenError("You cannot view an order not assigned to you");
      }
    } else if (userRole === "RESTAURANT_STAFF") {
      const membership = await prisma.restaurantStaffMembership.findFirst({
        where: {
          userId,
          restaurantId: order.restaurantId,
          status: "ACTIVE",
        },
      });
      if (!membership) {
        throw new ForbiddenError("You are not authorized to view orders for this restaurant");
      }
    } else if (userRole !== "ADMIN") {
      throw new ForbiddenError("You are not authorized to view this order");
    }

    return serializeOrder(order);
  }

  async cancelOrder(
    userId: string,
    userRole: string,
    orderId: string,
    dto: CancelOrderRequestDto,
  ): Promise<OrderResponseDto> {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { customer: { select: { userId: true } } },
    });
    if (!order) {
      throw new NotFoundError("Order not found");
    }

    if (userRole === "CUSTOMER") {
      const profile = await prisma.customerProfile.findUnique({ where: { userId } });
      if (!profile || order.customerId !== profile.id) {
        throw new ForbiddenError("You are not authorized to cancel another customer's order");
      }
    } else if (userRole !== "ADMIN") {
      throw new ForbiddenError(
        "Only the ordering customer or an administrator can cancel this order",
      );
    }

    if (
      order.status !== "PENDING_PAYMENT" &&
      order.status !== "PENDING" &&
      order.status !== "CONFIRMED"
    ) {
      throw new BadRequestError(
        `Order cannot be cancelled in status: ${order.status}. Orders can only be cancelled before preparation begins.`,
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: "CANCELLED",
          reason: dto.reason,
          actorUserId: userId,
        },
      });

      const cancelledOrder = await tx.order.update({
        where: { id: orderId },
        data: {
          status: "CANCELLED",
          cancelledReason: dto.reason,
          cancelledAt: new Date(),
        },
        include: {
          items: true,
          restaurant: true,
          payment: true,
          statusHistory: true,
        },
      });

      if (
        (order.status === "CONFIRMED" || order.status === "PENDING") &&
        "restaurantStaffMembership" in tx &&
        tx.restaurantStaffMembership &&
        typeof tx.restaurantStaffMembership.findMany === "function" &&
        "notification" in tx &&
        tx.notification &&
        typeof tx.notification.createMany === "function"
      ) {
        const staffMembers = await tx.restaurantStaffMembership.findMany({
          where: { restaurantId: order.restaurantId, status: "ACTIVE" },
          select: { userId: true },
        });
        if (staffMembers.length > 0) {
          await tx.notification.createMany({
            data: staffMembers.map((m) => ({
              userId: m.userId,
              type: "ORDER_CANCELLED",
              title: "Order Cancelled",
              message: `Order #${order.orderNumber} was cancelled: ${dto.reason}`,
              data: { orderId, restaurantId: order.restaurantId },
            })),
          });
        }
      }

      if (
        userRole === "ADMIN" &&
        "auditLog" in tx &&
        tx.auditLog &&
        typeof tx.auditLog.create === "function"
      ) {
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            action: "CANCEL",
            entityType: "Order",
            entityId: orderId,
            before: { status: order.status },
            after: { status: "CANCELLED" },
            metadata: { reason: dto.reason },
          },
        });
      }

      if (
        "couponRedemption" in tx &&
        tx.couponRedemption &&
        typeof tx.couponRedemption.findUnique === "function"
      ) {
        const redemption = await tx.couponRedemption.findUnique({
          where: { orderId },
          select: { status: true },
        });
        if (redemption && (redemption.status === "APPLIED" || redemption.status === "CONSUMED")) {
          await couponsService.restoreForOrder(
            {
              orderId,
              triggerType: "QUALIFYING_CANCELLATION",
              reason: dto.reason,
              idempotencyKey: `cancel-restore:${orderId}`,
              actorUserId: userId,
            },
            tx,
          );
        }
      }

      if (
        BigInt((order as { bonusAppliedMinor?: bigint | number }).bonusAppliedMinor ?? 0) > 0n &&
        "bonusTransaction" in tx &&
        tx.bonusTransaction &&
        typeof tx.bonusTransaction.findMany === "function"
      ) {
        await bonusesService.releaseOrderBonus(tx, {
          orderId,
          customerUserId: order.customer.userId,
          isPaid: cancelledOrder.payment?.status === "SUCCESS",
          actorUserId: userId,
          reason: dto.reason,
        });
      }

      await queueRealtimeOutboxEvents(
        tx,
        [
          `order:${orderId}`,
          ...(order.customer?.userId ? [`user:${order.customer.userId}`] : []),
          `restaurant:${order.restaurantId}`,
          "admin:ops",
        ],
        {
          event: "order.cancelled",
          aggregateType: "ORDER",
          aggregateId: orderId,
          data: {
            orderId,
            orderNumber: order.orderNumber,
            status: "CANCELLED",
          },
        },
      );

      return cancelledOrder;
    });

    try {
      const { outboxDispatcher } = await import("../../jobs/outbox/outbox.dispatcher.js");
      await outboxDispatcher.dispatchPendingEvents();
    } catch {
      // Safe: outbox record is already durably committed to PostgreSQL
    }

    return serializeOrder(updated);
  }

  private async verifyOrderRestaurantAccess(
    userId: string,
    userRole: string,
    restaurantId: string,
  ): Promise<void> {
    if (userRole === "ADMIN") {
      return;
    }

    if (userRole !== "RESTAURANT_STAFF") {
      throw new ForbiddenError(
        "Only authorized restaurant staff or administrators can perform this action",
      );
    }

    const membership = await prisma.restaurantStaffMembership.findFirst({
      where: {
        userId,
        restaurantId,
        status: "ACTIVE",
      },
    });

    if (!membership) {
      throw new ForbiddenError("You are not an active staff member of this restaurant");
    }
  }

  async acceptOrder(userId: string, userRole: string, orderId: string): Promise<OrderResponseDto> {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { customer: { select: { userId: true } } },
    });
    if (!order) throw new NotFoundError("Order not found");

    await this.verifyOrderRestaurantAccess(userId, userRole, order.restaurantId);

    if (order.status !== "CONFIRMED" && order.status !== "PENDING") {
      throw new BadRequestError(`Order in status ${order.status} cannot be accepted`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const transitioned = await tx.order.updateMany({
        where: { id: orderId, status: order.status },
        data: { status: "PREPARING" },
      });

      if (transitioned.count === 0) {
        throw new BadRequestError(
          "Order status changed concurrently and can no longer be accepted",
        );
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: "PREPARING",
          actorUserId: userId,
        },
      });

      if (order.customer?.userId) {
        await tx.notification.create({
          data: {
            userId: order.customer.userId,
            type: "ORDER_PREPARING",
            title: "Order Being Prepared",
            message: `Your order #${order.orderNumber} has been accepted and is now being prepared.`,
            data: { orderId },
          },
        });
      }

      await queueRealtimeOutboxEvents(
        tx,
        [
          `order:${orderId}`,
          ...(order.customer?.userId ? [`user:${order.customer.userId}`] : []),
          `restaurant:${order.restaurantId}`,
          "admin:ops",
        ],
        {
          event: "order.status.updated",
          aggregateType: "ORDER",
          aggregateId: orderId,
          data: {
            orderId,
            orderNumber: order.orderNumber,
            status: "PREPARING",
          },
        },
      );

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { items: true, restaurant: true, payment: true, statusHistory: true },
      });
    });

    try {
      const { outboxDispatcher } = await import("../../jobs/outbox/outbox.dispatcher.js");
      await outboxDispatcher.dispatchPendingEvents();
    } catch {
      // Safe: outbox record is already durably committed to PostgreSQL
    }

    return serializeOrder(updated);
  }

  async markOrderReady(
    userId: string,
    userRole: string,
    orderId: string,
  ): Promise<OrderResponseDto> {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { delivery: true, customer: { select: { userId: true } } },
    });
    if (!order) throw new NotFoundError("Order not found");

    await this.verifyOrderRestaurantAccess(userId, userRole, order.restaurantId);

    if (order.status !== "PREPARING") {
      throw new BadRequestError(`Order in status ${order.status} cannot be marked ready`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const transitioned = await tx.order.updateMany({
        where: { id: orderId, status: "PREPARING" },
        data: { status: "READY" },
      });

      if (transitioned.count === 0) {
        throw new BadRequestError("Order status changed concurrently and cannot be marked ready");
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: "READY",
          actorUserId: userId,
        },
      });

      // Update Delivery record status from PENDING to READY
      await tx.delivery.updateMany({
        where: { orderId },
        data: { status: "READY" },
      });

      const updatedOrder = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          items: true,
          restaurant: true,
          payment: true,
          statusHistory: true,
          delivery: true,
        },
      });

      if (order.customer?.userId) {
        await tx.notification.create({
          data: {
            userId: order.customer.userId,
            type: "ORDER_READY",
            title: "Order Ready for Pickup",
            message: `Your order #${order.orderNumber} is ready and awaiting rider pickup.`,
            data: { orderId },
          },
        });
      }

      // Schedule delivery dispatch via Transactional Outbox
      if (updatedOrder.delivery) {
        await tx.outboxEvent.create({
          data: {
            eventType: "DISPATCH_DELIVERY",
            aggregateType: "DELIVERY",
            aggregateId: updatedOrder.delivery.id,
            payload: {
              deliveryId: updatedOrder.delivery.id,
              orderId,
            },
            status: "PENDING",
          },
        });
      }

      await queueRealtimeOutboxEvents(
        tx,
        [
          `order:${orderId}`,
          ...(order.customer?.userId ? [`user:${order.customer.userId}`] : []),
          `restaurant:${order.restaurantId}`,
          "admin:ops",
        ],
        {
          event: "order.status.updated",
          aggregateType: "ORDER",
          aggregateId: orderId,
          data: {
            orderId,
            orderNumber: order.orderNumber,
            status: "READY",
          },
        },
      );

      return updatedOrder;
    });

    try {
      const { outboxDispatcher } = await import("../../jobs/outbox/outbox.dispatcher.js");
      await outboxDispatcher.dispatchPendingEvents();
    } catch {
      // Safe: outbox record is already durably committed to PostgreSQL
    }

    return serializeOrder(updated);
  }

  async rejectOrder(
    userId: string,
    userRole: string,
    orderId: string,
    dto: RejectOrderRequestDto,
  ): Promise<OrderResponseDto> {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { customer: { select: { userId: true } } },
    });
    if (!order) throw new NotFoundError("Order not found");

    await this.verifyOrderRestaurantAccess(userId, userRole, order.restaurantId);

    if (order.status !== "CONFIRMED" && order.status !== "PENDING") {
      throw new BadRequestError(`Order in status ${order.status} cannot be rejected`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const transitioned = await tx.order.updateMany({
        where: { id: orderId, status: order.status },
        data: {
          status: "REJECTED",
          rejectionReason: dto.reason,
          rejectionNote: dto.note ?? null,
          rejectedAt: new Date(),
        },
      });

      if (transitioned.count === 0) {
        throw new BadRequestError("Order status changed concurrently and cannot be rejected");
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: "REJECTED",
          reason: dto.reason,
          note: dto.note ?? null,
          actorUserId: userId,
        },
      });

      if (order.customer?.userId) {
        await tx.notification.create({
          data: {
            userId: order.customer.userId,
            type: "ORDER_REJECTED",
            title: "Order Rejected",
            message: `Your order #${order.orderNumber} was rejected by the restaurant: ${dto.reason}`,
            data: { orderId },
          },
        });
      }

      const rejectedOrder = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { items: true, restaurant: true, payment: true, statusHistory: true },
      });

      if (
        "couponRedemption" in tx &&
        tx.couponRedemption &&
        typeof tx.couponRedemption.findUnique === "function"
      ) {
        const redemption = await tx.couponRedemption.findUnique({
          where: { orderId },
          select: { status: true },
        });
        if (redemption && (redemption.status === "APPLIED" || redemption.status === "CONSUMED")) {
          await couponsService.restoreForOrder(
            {
              orderId,
              triggerType: "QUALIFYING_CANCELLATION",
              reason: dto.reason,
              idempotencyKey: `reject-restore:${orderId}`,
              actorUserId: userId,
            },
            tx,
          );
        }
      }

      if (
        BigInt((order as { bonusAppliedMinor?: bigint | number }).bonusAppliedMinor ?? 0) > 0n &&
        order.customer?.userId &&
        "bonusTransaction" in tx &&
        tx.bonusTransaction &&
        typeof tx.bonusTransaction.findMany === "function"
      ) {
        await bonusesService.releaseOrderBonus(tx, {
          orderId,
          customerUserId: order.customer.userId,
          isPaid: rejectedOrder.payment?.status === "SUCCESS",
          actorUserId: userId,
          reason: dto.reason,
        });
      }

      await queueRealtimeOutboxEvents(
        tx,
        [
          `order:${orderId}`,
          ...(order.customer?.userId ? [`user:${order.customer.userId}`] : []),
          `restaurant:${order.restaurantId}`,
          "admin:ops",
        ],
        {
          event: "order.status.updated",
          aggregateType: "ORDER",
          aggregateId: orderId,
          data: {
            orderId,
            orderNumber: order.orderNumber,
            status: "REJECTED",
          },
        },
      );

      return rejectedOrder;
    });

    try {
      const { outboxDispatcher } = await import("../../jobs/outbox/outbox.dispatcher.js");
      await outboxDispatcher.dispatchPendingEvents();
    } catch {
      // Safe: outbox record is already durably committed to PostgreSQL
    }

    return serializeOrder(updated);
  }
}

export const ordersService = new OrdersService();
