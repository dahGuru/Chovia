import { prisma } from "../../database/prisma.js";
import type {
  CuisineResponseDto,
  GlobalCategoryResponseDto,
} from "./dto/taxonomy.dto.js";

export class TaxonomyService {
  async listActiveCuisines(): Promise<CuisineResponseDto[]> {
    const cuisines = await prisma.cuisineCategory.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    });

    return cuisines.map((c) => ({
      id: c.id,
      name: c.name,
      imageUrl: c.imageUrl ?? null,
      isActive: c.isActive,
      createdAt: c.createdAt.toISOString(),
    }));
  }

  async listActiveGlobalCategories(kind?: "FOOD" | "DRINK"): Promise<GlobalCategoryResponseDto[]> {
    const categories = await prisma.globalCategory.findMany({
      where: {
        isActive: true,
        ...(kind ? { kind } : {}),
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });

    return categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      kind: cat.kind,
      description: cat.description ?? null,
      imageUrl: cat.imageUrl ?? null,
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
      createdAt: cat.createdAt.toISOString(),
    }));
  }
}

export const taxonomyService = new TaxonomyService();
