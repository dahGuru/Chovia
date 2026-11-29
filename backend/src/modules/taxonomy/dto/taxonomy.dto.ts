import { z } from "zod";

export const cuisineResponseSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    imageUrl: z.string().nullable().optional(),
    isActive: z.boolean(),
    createdAt: z.string(),
  })
  .strict();

export type CuisineResponseDto = z.infer<typeof cuisineResponseSchema>;

export const globalCategoryResponseSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    slug: z.string(),
    kind: z.enum(["FOOD", "DRINK"]),
    description: z.string().nullable().optional(),
    imageUrl: z.string().nullable().optional(),
    sortOrder: z.number().int(),
    isActive: z.boolean(),
    createdAt: z.string(),
  })
  .strict();

export type GlobalCategoryResponseDto = z.infer<typeof globalCategoryResponseSchema>;

export const listGlobalCategoriesQuerySchema = z.object({
  kind: z.enum(["FOOD", "DRINK"]).optional(),
});
