"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AUTH_CONSTRAINTS, normalizeNigerianPhone } from "@chovia/validation";
import { Button, FormField, Input, normalizeApiError, useToast } from "@chovia/web-ui";
import { AuthShell } from "../../components/AuthShell";
import { authService } from "../../services/authService";

const registerSchema = z.object({
  firstName: z.string().min(1, "First name is required").max(100).trim(),
  lastName: z.string().min(1, "Last name is required").max(100).trim(),
  email: z.string().email("Enter a valid email address").trim().toLowerCase(),
  phone: z
    .string()
    .min(1, "Phone number is required")
    .refine((val) => normalizeNigerianPhone(val) !== null, {
      message: "Enter a valid Nigerian (e.g. 08031234567) or E.164 (+234...) phone number",
    }),
  password: z
    .string()
    .min(
      AUTH_CONSTRAINTS.password.minLength,
      `Password must be at least ${AUTH_CONSTRAINTS.password.minLength} characters`
    )
    .max(AUTH_CONSTRAINTS.password.maxLength)
    .regex(AUTH_CONSTRAINTS.password.pattern, AUTH_CONSTRAINTS.password.message),
});

type RegisterFormValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { firstName: "", lastName: "", email: "", phone: "", password: "" },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    const normalizedPhone = normalizeNigerianPhone(values.phone);
    if (!normalizedPhone) {
      setServerError("Invalid phone number format.");
      return;
    }

    try {
      const response = await authService.registerPartner({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        phone: normalizedPhone,
        password: values.password,
      });

      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(
            "chovia_pending_verify_token",
            JSON.stringify({
              email: response.user.email,
              signedToken: response.otpData.signedToken,
            })
          );
        } catch {
          // Non-fatal; user can resend verification code on next screen
        }
      }

      if (response.emailDeliveryStatus === "FAILED_RETRYABLE") {
        toast.warning(
          "Account created, email delayed",
          "We could not confirm email delivery immediately. You can resend the OTP on the next step."
        );
      } else {
        toast.success("Partner account created", "Check your inbox for your 6-digit verification code.");
      }

      router.push(`/verify-email?email=${encodeURIComponent(response.user.email)}`);
    } catch (err) {
      const normalized = normalizeApiError(err);
      setServerError(normalized.message);
    }
  };

  return (
    <AuthShell
      title="Become a CHOVIA partner"
      subtitle="Register your partner account first, verify your email, then set up your restaurant profile."
      footer={
        <p>
          Already registered?{" "}
          <Link href="/login" className="font-semibold text-[#235347] hover:underline">
            Sign in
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

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="First Name" htmlFor="firstName" error={errors.firstName?.message} required>
            <Input
              id="firstName"
              placeholder="Amaka"
              hasError={Boolean(errors.firstName)}
              {...register("firstName")}
            />
          </FormField>

          <FormField label="Last Name" htmlFor="lastName" error={errors.lastName?.message} required>
            <Input
              id="lastName"
              placeholder="Okafor"
              hasError={Boolean(errors.lastName)}
              {...register("lastName")}
            />
          </FormField>
        </div>

        <FormField label="Work Email" htmlFor="email" error={errors.email?.message} required>
          <Input
            id="email"
            type="email"
            placeholder="partner@restaurant.ng"
            hasError={Boolean(errors.email)}
            {...register("email")}
          />
        </FormField>

        <FormField
          label="Phone Number"
          htmlFor="phone"
          hint="Nigerian format (080...) or E.164 (+234...)"
          error={errors.phone?.message}
          required
        >
          <Input
            id="phone"
            type="tel"
            placeholder="0803 123 4567"
            hasError={Boolean(errors.phone)}
            {...register("phone")}
          />
        </FormField>

        <FormField
          label="Password"
          htmlFor="password"
          hint="At least 8 chars with uppercase, lowercase, and a number."
          error={errors.password?.message}
          required
        >
          <Input
            id="password"
            type="password"
            placeholder="Create a strong password"
            hasError={Boolean(errors.password)}
            {...register("password")}
          />
        </FormField>

        <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
          Create partner account
        </Button>
      </form>
    </AuthShell>
  );
}
