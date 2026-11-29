"use client";

import { api } from "./api";
import type {
  AcceptStaffInvitationRequest,
  StaffInvitationDto,
  StaffMemberDto,
} from "../types/restaurant-portal";

export const staffService = {
  async listStaff(restaurantId: string): Promise<StaffMemberDto[]> {
    const { data } = await api.get<StaffMemberDto[]>(
      `/staff/restaurants/${restaurantId}/staff`
    );
    return data;
  },

  async inviteStaff(
    restaurantId: string,
    email: string
  ): Promise<StaffInvitationDto> {
    const { data } = await api.post<StaffInvitationDto>(
      `/staff/restaurants/${restaurantId}/staff/invite`,
      { email: email.trim().toLowerCase(), role: "RESTAURANT_STAFF" }
    );
    return data;
  },

  async revokeMembership(
    restaurantId: string,
    staffId: string
  ): Promise<{ success: boolean }> {
    const { data } = await api.delete<{ success: boolean }>(
      `/staff/restaurants/${restaurantId}/staff/${staffId}`
    );
    return data;
  },

  async listInvitations(restaurantId: string): Promise<StaffInvitationDto[]> {
    const { data } = await api.get<StaffInvitationDto[]>(
      `/staff/restaurants/${restaurantId}/invitations`
    );
    return data;
  },

  async revokeInvitation(
    restaurantId: string,
    invitationId: string
  ): Promise<{ success: boolean }> {
    const { data } = await api.delete<{ success: boolean }>(
      `/staff/restaurants/${restaurantId}/invitations/${invitationId}`
    );
    return data;
  },

  async acceptInvitation(
    payload: AcceptStaffInvitationRequest
  ): Promise<{ message: string; success: boolean }> {
    const { data } = await api.post<{ message: string; success: boolean }>(
      "/staff/invitations/accept",
      payload
    );
    return data;
  },
};
