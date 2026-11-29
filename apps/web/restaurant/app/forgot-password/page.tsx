"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AUTH_CONSTRAINTS } from "@chovia/validation";
import { Button, FormField, Input, normalizeApiError, useToast } from "@chovia/web-ui";
import { AuthShell } from "../../components/AuthShell";
import { authService } from "../../services/authService";

type Step = "REQUEST" | "VERIFY" | "COMPLETE";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const toast = useToast();

  const [step, setStep] = useState<Step>("REQUEST");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [signedToken, setSignedToken] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError("Enter your account email.");
      return;
    }
    setLoading(true);
    try {
      const res = await authService.requestPasswordReset(email.trim().toLowerCase());
      setSignedToken(res.signedToken);
      setStep("VERIFY");
      toast.success("Reset code requested", "If the account exists, an OTP has been sent to your email.");
    } catch (err) {
      setError(normalizeApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!AUTH_CONSTRAINTS.otp.pattern.test(otp.trim())) {
      setError("Enter a valid 6-digit OTP code.");
      return;
    }
    setLoading(true);
    try {
      const res = await authService.verifyPasswordReset(
        email.trim().toLowerCase(),
        otp.trim(),
        signedToken
      );
      setResetToken(res.resetToken);
      setStep("COMPLETE");
    } catch (err) {
      setError(normalizeApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (
      newPassword.length < AUTH_CONSTRAINTS.password.minLength ||
      !AUTH_CONSTRAINTS.password.pattern.test(newPassword)
    ) {
      setError(AUTH_CONSTRAINTS.password.message);
      return;
    }
    setLoading(true);
    try {
      await authService.completePasswordReset(email.trim().toLowerCase(), resetToken, newPassword);
      toast.success("Password updated", "Sign in with your new password.");
      router.replace("/login");
    } catch (err) {
      setError(normalizeApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle={
        step === "REQUEST"
          ? "Enter your registered email to receive a password reset OTP."
          : step === "VERIFY"
            ? "Enter the 6-digit OTP sent to your email."
            : "Choose a strong new password for your account."
      }
      footer={
        <Link href="/login" className="font-semibold text-[#235347] hover:underline">
          Back to sign in
        </Link>
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      )}

      {step === "REQUEST" && (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <FormField label="Work Email" htmlFor="reset-email" required>
            <Input
              id="reset-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@restaurant.ng"
            />
          </FormField>
          <Button type="submit" size="lg" loading={loading} className="w-full">
            Send reset OTP
          </Button>
        </form>
      )}

      {step === "VERIFY" && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <FormField label="6-Digit OTP" htmlFor="reset-otp" required>
            <Input
              id="reset-otp"
              inputMode="numeric"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              placeholder="123456"
              className="tracking-[0.25em] font-semibold"
            />
          </FormField>
          <Button type="submit" size="lg" loading={loading} className="w-full">
            Verify OTP
          </Button>
        </form>
      )}

      {step === "COMPLETE" && (
        <form onSubmit={handleCompleteReset} className="space-y-4">
          <FormField
            label="New Password"
            htmlFor="new-password"
            hint={AUTH_CONSTRAINTS.password.message}
            required
          >
            <Input
              id="new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password"
            />
          </FormField>
          <Button type="submit" size="lg" loading={loading} className="w-full">
            Save new password
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
