"use client";

import { useState } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  DataTable,
  ErrorState,
  FormField,
  Input,
  Modal,
  PageHeader,
  PlusIcon,
  StatusBadge,
  TableSkeleton,
  formatDateTime,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { RestaurantShell } from "../../components/RestaurantShell";
import {
  useActiveRestaurant,
  useStaffInvitations,
  useStaffList,
  useStaffMutations,
} from "../../hooks/useRestaurantQueries";
import type { StaffInvitationDto, StaffMemberDto } from "../../types/restaurant-portal";

export default function StaffPage() {
  const toast = useToast();
  const { activeRestaurant } = useActiveRestaurant();
  const restaurantId = activeRestaurant?.id ?? "";
  const isOwner = activeRestaurant?.membershipRole === "RESTAURANT_OWNER";

  const {
    data: staffList = [],
    isLoading: staffLoading,
    isError: staffError,
    error: staffErrObj,
    refetch: refetchStaff,
  } = useStaffList(restaurantId);
  const { data: invitations = [], isLoading: invitesLoading } = useStaffInvitations(restaurantId);
  const staffMutations = useStaffMutations(restaurantId);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [removeTarget, setRemoveTarget] = useState<StaffMemberDto | null>(null);
  const [revokeInviteTarget, setRevokeInviteTarget] = useState<StaffInvitationDto | null>(null);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !inviteEmail.includes("@")) {
      toast.error("Valid email required", "Enter the staff member's email address.");
      return;
    }
    try {
      await staffMutations.inviteStaff.mutateAsync(inviteEmail.trim().toLowerCase());
      toast.success("Invitation sent", `Invite dispatched to ${inviteEmail.trim().toLowerCase()}.`);
      setInviteEmail("");
      setInviteOpen(false);
    } catch (err) {
      toast.error("Invitation failed", normalizeApiError(err).message);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget) return;
    try {
      await staffMutations.revokeMembership.mutateAsync(removeTarget.id);
      toast.success("Staff member removed", `${removeTarget.name} is now INACTIVE.`);
      setRemoveTarget(null);
    } catch (err) {
      toast.error("Cannot remove staff member", normalizeApiError(err).message);
    }
  };

  const handleConfirmRevokeInvite = async () => {
    if (!revokeInviteTarget) return;
    try {
      await staffMutations.revokeInvitation.mutateAsync(revokeInviteTarget.id);
      toast.success("Invitation revoked", revokeInviteTarget.email);
      setRevokeInviteTarget(null);
    } catch (err) {
      toast.error("Failed to revoke invitation", normalizeApiError(err).message);
    }
  };

  const staffColumns: TableColumn<StaffMemberDto>[] = [
    {
      key: "name",
      header: "Team Member",
      render: (row) => (
        <div>
          <p className="font-semibold text-[#0D2621]">{row.name}</p>
          <p className="text-xs text-[#64786E]">{row.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (row) => (
        <span
          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            row.role === "RESTAURANT_OWNER"
              ? "bg-amber-100 text-amber-800"
              : "bg-slate-100 text-slate-700"
          }`}
        >
          {row.role === "RESTAURANT_OWNER" ? "Owner" : "Staff"}
        </span>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      render: (row) => <span className="text-xs text-[#52665F]">{row.phone}</span>,
    },
    {
      key: "status",
      header: "Membership",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "joined",
      header: "Added",
      render: (row) => <span className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</span>,
    },
    {
      key: "actions",
      header: "Action",
      align: "right",
      render: (row) => {
        if (row.role === "RESTAURANT_OWNER") {
          return <span className="text-xs font-medium text-amber-800">Owner (Protected)</span>;
        }
        if (!isOwner) {
          return <span className="text-xs text-[#64786E]">Owner only</span>;
        }
        return row.status === "ACTIVE" ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRemoveTarget(row)}
          >
            Remove Access
          </Button>
        ) : (
          <span className="text-xs text-[#64786E]">Inactive</span>
        );
      },
    },
  ];

  const inviteColumns: TableColumn<StaffInvitationDto>[] = [
    {
      key: "email",
      header: "Invited Email",
      render: (row) => <span className="font-medium text-[#0D2621]">{row.email}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status ?? "PENDING"} />,
    },
    {
      key: "expires",
      header: "Expires",
      render: (row) => <span className="text-xs text-[#64786E]">{formatDateTime(row.expiresAt)}</span>,
    },
    {
      key: "actions",
      header: "Action",
      align: "right",
      render: (row) =>
        isOwner && row.status === "PENDING" ? (
          <Button
            size="sm"
            variant="ghost"
            className="text-red-600 hover:bg-red-50"
            onClick={() => setRevokeInviteTarget(row)}
          >
            Revoke Invite
          </Button>
        ) : (
          <span className="text-xs text-[#64786E]">—</span>
        ),
    },
  ];

  return (
    <RestaurantShell>
      <PageHeader
        title="Staff & Access"
        description="Invite kitchen managers or counter staff and manage store team memberships."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Staff" }]}
        actions={
          isOwner ? (
            <Button leftIcon={<PlusIcon size={15} />} onClick={() => setInviteOpen(true)}>
              Invite Staff Member
            </Button>
          ) : undefined
        }
      />

      {!isOwner && activeRestaurant && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          You are signed in as <strong>Restaurant Staff</strong>. Only the restaurant owner can invite new team members, revoke invitations, or remove staff access.
        </div>
      )}

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Team Members</CardTitle>
              <CardDescription>
                Active members can manage orders, menu items, and operating hours for this store.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {staffLoading ? (
              <TableSkeleton rows={4} />
            ) : staffError ? (
              <ErrorState
                title="Could not load staff"
                message={normalizeApiError(staffErrObj).message}
                onRetry={() => void refetchStaff()}
              />
            ) : (
              <DataTable
                columns={staffColumns}
                data={staffList}
                rowKey={(r) => r.id}
                mobileCardRender={(row) => (
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#0D2621]">{row.name}</p>
                        <p className="text-xs text-[#64786E]">{row.email}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            row.role === "RESTAURANT_OWNER"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {row.role === "RESTAURANT_OWNER" ? "Owner" : "Staff"}
                        </span>
                        <StatusBadge status={row.status} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[#E2EBE6] pt-2 text-xs">
                      <span className="text-[#52665F]">{row.phone}</span>
                      {row.role === "RESTAURANT_OWNER" ? (
                        <span className="font-medium text-amber-800">Owner (Protected)</span>
                      ) : !isOwner ? (
                        <span className="text-[#64786E]">Owner only</span>
                      ) : row.status === "ACTIVE" ? (
                        <Button size="sm" variant="outline" onClick={() => setRemoveTarget(row)}>
                          Remove Access
                        </Button>
                      ) : (
                        <span className="text-[#64786E]">Inactive</span>
                      )}
                    </div>
                  </div>
                )}
                emptyTitle="No staff members found"
                emptyDescription="Invite team members to help operate your restaurant."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Staff Invitations</CardTitle>
              <CardDescription>
                Pending and completed invitations sent for this restaurant.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {invitesLoading ? (
              <TableSkeleton rows={3} />
            ) : (
              <DataTable
                columns={inviteColumns}
                data={invitations}
                rowKey={(r) => r.id}
                mobileCardRender={(row) => (
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="break-all text-xs font-semibold text-[#0D2621]">{row.email}</span>
                      <StatusBadge status={row.status ?? "PENDING"} />
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[#E2EBE6] pt-2 text-xs text-[#64786E]">
                      <span>Expires {formatDateTime(row.expiresAt)}</span>
                      {row.status === "PENDING" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600 hover:bg-red-50"
                          onClick={() => setRevokeInviteTarget(row)}
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  </div>
                )}
                emptyTitle="No invitations sent"
                emptyDescription="Click Invite Staff Member to send a secure onboarding link."
              />
            )}
          </CardContent>
        </Card>
      </div>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Staff Member"
        description="They will receive an email invitation link to set up their account."
        footer={
          <>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="invite-staff-form" loading={staffMutations.inviteStaff.isPending}>
              Send Invitation
            </Button>
          </>
        }
      >
        <form id="invite-staff-form" onSubmit={handleInvite} className="space-y-4">
          <FormField label="Staff Email Address" htmlFor="staff-invite-email" required>
            <Input
              id="staff-invite-email"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="manager@restaurant.ng"
            />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleConfirmRemove}
        title={removeTarget ? `Remove ${removeTarget.name}?` : "Remove Staff Member"}
        description="This revokes their access to manage orders and menus for this restaurant. At least one active staff member must remain."
        confirmLabel="Remove Access"
        variant="danger"
        loading={staffMutations.revokeMembership.isPending}
      />

      <ConfirmDialog
        open={Boolean(revokeInviteTarget)}
        onClose={() => setRevokeInviteTarget(null)}
        onConfirm={handleConfirmRevokeInvite}
        title="Revoke Invitation?"
        description={
          revokeInviteTarget
            ? `Cancel the pending invitation for ${revokeInviteTarget.email}?`
            : "Cancel this invitation?"
        }
        confirmLabel="Revoke Invitation"
        variant="danger"
        loading={staffMutations.revokeInvitation.isPending}
      />
    </RestaurantShell>
  );
}
