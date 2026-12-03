import { z } from "zod";

export const commissionConfigParamsSchema = z.object({ restaurantId: z.string().uuid() }).strict();
export const commissionConfigRequestSchema = z
  .object({ rateBps: z.number().int().min(0).max(10000) })
  .strict();
export const commissionConfigResponseSchema = z
  .object({
    id: z.string().uuid(),
    restaurantId: z.string().uuid().nullable(),
    rateBps: z.number().int().min(0).max(10000),
    effectiveFrom: z.string().datetime(),
    effectiveTo: z.string().datetime().nullable(),
    status: z.enum(["ACTIVE", "INACTIVE"]),
  })
  .strict();

export type CommissionConfigRequestDto = z.infer<typeof commissionConfigRequestSchema>;
