import { z } from "zod";
import { api } from "./api";
import { parseApiResponse } from "./restaurantService";

export const cuisineResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  imageUrl: z.string().nullable().optional(),
  isActive: z.boolean(),
  createdAt: z.string(),
});

export type CuisineResponseDto = z.infer<typeof cuisineResponseSchema>;

export const cuisinesListResponseSchema = z.array(cuisineResponseSchema);

export const taxonomyService = {
  async listCuisines(): Promise<CuisineResponseDto[]> {
    const { data } = await api.get<unknown>("/taxonomy/cuisines");
    return parseApiResponse("GET /taxonomy/cuisines", cuisinesListResponseSchema, data);
  },
};
