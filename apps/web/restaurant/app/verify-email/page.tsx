"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AUTH_CONSTRAINTS } from "@chovia/validation";
import {
  Button,
  FormField,
  Input,
  LoadingSpinner,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { AuthShell } from "../../components/AuthShell";
import { authService } from "../../services/authService";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const toast = useToast();

  const initialEmail = searchParams.get("email") ?? "";
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [signedToken, setSignedToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem("chovia_pending_verify_token");
      if (!raw) return;
      const parsed = JSON.parse(raw) as { email?: string; signedToken?: string };
      if (!initialEmail && parsed.email) setEmail(parsed.email);
      if (parsed.signedToken) setSignedToken(parsed.signedToken);
    } catch {
      // Ignore storage error
    }
  }, [initialEmail]);

  const handleResend = async () => {
    if (!email.trim()) {
      setError("Enter your account email before requesting a code.");
      return;
    }
    setResending(true);
    setError(null);
    try {
      const res = await authService.requestEmailVerification(email.trim().toLowerCase());
      setSignedToken(res.signedToken);
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(
            "chovia_pending_verify_token",
            JSON.stringify({ email: email.trim().toLowerCase(), signedToken: res.signedToken })
          );
        } catch {
          // Ignore storage error
        }
      }
      toast.success("Verification code sent", "Check your email inbox for the 6-digit OTP.");
    } catch (err) {
      setError(normalizeApiError(err).message);
    } finally {
      setResending(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError("Email address is required.");
      return;
    }
    if (!AUTH_CONSTRAINTS.otp.pattern.test(otp.trim())) {
      setError("Enter the 6-digit verification code.");
      return;
    }
    if (!signedToken) {
      setError("Verification session missing. Click 'Send / Resend OTP' to receive a fresh code.");
      return;
    }

    setSubmitting(true);
    try {
      await authService.verifyEmail(email.trim().toLowerCase(), otp.trim(), signedToken);
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.removeItem("chovia_pending_verify_token");
        } catch {
          // Ignore
        }
      }
      toast.success("Email verified", "Your account is active. Sign in to complete restaurant onboarding.");
      router.replace("/login");
    } catch (err) {
      setError(normalizeApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Verify your email"
      subtitle="Enter the 6-digit code sent to your email address to activate your restaurant partner account."
      footer={
        <p>
          Already verified?{" "}
          <Link href="/login" className="font-semibold text-[#235347] hover:underline">
            Back to sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleVerify} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            {error}
          </div>
        )}

        <FormField label="Email Address" htmlFor="verify-email" required>
          <Input
            id="verify-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="owner@restaurant.ng"
          />
        </FormField>

        <FormField label="6-Digit OTP Code" htmlFor="verify-otp" required>
          <Input
            id="verify-otp"
            inputMode="numeric"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            placeholder="123456"
            className="tracking-[0.25em] font-semibold"
          />
        </FormField>

        <div className="flex flex-col gap-2.5">
          <Button type="submit" size="lg" loading={submitting} className="w-full">
            Verify email
          </Button>
          <Button
            type="button"
            variant="outline"
            size="md"
            loading={resending}
            onClick={() => void handleResend()}
            className="w-full"
          >
            {signedToken ? "Resend OTP code" : "Send OTP code"}
          </Button>
        </div>
      </form>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6]">
          <LoadingSpinner label="Loading verification..." />
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
