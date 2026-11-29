"use client";

import { useState } from "react";
import {
  BellIcon,
  Button,
  Card,
  CardContent,
  CheckIcon,
  EmptyState,
  ErrorState,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
  Tabs,
  cn,
  formatDateTime,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { RestaurantShell } from "../../components/RestaurantShell";
import {
  useNotificationMutations,
  useNotifications,
} from "../../hooks/useRestaurantQueries";

export default function NotificationsPage() {
  const toast = useToast();
  const [filter, setFilter] = useState<"ALL" | "UNREAD">("ALL");

  const { data: notifications = [], isLoading, isError, error, refetch } = useNotifications();
  const { markAsRead, markAllAsRead } = useNotificationMutations();

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const visibleNotifications =
    filter === "UNREAD" ? notifications.filter((n) => !n.isRead) : notifications;

  const handleMarkAll = async () => {
    try {
      await markAllAsRead.mutateAsync();
      toast.success("All notifications marked as read");
    } catch (err) {
      toast.error("Action failed", normalizeApiError(err).message);
    }
  };

  const handleMarkOne = async (id: string) => {
    try {
      await markAsRead.mutateAsync(id);
    } catch (err) {
      toast.error("Action failed", normalizeApiError(err).message);
    }
  };

  return (
    <RestaurantShell requireRestaurant={false}>
      <PageHeader
        title="Notifications"
        description="Alerts for newly paid customer orders, order cancellations, and store review updates."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Notifications" }]}
        actions={
          unreadCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<CheckIcon size={14} />}
              loading={markAllAsRead.isPending}
              onClick={() => void handleMarkAll()}
            >
              Mark All Read ({unreadCount})
            </Button>
          )
        }
      />

      <div className="space-y-4">
        <Tabs
          items={[
            { id: "ALL", label: "All", count: notifications.length },
            { id: "UNREAD", label: "Unread", count: unreadCount },
          ]}
          activeId={filter}
          onChange={(id) => setFilter(id as "ALL" | "UNREAD")}
        />

        {isLoading ? (
          <LoadingSpinner label="Loading notifications..." />
        ) : isError ? (
          <ErrorState
            title="Could not load notifications"
            message={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        ) : visibleNotifications.length === 0 ? (
          <EmptyState
            icon={<BellIcon size={22} />}
            title={filter === "UNREAD" ? "No unread notifications" : "No notifications yet"}
            description="New order and store status updates will appear here automatically."
          />
        ) : (
          <Card>
            <CardContent className="divide-y divide-[#E2EBE6] p-0">
              {visibleNotifications.map((notif) => (
                <div
                  key={notif.id}
                  className={cn(
                    "flex flex-wrap items-start justify-between gap-4 px-5 py-4 transition-colors",
                    !notif.isRead && "bg-[#235347]/[0.03]"
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!notif.isRead && (
                        <span className="h-2 w-2 rounded-full bg-[#D4AF37]" aria-label="Unread" />
                      )}
                      <h3 className="text-sm font-bold text-[#0D2621]">{notif.title}</h3>
                      <StatusBadge status={notif.type} />
                      <span className="text-xs text-[#64786E]">{formatDateTime(notif.createdAt)}</span>
                    </div>
                    <p className="text-sm text-[#52665F]">{notif.message}</p>
                  </div>
                  {!notif.isRead && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={markAsRead.isPending}
                      onClick={() => void handleMarkOne(notif.id)}
                    >
                      Mark Read
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </RestaurantShell>
  );
}
