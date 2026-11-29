"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EditIcon,
  EmptyState,
  ErrorState,
  FileUploadDropzone,
  FilterBar,
  FormField,
  ImagePreview,
  Input,
  LoadingSpinner,
  MenuIcon,
  Modal,
  PageHeader,
  PlusIcon,
  SearchInput,
  Select,
  StatusBadge,
  Switch,
  Textarea,
  TrashIcon,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { RestaurantShell } from "../../components/RestaurantShell";
import {
  useActiveRestaurant,
  useGlobalCategories,
  useMenuMutations,
  useRestaurantMenu,
} from "../../hooks/useRestaurantQueries";
import { uploadService } from "../../services/uploadService";
import type {
  MenuCategoryWithItemsDto,
  MenuItemDto,
} from "../../types/restaurant-portal";

export default function MenuPage() {
  const toast = useToast();
  const { activeRestaurant } = useActiveRestaurant();
  const restaurantId = activeRestaurant?.id ?? "";

  const { data: menuCategories = [], isLoading, isError, error, refetch } =
    useRestaurantMenu(restaurantId);
  const { data: globalCategories = [] } = useGlobalCategories();
  const menuMutations = useMenuMutations(restaurantId);

  const [search, setSearch] = useState("");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("ALL");

  // Category modal state
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<MenuCategoryWithItemsDto | null>(null);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catSortOrder, setCatSortOrder] = useState("0");
  const [archiveCategoryTarget, setArchiveCategoryTarget] =
    useState<MenuCategoryWithItemsDto | null>(null);

  // Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItemDto | null>(null);
  const [itemCategoryId, setItemCategoryId] = useState("");
  const [itemGlobalCategoryId, setItemGlobalCategoryId] = useState("");
  const [itemName, setItemName] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [itemPriceNaira, setItemPriceNaira] = useState("");
  const [itemMaxQty, setItemMaxQty] = useState("10");
  const [itemAvailability, setItemAvailability] = useState<"AVAILABLE" | "UNAVAILABLE">(
    "AVAILABLE"
  );
  const [itemImageUrl, setItemImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [archiveItemTarget, setArchiveItemTarget] = useState<MenuItemDto | null>(null);

  const globalCategoryMap = useMemo(
    () => new Map(globalCategories.map((g) => [g.id, g])),
    [globalCategories]
  );

  const openCreateCategory = () => {
    setEditingCategory(null);
    setCatName("");
    setCatDesc("");
    setCatSortOrder(String(menuCategories.length));
    setCategoryModalOpen(true);
  };

  const openEditCategory = (cat: MenuCategoryWithItemsDto) => {
    setEditingCategory(cat);
    setCatName(cat.name);
    setCatDesc(cat.description ?? "");
    setCatSortOrder(String(cat.sortOrder));
    setCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) {
      toast.error("Validation error", "Category name is required.");
      return;
    }

    const parsedSort = Number.parseInt(catSortOrder, 10);
    const sortOrder = Number.isFinite(parsedSort) ? parsedSort : 0;

    try {
      if (editingCategory) {
        await menuMutations.updateCategory.mutateAsync({
          categoryId: editingCategory.id,
          payload: {
            name: catName.trim(),
            sortOrder,
            ...(catDesc.trim() ? { description: catDesc.trim() } : {}),
          },
        });
        toast.success("Category updated", `${catName.trim()} has been updated.`);
      } else {
        await menuMutations.createCategory.mutateAsync({
          name: catName.trim(),
          sortOrder,
          ...(catDesc.trim() ? { description: catDesc.trim() } : {}),
        });
        toast.success("Category created", `${catName.trim()} added to your menu.`);
      }
      setCategoryModalOpen(false);
    } catch (err) {
      toast.error("Could not save category", normalizeApiError(err).message);
    }
  };

  const handleArchiveCategory = async () => {
    if (!archiveCategoryTarget) return;
    try {
      await menuMutations.deleteCategory.mutateAsync(archiveCategoryTarget.id);
      toast.success("Category archived", `"${archiveCategoryTarget.name}" and its items were archived.`);
      setArchiveCategoryTarget(null);
    } catch (err) {
      toast.error("Could not archive category", normalizeApiError(err).message);
    }
  };

  const openCreateItem = (defaultCategoryId?: string) => {
    setEditingItem(null);
    setItemCategoryId(defaultCategoryId ?? menuCategories[0]?.id ?? "");
    setItemGlobalCategoryId("");
    setItemName("");
    setItemDesc("");
    setItemPriceNaira("");
    setItemMaxQty("10");
    setItemAvailability("AVAILABLE");
    setItemImageUrl(null);
    setItemModalOpen(true);
  };

  const openEditItem = (item: MenuItemDto) => {
    setEditingItem(item);
    setItemCategoryId(item.categoryId);
    setItemGlobalCategoryId(item.globalCategoryId ?? "");
    setItemName(item.name);
    setItemDesc(item.description ?? "");
    setItemPriceNaira((item.priceMinor / 100).toFixed(2).replace(/\.00$/, ""));
    setItemMaxQty(String(item.maxQuantity));
    setItemAvailability(item.availability);
    setItemImageUrl(item.imageUrl ?? null);
    setItemModalOpen(true);
  };

  const handleUploadItemImage = async (file: File) => {
    if (!restaurantId) return;
    setUploadingImage(true);
    try {
      const uploaded = await uploadService.uploadRestaurantImage(file, "menu", restaurantId);
      setItemImageUrl(uploaded.secureUrl);
      toast.success("Dish image uploaded", "Remember to save the item to persist changes.");
    } catch (err) {
      toast.error("Image upload failed", normalizeApiError(err).message);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemCategoryId) {
      toast.error("Category required", "Create and select a menu category first.");
      return;
    }
    if (!itemName.trim()) {
      toast.error("Item name required", "Enter a name for this menu item.");
      return;
    }
    const priceNairaNum = Number(itemPriceNaira);
    const priceMinor = Math.round(priceNairaNum * 100);
    if (!Number.isFinite(priceMinor) || priceMinor <= 0) {
      toast.error("Invalid price", "Enter a price greater than 0 NGN.");
      return;
    }
    const maxQty = Math.min(50, Math.max(1, Number.parseInt(itemMaxQty, 10) || 10));

    try {
      if (editingItem) {
        await menuMutations.updateItem.mutateAsync({
          itemId: editingItem.id,
          payload: {
            categoryId: itemCategoryId,
            globalCategoryId: itemGlobalCategoryId || null,
            name: itemName.trim(),
            priceMinor,
            maxQuantity: maxQty,
            availability: itemAvailability,
            imageUrl: itemImageUrl,
            ...(itemDesc.trim() ? { description: itemDesc.trim() } : {}),
          },
        });
        toast.success("Menu item updated", `${itemName.trim()} saved.`);
      } else {
        await menuMutations.createItem.mutateAsync({
          categoryId: itemCategoryId,
          globalCategoryId: itemGlobalCategoryId || null,
          name: itemName.trim(),
          priceMinor,
          maxQuantity: maxQty,
          availability: itemAvailability,
          imageUrl: itemImageUrl,
          ...(itemDesc.trim() ? { description: itemDesc.trim() } : {}),
        });
        toast.success("Menu item added", `${itemName.trim()} is now on your menu.`);
      }
      setItemModalOpen(false);
    } catch (err) {
      toast.error("Could not save item", normalizeApiError(err).message);
    }
  };

  const handleToggleItemAvailability = async (item: MenuItemDto, nextAvailable: boolean) => {
    try {
      await menuMutations.toggleItemAvailability.mutateAsync({
        itemId: item.id,
        availability: nextAvailable ? "AVAILABLE" : "UNAVAILABLE",
      });
      toast.success(
        nextAvailable ? "Item marked AVAILABLE" : "Item marked SOLD OUT",
        item.name
      );
    } catch (err) {
      toast.error("Failed to update availability", normalizeApiError(err).message);
    }
  };

  const handleArchiveItem = async () => {
    if (!archiveItemTarget) return;
    try {
      await menuMutations.deleteItem.mutateAsync(archiveItemTarget.id);
      toast.success("Menu item archived", `${archiveItemTarget.name} removed from active menu.`);
      setArchiveItemTarget(null);
    } catch (err) {
      toast.error("Could not archive item", normalizeApiError(err).message);
    }
  };

  const filteredCategories = useMemo(() => {
    const query = search.trim().toLowerCase();
    return menuCategories
      .filter((cat) => selectedCategoryFilter === "ALL" || cat.id === selectedCategoryFilter)
      .map((cat) => ({
        ...cat,
        items: query
          ? cat.items.filter(
              (item) =>
                item.name.toLowerCase().includes(query) ||
                (item.description ?? "").toLowerCase().includes(query)
            )
          : cat.items,
      }));
  }, [menuCategories, selectedCategoryFilter, search]);

  return (
    <RestaurantShell>
      <PageHeader
        title="Menu & Categories"
        description="Organize store categories, manage dishes and prices in NGN, and control live stock availability."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Menu" }]}
        actions={
          <>
            <Button variant="outline" leftIcon={<PlusIcon size={15} />} onClick={openCreateCategory}>
              Add Category
            </Button>
            <Button
              leftIcon={<PlusIcon size={15} />}
              disabled={menuCategories.length === 0}
              onClick={() => openCreateItem()}
            >
              Add Menu Item
            </Button>
          </>
        }
      />

      {isLoading ? (
        <LoadingSpinner label="Loading menu catalog..." />
      ) : isError ? (
        <ErrorState
          title="Could not load menu"
          message={normalizeApiError(error).message}
          onRetry={() => void refetch()}
        />
      ) : menuCategories.length === 0 ? (
        <EmptyState
          icon={<MenuIcon size={24} />}
          title="No menu categories yet"
          description="Create your first category (e.g. Rice & Bowls, Grills, Drinks) to start adding dishes."
          actionLabel="Create First Category"
          onAction={openCreateCategory}
        />
      ) : (
        <div className="space-y-5">
          <FilterBar>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search dishes..."
              className="w-full sm:w-72"
            />
            <Select
              aria-label="Filter by category"
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              options={[
                { label: "All Categories", value: "ALL" },
                ...menuCategories.map((c) => ({ label: c.name, value: c.id })),
              ]}
              className="w-full sm:w-56"
            />
          </FilterBar>

          {filteredCategories.map((category) => (
            <Card key={category.id}>
              <CardHeader>
                <div>
                  <div className="flex items-center gap-2.5">
                    <CardTitle>{category.name}</CardTitle>
                    <span className="rounded-full bg-[#F5F7F6] px-2.5 py-0.5 text-xs font-semibold text-[#52665F]">
                      {category.items.length} item{category.items.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  {category.description && (
                    <p className="mt-0.5 text-xs text-[#64786E]">{category.description}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<PlusIcon size={13} />}
                    onClick={() => openCreateItem(category.id)}
                  >
                    Add Item
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    leftIcon={<EditIcon size={13} />}
                    onClick={() => openEditCategory(category)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    leftIcon={<TrashIcon size={13} />}
                    onClick={() => setArchiveCategoryTarget(category)}
                  >
                    Archive
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {category.items.length === 0 ? (
                  <p className="text-xs text-[#64786E]">
                    {search.trim()
                      ? "No dishes in this category match your search."
                      : "No dishes added to this category yet."}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {category.items.map((item) => {
                      const globalCat = item.globalCategoryId
                        ? globalCategoryMap.get(item.globalCategoryId)
                        : undefined;
                      return (
                        <div
                          key={item.id}
                          className="group flex flex-col justify-between gap-3 rounded-2xl border border-[#E2EBE6] bg-white p-4 shadow-[0_1px_2px_rgba(13,38,33,0.03)] transition-all hover:border-[#C8D6CE] hover:shadow-[0_4px_14px_rgba(13,38,33,0.06)] sm:flex-row sm:items-center"
                        >
                          <div className="flex min-w-0 items-start gap-3.5">
                            <ImagePreview
                              src={item.imageUrl}
                              alt={item.name}
                              className="h-20 w-20 shrink-0 rounded-xl"
                              emptyLabel="No img"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="truncate text-sm font-bold text-[#0D2621]">
                                  {item.name}
                                </h4>
                                <StatusBadge status={item.availability} />
                              </div>
                              <p className="chovia-tabular mt-1 text-sm font-extrabold text-[#235347]">
                                {item.priceFormatted}
                              </p>
                              {globalCat && (
                                <span className="mt-1 inline-flex items-center rounded-md border border-[#E2EBE6] bg-[#F8FAF9] px-2 py-0.5 text-[11px] font-semibold text-[#52665F]">
                                  {globalCat.name} • {globalCat.kind}
                                </span>
                              )}
                              {item.description && (
                                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#64786E]">
                                  {item.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center justify-between gap-2 sm:flex-col sm:items-end">
                            <Switch
                              checked={item.availability === "AVAILABLE"}
                              onCheckedChange={(val) => void handleToggleItemAvailability(item, val)}
                              disabled={menuMutations.toggleItemAvailability.isPending}
                            />
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditItem(item)}
                                aria-label={`Edit ${item.name}`}
                              >
                                <EditIcon size={14} />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-red-600 hover:bg-red-50"
                                onClick={() => setArchiveItemTarget(item)}
                                aria-label={`Archive ${item.name}`}
                              >
                                <TrashIcon size={14} />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Category Create/Edit Modal */}
      <Modal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        title={editingCategory ? "Edit Category" : "Create Menu Category"}
        footer={
          <>
            <Button variant="outline" onClick={() => setCategoryModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="category-form"
              loading={
                menuMutations.createCategory.isPending || menuMutations.updateCategory.isPending
              }
            >
              {editingCategory ? "Save Changes" : "Create Category"}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSaveCategory} className="space-y-4">
          <FormField label="Category Name" htmlFor="cat-name" required>
            <Input
              id="cat-name"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g., Rice & Swallow"
            />
          </FormField>
          <FormField label="Description" htmlFor="cat-desc">
            <Textarea
              id="cat-desc"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Optional short subtitle for customers"
            />
          </FormField>
          <FormField label="Display Order" htmlFor="cat-sort" hint="Lower numbers appear first.">
            <Input
              id="cat-sort"
              type="number"
              value={catSortOrder}
              onChange={(e) => setCatSortOrder(e.target.value)}
            />
          </FormField>
        </form>
      </Modal>

      {/* Item Create/Edit Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? `Edit ${editingItem.name}` : "Add Menu Item"}
        maxWidthClass="max-w-xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setItemModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="menu-item-form"
              loading={menuMutations.createItem.isPending || menuMutations.updateItem.isPending}
              disabled={uploadingImage}
            >
              {editingItem ? "Save Item" : "Create Item"}
            </Button>
          </>
        }
      >
        <form id="menu-item-form" onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Store Category" htmlFor="item-cat" required>
              <Select
                id="item-cat"
                value={itemCategoryId}
                onChange={(e) => setItemCategoryId(e.target.value)}
                options={menuCategories.map((c) => ({ label: c.name, value: c.id }))}
              />
            </FormField>

            <FormField
              label="Global Food / Drink Tag"
              htmlFor="item-global-cat"
              hint="Helps customers discover your dish"
            >
              <Select
                id="item-global-cat"
                value={itemGlobalCategoryId}
                onChange={(e) => setItemGlobalCategoryId(e.target.value)}
                placeholder="None"
                options={globalCategories.map((g) => ({
                  label: `${g.name} (${g.kind})`,
                  value: g.id,
                }))}
              />
            </FormField>
          </div>

          <FormField label="Dish Name" htmlFor="item-name" required>
            <Input
              id="item-name"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Smoky Party Jollof & Grilled Chicken"
            />
          </FormField>

          <FormField label="Description" htmlFor="item-desc">
            <Textarea
              id="item-desc"
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              placeholder="Served with fried plantain and coleslaw"
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Price (NGN)" htmlFor="item-price" required>
              <Input
                id="item-price"
                type="number"
                step="0.01"
                min="1"
                value={itemPriceNaira}
                onChange={(e) => setItemPriceNaira(e.target.value)}
                placeholder="4500"
              />
            </FormField>

            <FormField label="Max Quantity Per Order" htmlFor="item-max-qty" required>
              <Input
                id="item-max-qty"
                type="number"
                min="1"
                max="50"
                value={itemMaxQty}
                onChange={(e) => setItemMaxQty(e.target.value)}
              />
            </FormField>
          </div>

          <Switch
            checked={itemAvailability === "AVAILABLE"}
            onCheckedChange={(val) => setItemAvailability(val ? "AVAILABLE" : "UNAVAILABLE")}
            label="Item Available for Ordering"
            description="Turn off if temporarily sold out"
          />

          <FileUploadDropzone
            label="Dish Photo"
            currentUrl={itemImageUrl}
            uploading={uploadingImage}
            onFileSelected={handleUploadItemImage}
            onRemove={() => setItemImageUrl(null)}
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveCategoryTarget)}
        onClose={() => setArchiveCategoryTarget(null)}
        onConfirm={handleArchiveCategory}
        title={archiveCategoryTarget ? `Archive "${archiveCategoryTarget.name}"?` : "Archive Category"}
        description="Archiving this category hides it and all its menu items from customers while preserving historical order records."
        confirmLabel="Archive Category"
        variant="danger"
        loading={menuMutations.deleteCategory.isPending}
      />

      <ConfirmDialog
        open={Boolean(archiveItemTarget)}
        onClose={() => setArchiveItemTarget(null)}
        onConfirm={handleArchiveItem}
        title={archiveItemTarget ? `Archive "${archiveItemTarget.name}"?` : "Archive Menu Item"}
        description="This item will no longer appear on your storefront menu."
        confirmLabel="Archive Item"
        variant="danger"
        loading={menuMutations.deleteItem.isPending}
      />
    </RestaurantShell>
  );
}
