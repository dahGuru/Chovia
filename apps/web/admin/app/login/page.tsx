"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  BrandMark,
  Button,
  CheckCircleIcon,
  FormField,
  Input,
  LoadingSpinner,
  ShieldIcon,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { useAdminAuthStore } from "../../store/useAuthStore";

const adminLoginSchema = z.object({
  email: z.string().email("Enter a valid administrator email").trim().toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

type AdminLoginValues = z.infer<typeof adminLoginSchema>;

const ADMIN_PILLARS = [
  {
    title: "Merchant & Rider Onboarding",
    description: "Review new restaurant applications, verify signed rider KYC documents, and protect platform quality.",
  },
  {
    title: "Order & Refund Governance",
    description: "Monitor active order fulfillment across stores and process audited customer refunds cleanly.",
  },
  {
    title: "Full Audit Accountability",
    description: "Every administrative decision is verified on the server and captured in immutable audit logs.",
  },
] as const;

export default function AdminLoginPage() {
  const router = useRouter();
  const toast = useToast();
  const login = useAdminAuthStore((s) => s.login);
  const isAuthenticated = useAdminAuthStore((s) => s.isAuthenticated);
  const isHydrated = useAdminAuthStore((s) => s.isHydrated);
  const user = useAdminAuthStore((s) => s.user);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginValues>({
    resolver: zodResolver(adminLoginSchema),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    if (isHydrated && isAuthenticated && user?.role === "ADMIN") {
      router.replace("/");
    }
  }, [isHydrated, isAuthenticated, user, router]);

  if (!isHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6]">
        <LoadingSpinner label="Checking administrator session..." />
      </div>
    );
  }

  const onSubmit = async (values: AdminLoginValues) => {
    setServerError(null);
    try {
      await login(values.email, values.password);
      toast.success("Signed in", "CHOVIA Admin Operations active.");
      router.replace("/");
    } catch (err) {
      setServerError(normalizeApiError(err).message);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7F6] lg:grid lg:grid-cols-12">
      {/* Left Operations Brand Panel */}
      <aside className="relative hidden overflow-hidden bg-[#0D2621] text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#235347]/60 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-[#D4AF37]/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <BrandMark inverted size="lg" portalLabel="Admin Operations" />

          <div className="mt-14 max-w-md space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#D4AF37]">
              Platform Operations Console
            </p>
            <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-white">
              Trusted oversight across restaurants, riders, and settlements.
            </h2>
            <p className="text-sm leading-relaxed text-[#B9CEC7]">
              Restricted console for CHOVIA operations, compliance, and finance administrators.
            </p>
          </div>

          <ul className="mt-10 max-w-md space-y-5">
            {ADMIN_PILLARS.map((item) => (
              <li key={item.title} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#235347] text-[#E8CF74]">
                  <CheckCircleIcon size={15} />
                </span>
                <div>
                  <p className="text-sm font-bold text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#A8C0B8]">{item.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-6 text-xs text-[#8FA89F]">
          <span>CHOVIA Marketplace Governance</span>
          <span>Authorized Personnel Only</span>
        </div>
      </aside>

      {/* Right Sign-In Column */}
      <main className="flex min-h-screen flex-col justify-center px-4 py-10 sm:px-8 lg:col-span-7 lg:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex flex-col items-center text-center lg:items-start lg:text-left">
            <div className="lg:hidden">
              <BrandMark size="md" portalLabel="Admin Operations" />
            </div>
            <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-[#0D2621] lg:mt-0 lg:text-[26px]">
              Administrator Sign In
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#52665F]">
              Restricted to authorized CHOVIA operations, compliance, and finance personnel.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2EBE6] bg-white p-6 shadow-[0_4px_20px_rgba(13,38,33,0.05)] sm:p-8">
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              {serverError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {serverError}
                </div>
              )}

              <FormField label="Admin Email" htmlFor="admin-email" error={errors.email?.message} required>
                <Input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  placeholder="admin@chovia.ng"
                  hasError={Boolean(errors.email)}
                  {...register("email")}
                />
              </FormField>

              <FormField
                label="Password"
                htmlFor="admin-password"
                error={errors.password?.message}
                required
              >
                <Input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter administrator password"
                  hasError={Boolean(errors.password)}
                  {...register("password")}
                />
              </FormField>

              <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
                Sign in to Operations
              </Button>
            </form>

            <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9] px-3.5 py-2.5 text-xs text-[#52665F]">
              <ShieldIcon size={16} className="shrink-0 text-[#235347]" />
              <span>Protected by HttpOnly session cookies, CSRF checks, and live DB role guards.</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
