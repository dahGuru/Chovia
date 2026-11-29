import crypto from "node:crypto";
import { prisma } from "../../database/prisma.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "../../common/errors/api-error.js";
import { comparePassword, hashPassword } from "../../utils/password.js";
import { generateSecureToken } from "../../utils/crypto.js";
import { emailService } from "../../integrations/email/email.service.js";
import type {
  InviteStaffRequestDto,
  AcceptStaffInvitationRequestDto,
  StaffMemberResponseDto,
  StaffInvitationResponseDto,
} from "./dto/staff.dto.js";

export class RestaurantStaffService {
  async inviteStaff(
    restaurantId: string,
    invitedByUserId: string,
    dto: InviteStaffRequestDto
  ): Promise<StaffInvitationResponseDto> {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });

    if (!restaurant) {
      throw new NotFoundError("Restaurant not found");
    }

    const rawToken = generateSecureToken(32);
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 86400000); // 7 days

    const invitation = await prisma.staffInvitation.create({
      data: {
        email: dto.email,
        restaurantId,
        invitedByUserId,
        role: "RESTAURANT_STAFF",
        tokenHash,
        expiresAt,
      },
    });

    await emailService.sendStaffInvitationEmail(
      dto.email,
      restaurant.name,
      dto.role,
      rawToken
    );

    return {
      id: invitation.id,
      email: invitation.email,
      restaurantId: invitation.restaurantId,
      role: invitation.role,
      status: "PENDING",
      expiresAt: invitation.expiresAt.toISOString(),
      acceptedAt: null,
      revokedAt: null,
      createdAt: invitation.createdAt.toISOString(),
    };
  }

  async listInvitations(restaurantId: string): Promise<StaffInvitationResponseDto[]> {
    const invitations = await prisma.staffInvitation.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
    });

    const now = new Date();
    return invitations.map((inv) => {
      let status: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED" = "PENDING";
      if (inv.revokedAt) status = "REVOKED";
      else if (inv.acceptedAt) status = "ACCEPTED";
      else if (now > inv.expiresAt) status = "EXPIRED";

      return {
        id: inv.id,
        email: inv.email,
        restaurantId: inv.restaurantId,
        role: inv.role,
        status,
        expiresAt: inv.expiresAt.toISOString(),
        acceptedAt: inv.acceptedAt ? inv.acceptedAt.toISOString() : null,
        revokedAt: inv.revokedAt ? inv.revokedAt.toISOString() : null,
        createdAt: inv.createdAt.toISOString(),
      };
    });
  }

  async revokeInvitation(
    restaurantId: string,
    invitationId: string
  ): Promise<{ success: boolean }> {
    const invitation = await prisma.staffInvitation.findUnique({
      where: { id: invitationId },
    });

    if (!invitation || invitation.restaurantId !== restaurantId) {
      throw new NotFoundError("Staff invitation not found");
    }

    if (invitation.acceptedAt) {
      throw new BadRequestError("Accepted invitations cannot be revoked");
    }

    if (invitation.revokedAt) {
      return { success: true };
    }

    await prisma.staffInvitation.update({
      where: { id: invitationId },
      data: { revokedAt: new Date() },
    });

    return { success: true };
  }

  async acceptInvitation(
    dto: AcceptStaffInvitationRequestDto
  ): Promise<{ message: string; success: boolean }> {
    const tokenHash = crypto.createHash("sha256").update(dto.token).digest("hex");

    const invitation = await prisma.staffInvitation.findUnique({
      where: { tokenHash },
      include: { restaurant: true },
    });

    if (!invitation || invitation.email !== dto.email) {
      throw new BadRequestError("Invalid invitation token or email");
    }

    if (invitation.revokedAt) {
      throw new BadRequestError("Invitation has been revoked");
    }

    if (invitation.acceptedAt) {
      throw new BadRequestError("Invitation has already been accepted");
    }

    if (new Date() > invitation.expiresAt) {
      throw new BadRequestError("Invitation has expired");
    }

    const fullName = `${dto.firstName} ${dto.lastName}`.trim();

    await prisma.$transaction(async (tx) => {
      let user = await tx.user.findUnique({ where: { email: dto.email } });

      if (user) {
        if (user.status !== "ACTIVE") {
          throw new ForbiddenError("Existing user account is not active");
        }
        if (user.role !== "RESTAURANT_STAFF") {
          throw new ConflictError(
            "An account with this email already exists under another CHOVIA role and cannot be converted via invitation"
          );
        }
        const passwordMatches = await comparePassword(dto.password, user.passwordHash);
        if (!passwordMatches) {
          throw new UnauthorizedError(
            "An account already exists for this email. Enter your existing account password to accept this invitation."
          );
        }
      } else {
        const existingPhoneUser = await tx.user.findUnique({ where: { phone: dto.phone } });
        if (existingPhoneUser) {
          throw new ConflictError("Phone number is already registered to another account");
        }
        const passwordHash = await hashPassword(dto.password);
        user = await tx.user.create({
          data: {
            name: fullName,
            email: dto.email,
            phone: dto.phone,
            passwordHash,
            role: "RESTAURANT_STAFF",
            status: "ACTIVE",
            emailVerified: true,
          },
        });
      }

      await tx.restaurantStaffMembership.upsert({
        where: {
          userId_restaurantId: {
            userId: user.id,
            restaurantId: invitation.restaurantId,
          },
        },
        create: {
          userId: user.id,
          restaurantId: invitation.restaurantId,
          role: "RESTAURANT_STAFF",
          status: "ACTIVE",
        },
        update: {
          role: "RESTAURANT_STAFF",
          status: "ACTIVE",
        },
      });

      await tx.staffInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      });
    });

    return {
      message: "Staff invitation accepted successfully. You can now log in.",
      success: true,
    };
  }

  async listStaff(restaurantId: string): Promise<StaffMemberResponseDto[]> {
    const members = await prisma.restaurantStaffMembership.findMany({
      where: { restaurantId },
      include: { user: true },
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
    });

    return members.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      phone: m.user.phone,
      role: m.role,
      status: m.status,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  async revokeMembership(
    restaurantId: string,
    membershipId: string
  ): Promise<{ success: boolean }> {
    const membership = await prisma.restaurantStaffMembership.findUnique({
      where: { id: membershipId },
      include: {
        restaurant: { select: { ownerUserId: true } },
      },
    });

    if (!membership || membership.restaurantId !== restaurantId) {
      throw new NotFoundError("Staff membership not found");
    }

    if (
      membership.role === "RESTAURANT_OWNER" ||
      membership.restaurant?.ownerUserId === membership.userId
    ) {
      throw new ForbiddenError("Cannot remove the restaurant owner from the restaurant");
    }

    if (membership.status === "ACTIVE") {
      const activeCount = await prisma.restaurantStaffMembership.count({
        where: { restaurantId, status: "ACTIVE" },
      });
      if (activeCount <= 1) {
        throw new BadRequestError("Cannot remove the last active staff member of a restaurant");
      }
    }

    await prisma.restaurantStaffMembership.update({
      where: { id: membershipId },
      data: { status: "INACTIVE" },
    });

    return { success: true };
  }
}

export const restaurantStaffService = new RestaurantStaffService();
