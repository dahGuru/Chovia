"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  KeyValueList,
  PageHeader,
  StatusBadge,
} from "@chovia/web-ui";
import { RestaurantShell } from "../../components/RestaurantShell";
import { useAuthStore } from "../../store/useAuthStore";
import { useActiveRestaurant } from "../../hooks/useRestaurantQueries";

export default function SettingsPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { activeRestaurant, restaurants } = useActiveRestaurant();

  return (
    <RestaurantShell requireRestaurant={false}>
      <PageHeader
        title="Account & Portal Settings"
        description="Inspect your authenticated partner session, role permissions, and connected store locations."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Settings" }]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Partner Account</CardTitle>
              <CardDescription>Verified via CHOVIA HttpOnly refresh session & JWT.</CardDescription>
            </div>
            {user && <StatusBadge status={user.status} />}
          </CardHeader>
          <CardContent className="space-y-4">
            <KeyValueList
              items={[
                { label: "Name", value: user ? `${user.firstName} ${user.lastName}` : "—" },
                { label: "Email", value: user?.email ?? "—" },
                { label: "Role", value: <span className="text-[#235347]">{user?.role ?? "—"}</span> },
                { label: "Email Verification", value: user?.emailVerified ? "Verified" : "Unverified" },
              ]}
            />

            <div className="flex flex-wrap gap-3 pt-1">
              <Link href="/forgot-password">
                <Button variant="outline" size="sm">
                  Reset Password via OTP
                </Button>
              </Link>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  void logout().then(() => router.replace("/login"));
                }}
              >
                Sign Out
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Managed Restaurants ({restaurants.length})</CardTitle>
              <CardDescription>Stores accessible under your active memberships.</CardDescription>
            </div>
            <Link href="/onboarding">
              <Button size="sm" variant="outline">
                Add New Store
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {restaurants.length === 0 ? (
              <p className="text-xs text-[#64786E]">No stores registered yet.</p>
            ) : (
              restaurants.map((store) => (
                <div
                  key={store.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 p-3.5"
                >
                  <div>
                    <p className="font-bold text-[#0D2621]">
                      {store.name}
                      {activeRestaurant?.id === store.id && (
                        <span className="ml-2 rounded-full bg-[#235347]/10 px-2 py-0.5 text-[10px] font-bold text-[#235347]">
                          Active
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-[#64786E]">{store.address}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={store.status} />
                    <StatusBadge status={store.availability} />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </RestaurantShell>
  );
}
