import { z } from "zod";
import { AUTH_CONSTRAINTS } from "@chovia/validation";

export const identityChangeValuesSchema = z
  .object({
    restaurantName: z.string().min(2).max(100).trim().optional(),
    restaurantEmail: z.string().email().toLowerCase().trim().optional(),
    restaurantPhone: z
      .string()
      .regex(AUTH_CONSTRAINTS.phone.pattern, AUTH_CONSTRAINTS.phone.message)
      .trim()
      .optional(),
    ownerName: z.string().min(2).max(100).trim().optional(),
    ownerEmail: z.string().email().toLowerCase().trim().optional(),
    ownerPhone: z
      .string()
      .regex(AUTH_CONSTRAINTS.phone.pattern, AUTH_CONSTRAINTS.phone.message)
      .trim()
      .optional(),
  })
  .strict();

export type IdentityChangeValuesDto = z.infer<typeof identityChangeValuesSchema>;

export const createIdentityChangeRequestSchema = z
  .object({
    proposedValues: identityChangeValuesSchema,
    reason: z
      .string()
      .min(5, "Please provide a reason of at least 5 characters")
      .max(500)
      .trim(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const hasAnyField = Object.values(val.proposedValues).some(
      (entry) => entry !== undefined && entry !== ""
    );
    if (!hasAnyField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["proposedValues"],
        message: "At least one proposed identity change field must be provided",
      });
    }
  });

export type CreateIdentityChangeRequestDto = z.infer<typeof createIdentityChangeRequestSchema>;

export const identityChangeRequestResponseSchema = z
  .object({
    id: z.string().uuid(),
    restaurantId: z.string().uuid(),
    restaurantName: z.string().optional(),
    requestedByUserId: z.string().uuid(),
    requestedByName: z.string().nullable().optional(),
    status: z.enum(["PENDING", "APPROVED", "REJECTED"]),
    currentValues: z.record(z.string(), z.unknown()),
    proposedValues: z.record(z.string(), z.unknown()),
    reason: z.string().nullable().optional(),
    rejectionReason: z.string().nullable().optional(),
    reviewedByUserId: z.string().uuid().nullable().optional(),
    reviewedByName: z.string().nullable().optional(),
    reviewedAt: z.string().nullable().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export type IdentityChangeRequestResponseDto = z.infer<typeof identityChangeRequestResponseSchema>;
