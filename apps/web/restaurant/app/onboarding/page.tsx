"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { GEOSPATIAL_CONSTRAINTS, normalizeNigerianPhone } from "@chovia/validation";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Input,
  PageHeader,
  Textarea,
  cn,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { LocationPicker } from "../../components/LocationPicker";
import { RestaurantShell } from "../../components/RestaurantShell";
import {
  useActiveRestaurant,
  useCreateRestaurant,
  useCuisines,
} from "../../hooks/useRestaurantQueries";

const onboardingSchema = z.object({
  name: z.string().min(2, "Restaurant name must be at least 2 characters").max(100).trim(),
  description: z.string().max(500).optional(),
  phone: z
    .string()
    .min(1, "Store phone is required")
    .refine((v) => normalizeNigerianPhone(v) !== null, {
      message: "Enter a valid Nigerian (080...) or E.164 (+234...) phone number",
    }),
  email: z.string().email("Enter a valid email").optional().or(z.literal("")),
  address: z.string().min(5, "Select a valid Nigerian street address").max(255).trim(),
  placeId: z.string().nullable().optional(),
  latitude: z.coerce
    .number()
    .min(GEOSPATIAL_CONSTRAINTS.latitude.min)
    .max(GEOSPATIAL_CONSTRAINTS.latitude.max),
  longitude: z.coerce
    .number()
    .min(GEOSPATIAL_CONSTRAINTS.longitude.min)
    .max(GEOSPATIAL_CONSTRAINTS.longitude.max),
  maxDeliveryDistanceKm: z.coerce.number().positive().max(30),
});

type OnboardingFormValues = z.infer<typeof onboardingSchema>;
type OnboardingFormInput = z.input<typeof onboardingSchema>;

export default function OnboardingPage() {
  const router = useRouter();
  const toast = useToast();
  const { restaurants, activeRestaurant, isLoading: restaurantsLoading } = useActiveRestaurant();
  const { data: cuisines = [] } = useCuisines();
  const createRestaurant = useCreateRestaurant();
  const [selectedCuisineIds, setSelectedCuisineIds] = useState<string[]>([]);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingFormInput, unknown, OnboardingFormValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      name: "",
      description: "",
      phone: "",
      email: "",
      address: "",
      placeId: null,
      latitude: 6.5244,
      longitude: 3.3792,
      maxDeliveryDistanceKm: 10,
    },
  });

  const watchedAddress = watch("address");
  const watchedPlaceId = watch("placeId");
  const watchedLat = Number(watch("latitude") ?? 6.5244);
  const watchedLng = Number(watch("longitude") ?? 3.3792);

  const toggleCuisine = (id: string) => {
    setSelectedCuisineIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const onSubmit = async (values: OnboardingFormValues) => {
    const normalizedPhone = normalizeNigerianPhone(values.phone);
    if (!normalizedPhone) {
      toast.error("Invalid phone", "Please provide a valid Nigerian or E.164 phone number.");
      return;
    }

    try {
      await createRestaurant.mutateAsync({
        name: values.name,
        phone: normalizedPhone,
        address: values.address,
        ...(values.placeId ? { placeId: values.placeId } : {}),
        latitude: values.latitude,
        longitude: values.longitude,
        maxDeliveryDistanceKm: values.maxDeliveryDistanceKm,
        ...(values.description?.trim() ? { description: values.description.trim() } : {}),
        ...(values.email?.trim() ? { email: values.email.trim() } : {}),
        ...(selectedCuisineIds.length > 0 ? { cuisineIds: selectedCuisineIds } : {}),
      });
      toast.success(
        "Restaurant submitted",
        "Your application is pending CHOVIA admin review. You can set up your menu and hours now."
      );
      router.replace("/");
    } catch (err) {
      toast.error("Could not create restaurant", normalizeApiError(err).message);
    }
  };

  if (!restaurantsLoading && restaurants.length > 0 && activeRestaurant) {
    return (
      <RestaurantShell requireRestaurant={false}>
        <div className="mx-auto max-w-2xl py-8">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Restaurant Already Registered</CardTitle>
                <CardDescription>
                  Each CHOVIA owner account can manage one registered restaurant.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-[#52665F]">
              <p>
                Your account is already linked to{" "}
                <strong className="text-[#0D2621]">{activeRestaurant.name}</strong>.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => router.replace("/")}>Go to Overview</Button>
                <Button variant="outline" onClick={() => router.replace("/profile")}>
                  Manage Store Profile
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </RestaurantShell>
    );
  }

  return (
    <RestaurantShell requireRestaurant={false}>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title="Register your restaurant"
          description="Submit your store details for CHOVIA review. Once approved by an admin, you can open your store to customers."
          breadcrumbs={[{ label: "Onboarding" }]}
        />

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Store Details & Delivery Coverage</CardTitle>
              <CardDescription>
                Accurate coordinates ensure customers within range can find your restaurant and riders receive proper dispatch routes.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Restaurant Name" htmlFor="name" error={errors.name?.message} required>
                  <Input id="name" placeholder="Buka Kitchen Victoria Island" hasError={Boolean(errors.name)} {...register("name")} />
                </FormField>

                <FormField label="Store Phone" htmlFor="phone" error={errors.phone?.message} required>
                  <Input id="phone" placeholder="0803 123 4567" hasError={Boolean(errors.phone)} {...register("phone")} />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Contact Email" htmlFor="email" error={errors.email?.message}>
                  <Input id="email" type="email" placeholder="orders@bukakitchen.ng" hasError={Boolean(errors.email)} {...register("email")} />
                </FormField>

                <FormField
                  label="Max Delivery Radius (km)"
                  htmlFor="maxDeliveryDistanceKm"
                  error={errors.maxDeliveryDistanceKm?.message}
                  required
                >
                  <Input
                    id="maxDeliveryDistanceKm"
                    type="number"
                    step="0.5"
                    hasError={Boolean(errors.maxDeliveryDistanceKm)}
                    {...register("maxDeliveryDistanceKm")}
                  />
                </FormField>
              </div>

              <LocationPicker
                value={{
                  address: watchedAddress || "14 Adeola Odeku Street, Victoria Island, Lagos, Nigeria",
                  placeId: watchedPlaceId ?? null,
                  latitude: Number.isFinite(watchedLat) ? watchedLat : 6.5244,
                  longitude: Number.isFinite(watchedLng) ? watchedLng : 3.3792,
                }}
                onChange={(next) => {
                  setValue("address", next.address, { shouldValidate: true });
                  setValue("placeId", next.placeId ?? null);
                  setValue("latitude", next.latitude, { shouldValidate: true });
                  setValue("longitude", next.longitude, { shouldValidate: true });
                }}
              />
              {errors.address?.message && (
                <p className="text-xs font-medium text-red-600">{errors.address.message}</p>
              )}

              <FormField label="Store Description" htmlFor="description" error={errors.description?.message}>
                <Textarea
                  id="description"
                  placeholder="Authentic Nigerian jollof, grills, and fresh soups prepared daily."
                  hasError={Boolean(errors.description)}
                  {...register("description")}
                />
              </FormField>

              {cuisines.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#0D2621]">Cuisine Categories</p>
                  <div className="flex flex-wrap gap-2">
                    {cuisines.map((c) => {
                      const active = selectedCuisineIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleCuisine(c.id)}
                          className={cn(
                            "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                            active
                              ? "border-[#235347] bg-[#235347] text-white"
                              : "border-[#E2EBE6] bg-white text-[#52665F] hover:border-[#235347]/40"
                          )}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <Button type="submit" size="lg" loading={isSubmitting || createRestaurant.isPending}>
                  Submit restaurant for approval
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </RestaurantShell>
  );
}
