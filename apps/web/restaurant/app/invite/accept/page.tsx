"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AUTH_CONSTRAINTS, normalizeNigerianPhone } from "@chovia/validation";
import {
  Button,
  FormField,
  Input,
  LoadingSpinner,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { AuthShell } from "../../../components/AuthShell";
import { staffService } from "../../../services/staffService";

const acceptInviteSchema = z.object({
  token: z.string().min(1, "Invitation token is required").trim(),
  email: z.string().email("Enter invited email address").trim().toLowerCase(),
  firstName: z.string().min(1, "First name is required").max(100).trim(),
  lastName: z.string().min(1, "Last name is required").max(100).trim(),
  phone: z
    .string()
    .min(1, "Phone number is required")
    .refine((v) => normalizeNigerianPhone(v) !== null, {
      message: "Enter a valid Nigerian (080...) or E.164 (+234...) phone number",
    }),
  password: z
    .string()
    .min(AUTH_CONSTRAINTS.password.minLength)
    .max(AUTH_CONSTRAINTS.password.maxLength)
    .regex(AUTH_CONSTRAINTS.password.pattern, AUTH_CONSTRAINTS.password.message),
});

type AcceptInviteFormValues = z.infer<typeof acceptInviteSchema>;

function AcceptInviteContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AcceptInviteFormValues>({
    resolver: zodResolver(acceptInviteSchema),
    defaultValues: {
      token: searchParams.get("token") ?? "",
      email: searchParams.get("email") ?? "",
      firstName: "",
      lastName: "",
      phone: "",
      password: "",
    },
  });

  const onSubmit = async (values: AcceptInviteFormValues) => {
    setServerError(null);
    const normalizedPhone = normalizeNigerianPhone(values.phone);
    if (!normalizedPhone) {
      setServerError("Invalid phone number.");
      return;
    }

    try {
      await staffService.acceptInvitation({
        token: values.token,
        email: values.email,
        firstName: values.firstName,
        lastName: values.lastName,
        phone: normalizedPhone,
        password: values.password,
      });
      toast.success("Invitation accepted", "You can now sign in with your email and password.");
      router.replace("/login");
    } catch (err) {
      setServerError(normalizeApiError(err).message);
    }
  };

  return (
    <AuthShell
      title="Accept staff invitation"
      subtitle="Complete your CHOVIA profile to join your restaurant team."
      footer={
        <Link href="/login" className="font-semibold text-[#235347] hover:underline">
          Already have access? Sign in
        </Link>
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

        <FormField label="Invitation Token" htmlFor="invite-token" error={errors.token?.message} required>
          <Input
            id="invite-token"
            placeholder="Paste invitation token"
            hasError={Boolean(errors.token)}
            {...register("token")}
          />
        </FormField>

        <FormField label="Invited Email" htmlFor="invite-email" error={errors.email?.message} required>
          <Input
            id="invite-email"
            type="email"
            placeholder="staff@restaurant.ng"
            hasError={Boolean(errors.email)}
            {...register("email")}
          />
        </FormField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="First Name" htmlFor="invite-firstName" error={errors.firstName?.message} required>
            <Input id="invite-firstName" hasError={Boolean(errors.firstName)} {...register("firstName")} />
          </FormField>
          <FormField label="Last Name" htmlFor="invite-lastName" error={errors.lastName?.message} required>
            <Input id="invite-lastName" hasError={Boolean(errors.lastName)} {...register("lastName")} />
          </FormField>
        </div>

        <FormField label="Phone Number" htmlFor="invite-phone" error={errors.phone?.message} required>
          <Input
            id="invite-phone"
            type="tel"
            placeholder="0803 123 4567"
            hasError={Boolean(errors.phone)}
            {...register("phone")}
          />
        </FormField>

        <FormField
          label="Account Password"
          htmlFor="invite-password"
          hint={`New account: ${AUTH_CONSTRAINTS.password.message}. Existing CHOVIA staff account: enter your existing password (it will not be overwritten).`}
          error={errors.password?.message}
          required
        >
          <Input
            id="invite-password"
            type="password"
            placeholder="Create or verify password"
            hasError={Boolean(errors.password)}
            {...register("password")}
          />
        </FormField>

        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Join restaurant team
        </Button>
      </form>
    </AuthShell>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6]">
          <LoadingSpinner label="Loading invitation..." />
        </div>
      }
    >
      <AcceptInviteContent />
    </Suspense>
  );
}
