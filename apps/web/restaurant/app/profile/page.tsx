"use client";

import { useEffect, useState } from "react";
import { GEOSPATIAL_CONSTRAINTS, normalizeNigerianPhone } from "@chovia/validation";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FileUploadDropzone,
  FormField,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatusBadge,
  Switch,
  Textarea,
  cn,
  formatDateTime,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { LocationPicker } from "../../components/LocationPicker";
import { RestaurantShell } from "../../components/RestaurantShell";
import {
  useActiveRestaurant,
  useCuisines,
  useIdentityChangeRequests,
  useOperatingHours,
  useRequestIdentityChange,
  useUpdateRestaurant,
  useUpdateRestaurantAvailability,
  useUpsertOperatingHours,
} from "../../hooks/useRestaurantQueries";
import { uploadService } from "../../services/uploadService";
import type { DayOfWeek, OperatingHourEntry } from "../../types/restaurant-portal";

const DAY_LABELS: Record<DayOfWeek, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

export default function ProfileAndHoursPage() {
  const toast = useToast();
  const { activeRestaurant } = useActiveRestaurant();
  const restaurantId = activeRestaurant?.id ?? "";
  const isOwner = activeRestaurant?.membershipRole === "RESTAURANT_OWNER";

  const { data: cuisines = [] } = useCuisines();
  const { data: operatingHoursData, isLoading: hoursLoading } = useOperatingHours(restaurantId);
  const { data: identityRequests = [] } = useIdentityChangeRequests(restaurantId);

  const updateRestaurant = useUpdateRestaurant(restaurantId);
  const updateAvailability = useUpdateRestaurantAvailability(restaurantId);
  const upsertHours = useUpsertOperatingHours(restaurantId);
  const requestIdentityChange = useRequestIdentityChange(restaurantId);

  // Operational profile state synced from activeRestaurant
  const [address, setAddress] = useState("");
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [latitude, setLatitude] = useState("6.5244");
  const [longitude, setLongitude] = useState("3.3792");
  const [maxRadius, setMaxRadius] = useState("10");
  const [selectedCuisineIds, setSelectedCuisineIds] = useState<string[]>([]);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [hoursDraft, setHoursDraft] = useState<OperatingHourEntry[]>([]);

  // Owner identity change modal state
  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [reqRestaurantName, setReqRestaurantName] = useState("");
  const [reqRestaurantEmail, setReqRestaurantEmail] = useState("");
  const [reqRestaurantPhone, setReqRestaurantPhone] = useState("");
  const [reqOwnerName, setReqOwnerName] = useState("");
  const [reqOwnerEmail, setReqOwnerEmail] = useState("");
  const [reqOwnerPhone, setReqOwnerPhone] = useState("");
  const [reqReason, setReqReason] = useState("");

  useEffect(() => {
    if (!activeRestaurant) return;
    setAddress(activeRestaurant.address);
    setPlaceId(activeRestaurant.placeId ?? null);
    setDescription(activeRestaurant.description ?? "");
    setLatitude(String(activeRestaurant.latitude));
    setLongitude(String(activeRestaurant.longitude));
    setMaxRadius(String(activeRestaurant.maxDeliveryDistanceKm));
    setSelectedCuisineIds(activeRestaurant.cuisineIds ?? []);
  }, [activeRestaurant]);

  const hasPendingIdentityRequest = identityRequests.some((r) => r.status === "PENDING");

  const openIdentityModal = () => {
    if (!activeRestaurant) return;
    setReqRestaurantName(activeRestaurant.name);
    setReqRestaurantEmail(activeRestaurant.email ?? "");
    setReqRestaurantPhone(activeRestaurant.phone);
    setReqOwnerName(activeRestaurant.owner?.name ?? "");
    setReqOwnerEmail(activeRestaurant.owner?.email ?? "");
    setReqOwnerPhone(activeRestaurant.owner?.phone ?? "");
    setReqReason("");
    setIdentityModalOpen(true);
  };

  useEffect(() => {
    if (operatingHoursData) {
      setHoursDraft(operatingHoursData);
    }
  }, [operatingHoursData]);

  const handleToggleAvailability = async (nextOpen: boolean) => {
    if (!restaurantId) return;
    try {
      await updateAvailability.mutateAsync({
        availability: nextOpen ? "OPEN" : "CLOSED",
        manualClosure: !nextOpen,
      });
      toast.success("Availability updated", nextOpen ? "Store is now OPEN." : "Store is CLOSED.");
    } catch (err) {
      toast.error("Availability update failed", normalizeApiError(err).message);
    }
  };

  const handleLogoUpload = async (file: File) => {
    if (!restaurantId) return;
    setUploadingLogo(true);
    try {
      const uploaded = await uploadService.uploadRestaurantImage(file, "restaurants", restaurantId);
      await updateRestaurant.mutateAsync({ logoUrl: uploaded.secureUrl });
      toast.success("Store logo updated");
    } catch (err) {
      toast.error("Logo upload failed", normalizeApiError(err).message);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleCoverUpload = async (file: File) => {
    if (!restaurantId) return;
    setUploadingCover(true);
    try {
      const uploaded = await uploadService.uploadRestaurantImage(file, "restaurants", restaurantId);
      await updateRestaurant.mutateAsync({ coverImageUrl: uploaded.secureUrl });
      toast.success("Cover image updated");
    } catch (err) {
      toast.error("Cover upload failed", normalizeApiError(err).message);
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    const radNum = Number(maxRadius);

    if (isOwner) {
      if (
        !Number.isFinite(latNum) ||
        latNum < GEOSPATIAL_CONSTRAINTS.latitude.min ||
        latNum > GEOSPATIAL_CONSTRAINTS.latitude.max ||
        !Number.isFinite(lngNum) ||
        lngNum < GEOSPATIAL_CONSTRAINTS.longitude.min ||
        lngNum > GEOSPATIAL_CONSTRAINTS.longitude.max
      ) {
        toast.error("Invalid coordinates", "Select a verified Nigerian location from the map picker.");
        return;
      }

      if (!Number.isFinite(radNum) || radNum <= 0 || radNum > 30) {
        toast.error("Invalid delivery radius", "Delivery distance must be between 0.5 and 30 km.");
        return;
      }
    }

    try {
      await updateRestaurant.mutateAsync({
        description: description.trim(),
        cuisineIds: selectedCuisineIds,
        ...(isOwner
          ? {
              address: address.trim(),
              placeId,
              latitude: latNum,
              longitude: lngNum,
              maxDeliveryDistanceKm: radNum,
            }
          : {}),
      });
      toast.success("Store profile saved", "Storefront details and location synced.");
    } catch (err) {
      toast.error("Save failed", normalizeApiError(err).message);
    }
  };

  const handleSubmitIdentityChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRestaurant) return;

    const proposedValues: Record<string, string> = {};
    if (reqRestaurantName.trim() && reqRestaurantName.trim() !== activeRestaurant.name) {
      proposedValues.restaurantName = reqRestaurantName.trim();
    }
    if (
      reqRestaurantEmail.trim().toLowerCase() &&
      reqRestaurantEmail.trim().toLowerCase() !== (activeRestaurant.email ?? "").toLowerCase()
    ) {
      proposedValues.restaurantEmail = reqRestaurantEmail.trim().toLowerCase();
    }
    if (reqRestaurantPhone.trim() && reqRestaurantPhone.trim() !== activeRestaurant.phone) {
      const normalized = normalizeNigerianPhone(reqRestaurantPhone);
      if (!normalized) {
        toast.error("Invalid store phone", "Enter a valid Nigerian or E.164 phone number.");
        return;
      }
      proposedValues.restaurantPhone = normalized;
    }
    if (reqOwnerName.trim() && reqOwnerName.trim() !== (activeRestaurant.owner?.name ?? "")) {
      proposedValues.ownerName = reqOwnerName.trim();
    }
    if (
      reqOwnerEmail.trim().toLowerCase() &&
      reqOwnerEmail.trim().toLowerCase() !== (activeRestaurant.owner?.email ?? "").toLowerCase()
    ) {
      proposedValues.ownerEmail = reqOwnerEmail.trim().toLowerCase();
    }
    if (reqOwnerPhone.trim() && reqOwnerPhone.trim() !== (activeRestaurant.owner?.phone ?? "")) {
      const normalized = normalizeNigerianPhone(reqOwnerPhone);
      if (!normalized) {
        toast.error("Invalid owner phone", "Enter a valid Nigerian or E.164 phone number.");
        return;
      }
      proposedValues.ownerPhone = normalized;
    }

    if (Object.keys(proposedValues).length === 0) {
      toast.error("No changes detected", "Modify at least one identity field to submit a request.");
      return;
    }

    if (reqReason.trim().length < 5) {
      toast.error("Reason required", "Explain why this identity update is needed (at least 5 characters).");
      return;
    }

    try {
      await requestIdentityChange.mutateAsync({
        proposedValues,
        reason: reqReason.trim(),
      });
      toast.success(
        "Identity change submitted",
        "CHOVIA Admin will review your request before updating protected fields."
      );
      setIdentityModalOpen(false);
    } catch (err) {
      toast.error("Submission failed", normalizeApiError(err).message);
    }
  };

  const handleHourChange = (
    dayOfWeek: DayOfWeek,
    patch: Partial<Pick<OperatingHourEntry, "isClosed" | "openTime" | "closeTime">>
  ) => {
    setHoursDraft((prev) =>
      prev.map((row) => (row.dayOfWeek === dayOfWeek ? { ...row, ...patch } : row))
    );
  };

  const handleApplyMondayToAll = () => {
    const monday = hoursDraft.find((h) => h.dayOfWeek === "MONDAY");
    if (!monday) return;
    setHoursDraft((prev) =>
      prev.map((row) => ({
        ...row,
        isClosed: monday.isClosed,
        openTime: monday.openTime ?? "08:00",
        closeTime: monday.closeTime ?? "21:00",
      }))
    );
  };

  const handleSaveHours = async () => {
    try {
      await upsertHours.mutateAsync(
        hoursDraft.map((h) => ({
          dayOfWeek: h.dayOfWeek,
          isClosed: h.isClosed,
          openTime: h.isClosed ? null : (h.openTime || "08:00"),
          closeTime: h.isClosed ? null : (h.closeTime || "21:00"),
        }))
      );
      toast.success("Operating hours saved");
    } catch (err) {
      toast.error("Failed to save operating hours", normalizeApiError(err).message);
    }
  };

  return (
    <RestaurantShell>
      <PageHeader
        title="Store Profile & Operating Hours"
        description="Manage storefront branding, delivery coverage radius, live store availability, and weekly schedule."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Store & Hours" }]}
      />

      {activeRestaurant && (
        <div className="space-y-6">
          {/* Availability & Status Card */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Store Availability</CardTitle>
                <CardDescription>
                  Control whether customers see your store as OPEN or CLOSED on CHOVIA.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={activeRestaurant.status} />
                <StatusBadge status={activeRestaurant.availability} />
              </div>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-4">
              <Switch
                checked={activeRestaurant.availability === "OPEN"}
                disabled={activeRestaurant.status !== "ACTIVE" || updateAvailability.isPending}
                onCheckedChange={(val) => void handleToggleAvailability(val)}
                label={
                  activeRestaurant.availability === "OPEN"
                    ? "Store is OPEN for orders"
                    : "Store is currently CLOSED"
                }
                description={
                  activeRestaurant.status === "ACTIVE"
                    ? "Toggle off anytime to pause incoming orders."
                    : `Cannot open while store status is ${activeRestaurant.status}.`
                }
              />
            </CardContent>
          </Card>

          {/* Media Card */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Brand Media</CardTitle>
                <CardDescription>
                  Upload your store logo and cover banner to display in the CHOVIA customer app.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <FileUploadDropzone
                label="Store Logo"
                currentUrl={activeRestaurant.logoUrl}
                uploading={uploadingLogo}
                onFileSelected={handleLogoUpload}
                onRemove={() => void updateRestaurant.mutateAsync({ logoUrl: null })}
              />
              <FileUploadDropzone
                label="Store Cover Banner"
                currentUrl={activeRestaurant.coverImageUrl}
                uploading={uploadingCover}
                onFileSelected={handleCoverUpload}
                onRemove={() => void updateRestaurant.mutateAsync({ coverImageUrl: null })}
              />
            </CardContent>
          </Card>

          {/* Protected Restaurant & Owner Identity Card */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Protected Restaurant & Owner Identity</CardTitle>
                <CardDescription>
                  Store legal name, contact email/phone, and registered owner details require CHOVIA Admin approval to change.
                </CardDescription>
              </div>
              {isOwner && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={hasPendingIdentityRequest}
                  onClick={openIdentityModal}
                >
                  {hasPendingIdentityRequest ? "Review Pending" : "Request Identity Change"}
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {!isOwner && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Signed in as <strong>Restaurant Staff</strong>. Protected identity fields, delivery location, and delivery radius are read-only and require the restaurant owner.
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField label="Restaurant Name" htmlFor="prof-name-ro">
                  <Input id="prof-name-ro" value={activeRestaurant.name} disabled />
                </FormField>
                <FormField label="Store Phone" htmlFor="prof-phone-ro">
                  <Input id="prof-phone-ro" value={activeRestaurant.phone} disabled />
                </FormField>
                <FormField label="Store Email" htmlFor="prof-email-ro">
                  <Input id="prof-email-ro" value={activeRestaurant.email || "—"} disabled />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField label="Owner Name" htmlFor="prof-owner-name-ro">
                  <Input
                    id="prof-owner-name-ro"
                    value={activeRestaurant.owner?.name || "—"}
                    disabled
                  />
                </FormField>
                <FormField label="Owner Email" htmlFor="prof-owner-email-ro">
                  <Input
                    id="prof-owner-email-ro"
                    value={activeRestaurant.owner?.email || "—"}
                    disabled
                  />
                </FormField>
                <FormField label="Owner Phone" htmlFor="prof-owner-phone-ro">
                  <Input
                    id="prof-owner-phone-ro"
                    value={activeRestaurant.owner?.phone || "—"}
                    disabled
                  />
                </FormField>
              </div>

              {identityRequests.length > 0 && (
                <div className="space-y-2 border-t border-[#E2EBE6] pt-3">
                  <p className="text-xs font-semibold text-[#0D2621]">
                    Recent Identity Change Requests
                  </p>
                  <div className="space-y-2">
                    {identityRequests.slice(0, 5).map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9] px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[#0D2621]">
                            {Object.keys(req.proposedValues).join(", ")}
                          </span>
                          {req.rejectionReason && (
                            <p className="mt-0.5 text-red-700">Rejected: {req.rejectionReason}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[#64786E]">{formatDateTime(req.createdAt)}</span>
                          <StatusBadge status={req.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Operational Store Profile & Location Form */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Store Details & Delivery Location</CardTitle>
                <CardDescription>
                  Update storefront description, cuisines, and (owner-only) verified Nigerian delivery address.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <FormField label="Max Delivery Distance (km)" htmlFor="prof-radius" required>
                  <Input
                    id="prof-radius"
                    type="number"
                    step="0.5"
                    disabled={!isOwner}
                    value={maxRadius}
                    onChange={(e) => setMaxRadius(e.target.value)}
                  />
                </FormField>

                <LocationPicker
                  label="Verified Store Location (Nigeria)"
                  disabled={!isOwner}
                  value={{
                    address,
                    placeId,
                    latitude: Number(latitude) || 6.5244,
                    longitude: Number(longitude) || 3.3792,
                  }}
                  onChange={(next) => {
                    setAddress(next.address);
                    setPlaceId(next.placeId ?? null);
                    setLatitude(String(next.latitude));
                    setLongitude(String(next.longitude));
                  }}
                />

                <FormField label="Description" htmlFor="prof-desc">
                  <Textarea
                    id="prof-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </FormField>

                {cuisines.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#0D2621]">Cuisines</p>
                    <div className="flex flex-wrap gap-2">
                      {cuisines.map((c) => {
                        const active = selectedCuisineIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setSelectedCuisineIds((prev) =>
                                prev.includes(c.id)
                                  ? prev.filter((id) => id !== c.id)
                                  : [...prev, c.id]
                              )
                            }
                            className={cn(
                              "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                              active
                                ? "border-[#235347] bg-[#235347] text-white"
                                : "border-[#E2EBE6] bg-white text-[#52665F]"
                            )}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <Button type="submit" loading={updateRestaurant.isPending}>
                    Save Store Profile
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Weekly Operating Hours */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Weekly Operating Hours</CardTitle>
                <CardDescription>Configure opening and closing hours for every day.</CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={handleApplyMondayToAll}>
                  Copy Monday to All
                </Button>
                <Button size="sm" loading={upsertHours.isPending} onClick={() => void handleSaveHours()}>
                  Save Hours
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {hoursLoading ? (
                <LoadingSpinner label="Loading weekly schedule..." className="py-6" />
              ) : (
                <div className="divide-y divide-[#E2EBE6]">
                  {hoursDraft.map((row) => (
                    <div
                      key={row.dayOfWeek}
                      className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="w-32 text-sm font-semibold text-[#0D2621]">
                        {DAY_LABELS[row.dayOfWeek]}
                      </div>
                      <Switch
                        checked={!row.isClosed}
                        onCheckedChange={(isOpenDay) =>
                          handleHourChange(row.dayOfWeek, { isClosed: !isOpenDay })
                        }
                        label={row.isClosed ? "Closed" : "Open"}
                      />
                      <div className="flex items-center gap-2">
                        <Input
                          type="time"
                          aria-label={`${DAY_LABELS[row.dayOfWeek]} open time`}
                          disabled={row.isClosed}
                          value={row.openTime ?? "08:00"}
                          onChange={(e) =>
                            handleHourChange(row.dayOfWeek, { openTime: e.target.value })
                          }
                          className="w-32"
                        />
                        <span className="text-xs text-[#64786E]">to</span>
                        <Input
                          type="time"
                          aria-label={`${DAY_LABELS[row.dayOfWeek]} close time`}
                          disabled={row.isClosed}
                          value={row.closeTime ?? "21:00"}
                          onChange={(e) =>
                            handleHourChange(row.dayOfWeek, { closeTime: e.target.value })
                          }
                          className="w-32"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Modal
        open={identityModalOpen}
        onClose={() => setIdentityModalOpen(false)}
        title="Request Identity Change"
        description="Updates to store legal name, store contacts, or owner details require CHOVIA Admin approval."
        footer={
          <>
            <Button variant="outline" onClick={() => setIdentityModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="identity-change-request-form"
              loading={requestIdentityChange.isPending}
            >
              Submit for Review
            </Button>
          </>
        }
      >
        <form
          id="identity-change-request-form"
          onSubmit={handleSubmitIdentityChange}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Restaurant Name" htmlFor="req-rest-name">
              <Input
                id="req-rest-name"
                value={reqRestaurantName}
                onChange={(e) => setReqRestaurantName(e.target.value)}
              />
            </FormField>
            <FormField label="Restaurant Phone" htmlFor="req-rest-phone">
              <Input
                id="req-rest-phone"
                value={reqRestaurantPhone}
                onChange={(e) => setReqRestaurantPhone(e.target.value)}
              />
            </FormField>
            <FormField label="Restaurant Email" htmlFor="req-rest-email">
              <Input
                id="req-rest-email"
                type="email"
                value={reqRestaurantEmail}
                onChange={(e) => setReqRestaurantEmail(e.target.value)}
              />
            </FormField>
            <FormField label="Owner Name" htmlFor="req-owner-name">
              <Input
                id="req-owner-name"
                value={reqOwnerName}
                onChange={(e) => setReqOwnerName(e.target.value)}
              />
            </FormField>
            <FormField label="Owner Email" htmlFor="req-owner-email">
              <Input
                id="req-owner-email"
                type="email"
                value={reqOwnerEmail}
                onChange={(e) => setReqOwnerEmail(e.target.value)}
              />
            </FormField>
            <FormField label="Owner Phone" htmlFor="req-owner-phone">
              <Input
                id="req-owner-phone"
                value={reqOwnerPhone}
                onChange={(e) => setReqOwnerPhone(e.target.value)}
              />
            </FormField>
          </div>
          <FormField label="Reason for Change" htmlFor="req-reason" required>
            <Textarea
              id="req-reason"
              placeholder="Explain why these protected restaurant or owner fields need to be updated..."
              value={reqReason}
              onChange={(e) => setReqReason(e.target.value)}
            />
          </FormField>
        </form>
      </Modal>
    </RestaurantShell>
  );
}
