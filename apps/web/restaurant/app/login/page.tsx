"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Button,
  FormField,
  Input,
  LoadingSpinner,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { AuthShell } from "../../components/AuthShell";
import { useAuthStore } from "../../store/useAuthStore";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address").trim().toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const toast = useToast();
  const login = useAuthStore((s) => s.login);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const user = useAuthStore((s) => s.user);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    if (isHydrated && isAuthenticated && user?.role === "RESTAURANT_STAFF") {
      router.replace("/");
    }
  }, [isHydrated, isAuthenticated, user, router]);

  if (!isHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6]">
        <LoadingSpinner label="Checking session..." />
      </div>
    );
  }

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      await login(values.email, values.password);
      toast.success("Welcome back", "Signed in to CHOVIA Restaurant Portal.");
      router.replace("/");
    } catch (err) {
      const normalized = normalizeApiError(err);
      setServerError(normalized.message);
    }
  };

  return (
    <AuthShell
      title="Sign in to your kitchen"
      subtitle="Manage live orders, menu items, operating hours, and staff from one workspace."
      footer={
        <p>
          New restaurant partner?{" "}
          <Link href="/register" className="font-semibold text-[#235347] hover:underline">
            Create partner account
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            {serverError}
          </div>
        )}

        <FormField label="Work Email" htmlFor="email" error={errors.email?.message} required>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="owner@restaurant.ng"
            hasError={Boolean(errors.email)}
            {...register("email")}
          />
        </FormField>

        <FormField label="Password" htmlFor="password" error={errors.password?.message} required>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            hasError={Boolean(errors.password)}
            {...register("password")}
          />
        </FormField>

        <div className="flex items-center justify-between text-xs">
          <Link href="/verify-email" className="font-medium text-[#52665F] hover:text-[#235347]">
            Verify email with OTP
          </Link>
          <Link href="/forgot-password" className="font-semibold text-[#235347] hover:underline">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
}
