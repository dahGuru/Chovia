"use client";

import { useState } from "react";
import {
  Button,
  DataTable,
  EditIcon,
  ErrorState,
  FileUploadDropzone,
  FormField,
  ImagePreview,
  Input,
  Modal,
  PageHeader,
  PlusIcon,
  Select,
  StatusBadge,
  Switch,
  TableSkeleton,
  Tabs,
  Textarea,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import {
  useAdminCuisines,
  useAdminGlobalCategories,
  useTaxonomyMutations,
} from "../../hooks/useAdminQueries";
import { adminService } from "../../services/adminService";
import type { AdminCuisineDto, AdminGlobalCategoryDto } from "../../types/admin-portal";

export default function AdminTaxonomyPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<"CUISINES" | "CATEGORIES">("CUISINES");

  const cuisinesQuery = useAdminCuisines();
  const categoriesQuery = useAdminGlobalCategories();
  const mutations = useTaxonomyMutations();

  // Cuisine modal state
  const [cuisineModalOpen, setCuisineModalOpen] = useState(false);
  const [editingCuisine, setEditingCuisine] = useState<AdminCuisineDto | null>(null);
  const [cuisineName, setCuisineName] = useState("");
  const [cuisineImageUrl, setCuisineImageUrl] = useState<string | null>(null);
  const [cuisineActive, setCuisineActive] = useState(true);
  const [uploadingCuisineImg, setUploadingCuisineImg] = useState(false);

  // Global Category modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<AdminGlobalCategoryDto | null>(null);
  const [catName, setCatName] = useState("");
  const [catSlug, setCatSlug] = useState("");
  const [catKind, setCatKind] = useState<"FOOD" | "DRINK">("FOOD");
  const [catDesc, setCatDesc] = useState("");
  const [catSortOrder, setCatSortOrder] = useState("0");
  const [catImageUrl, setCatImageUrl] = useState<string | null>(null);
  const [catActive, setCatActive] = useState(true);
  const [uploadingCatImg, setUploadingCatImg] = useState(false);

  const openCreateCuisine = () => {
    setEditingCuisine(null);
    setCuisineName("");
    setCuisineImageUrl(null);
    setCuisineActive(true);
    setCuisineModalOpen(true);
  };

  const openEditCuisine = (c: AdminCuisineDto) => {
    setEditingCuisine(c);
    setCuisineName(c.name);
    setCuisineImageUrl(c.imageUrl ?? null);
    setCuisineActive(c.isActive);
    setCuisineModalOpen(true);
  };

  const handleSaveCuisine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cuisineName.trim()) {
      toast.error("Cuisine name required");
      return;
    }
    try {
      if (editingCuisine) {
        await mutations.updateCuisine.mutateAsync({
          id: editingCuisine.id,
          payload: {
            name: cuisineName.trim(),
            imageUrl: cuisineImageUrl,
            isActive: cuisineActive,
          },
        });
        toast.success("Cuisine updated");
      } else {
        await mutations.createCuisine.mutateAsync({
          name: cuisineName.trim(),
          imageUrl: cuisineImageUrl,
          isActive: cuisineActive,
        });
        toast.success("Cuisine created");
      }
      setCuisineModalOpen(false);
    } catch (err) {
      toast.error("Failed to save cuisine", normalizeApiError(err).message);
    }
  };

  const openCreateCategory = () => {
    setEditingCat(null);
    setCatName("");
    setCatSlug("");
    setCatKind("FOOD");
    setCatDesc("");
    setCatSortOrder(String(categoriesQuery.data?.length ?? 0));
    setCatImageUrl(null);
    setCatActive(true);
    setCatModalOpen(true);
  };

  const openEditCategory = (cat: AdminGlobalCategoryDto) => {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatSlug(cat.slug);
    setCatKind(cat.kind);
    setCatDesc(cat.description ?? "");
    setCatSortOrder(String(cat.sortOrder));
    setCatImageUrl(cat.imageUrl ?? null);
    setCatActive(cat.isActive);
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) {
      toast.error("Category name required");
      return;
    }
    const sortOrder = Math.max(0, Number.parseInt(catSortOrder, 10) || 0);
    try {
      if (editingCat) {
        await mutations.updateCategory.mutateAsync({
          id: editingCat.id,
          payload: {
            name: catName.trim(),
            ...(catSlug.trim() ? { slug: catSlug.trim().toLowerCase() } : {}),
            kind: catKind,
            description: catDesc.trim() || null,
            imageUrl: catImageUrl,
            sortOrder,
            isActive: catActive,
          },
        });
        toast.success("Global category updated");
      } else {
        await mutations.createCategory.mutateAsync({
          name: catName.trim(),
          ...(catSlug.trim() ? { slug: catSlug.trim().toLowerCase() } : {}),
          kind: catKind,
          description: catDesc.trim() || null,
          imageUrl: catImageUrl,
          sortOrder,
          isActive: catActive,
        });
        toast.success("Global category created");
      }
      setCatModalOpen(false);
    } catch (err) {
      toast.error("Failed to save category", normalizeApiError(err).message);
    }
  };

  const cuisineColumns: TableColumn<AdminCuisineDto>[] = [
    {
      key: "name",
      header: "Cuisine",
      render: (row) => (
        <div className="flex items-center gap-3">
          <ImagePreview src={row.imageUrl} alt={row.name} className="h-10 w-10 shrink-0" emptyLabel="Img" />
          <span className="font-bold text-[#0D2621]">{row.name}</span>
        </div>
      ),
    },
    {
      key: "restaurants",
      header: "Linked Stores",
      render: (row) => <span className="text-xs text-[#52665F]">{row.restaurantsCount ?? 0}</span>,
    },
    {
      key: "status",
      header: "Visibility",
      render: (row) => <StatusBadge status={row.isActive ? "ACTIVE" : "INACTIVE"} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <Button size="sm" variant="ghost" leftIcon={<EditIcon size={14} />} onClick={() => openEditCuisine(row)}>
          Edit
        </Button>
      ),
    },
  ];

  const categoryColumns: TableColumn<AdminGlobalCategoryDto>[] = [
    {
      key: "name",
      header: "Category",
      render: (row) => (
        <div className="flex items-center gap-3">
          <ImagePreview src={row.imageUrl} alt={row.name} className="h-10 w-10 shrink-0" emptyLabel="Img" />
          <div>
            <p className="font-bold text-[#0D2621]">{row.name}</p>
            <p className="text-xs text-[#64786E]">{row.slug}</p>
          </div>
        </div>
      ),
    },
    {
      key: "kind",
      header: "Kind",
      render: (row) => <StatusBadge status={row.kind} tone={row.kind === "FOOD" ? "green" : "blue"} />,
    },
    {
      key: "sortOrder",
      header: "Order",
      render: (row) => <span className="text-xs text-[#52665F]">{row.sortOrder}</span>,
    },
    {
      key: "items",
      header: "Menu Items",
      render: (row) => <span className="text-xs text-[#52665F]">{row.menuItemsCount ?? 0}</span>,
    },
    {
      key: "status",
      header: "Visibility",
      render: (row) => <StatusBadge status={row.isActive ? "ACTIVE" : "INACTIVE"} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <Button size="sm" variant="ghost" leftIcon={<EditIcon size={14} />} onClick={() => openEditCategory(row)}>
          Edit
        </Button>
      ),
    },
  ];

  return (
    <AdminShell>
      <PageHeader
        title="Cuisines & Global Categories"
        description="Manage marketplace cuisine tags and global FOOD/DRINK categories used by restaurants and customer discovery."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Cuisines & Categories" }]}
        actions={
          activeTab === "CUISINES" ? (
            <Button leftIcon={<PlusIcon size={15} />} onClick={openCreateCuisine}>
              Add Cuisine
            </Button>
          ) : (
            <Button leftIcon={<PlusIcon size={15} />} onClick={openCreateCategory}>
              Add Global Category
            </Button>
          )
        }
      />

      <div className="space-y-4">
        <Tabs
          items={[
            { id: "CUISINES", label: "Cuisines", count: cuisinesQuery.data?.length },
            { id: "CATEGORIES", label: "Global Categories", count: categoriesQuery.data?.length },
          ]}
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as "CUISINES" | "CATEGORIES")}
        />

        {activeTab === "CUISINES" ? (
          cuisinesQuery.isLoading ? (
            <TableSkeleton rows={5} />
          ) : cuisinesQuery.isError ? (
            <ErrorState
              title="Could not load cuisines"
              message={normalizeApiError(cuisinesQuery.error).message}
              onRetry={() => void cuisinesQuery.refetch()}
            />
          ) : (
            <DataTable
              columns={cuisineColumns}
              data={cuisinesQuery.data ?? []}
              rowKey={(r) => r.id}
              emptyTitle="No cuisines configured"
              emptyDescription="Add your first marketplace cuisine category."
            />
          )
        ) : categoriesQuery.isLoading ? (
          <TableSkeleton rows={5} />
        ) : categoriesQuery.isError ? (
          <ErrorState
            title="Could not load global categories"
            message={normalizeApiError(categoriesQuery.error).message}
            onRetry={() => void categoriesQuery.refetch()}
          />
        ) : (
          <DataTable
            columns={categoryColumns}
            data={categoriesQuery.data ?? []}
            rowKey={(r) => r.id}
            emptyTitle="No global categories configured"
            emptyDescription="Create FOOD and DRINK taxonomy categories for restaurants."
          />
        )}
      </div>

      {/* Cuisine Modal */}
      <Modal
        open={cuisineModalOpen}
        onClose={() => setCuisineModalOpen(false)}
        title={editingCuisine ? `Edit ${editingCuisine.name}` : "Create Cuisine"}
        footer={
          <>
            <Button variant="outline" onClick={() => setCuisineModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="cuisine-form"
              disabled={uploadingCuisineImg}
              loading={mutations.createCuisine.isPending || mutations.updateCuisine.isPending}
            >
              Save Cuisine
            </Button>
          </>
        }
      >
        <form id="cuisine-form" onSubmit={handleSaveCuisine} className="space-y-4">
          <FormField label="Cuisine Name" htmlFor="cuisine-name" required>
            <Input
              id="cuisine-name"
              value={cuisineName}
              onChange={(e) => setCuisineName(e.target.value)}
              placeholder="e.g., Nigerian, Continental, Grills"
            />
          </FormField>
          <Switch
            checked={cuisineActive}
            onCheckedChange={setCuisineActive}
            label="Active"
            description="Visible to restaurants and customers"
          />
          <FileUploadDropzone
            label="Cuisine Thumbnail"
            currentUrl={cuisineImageUrl}
            uploading={uploadingCuisineImg}
            onFileSelected={async (file) => {
              setUploadingCuisineImg(true);
              try {
                const url = await adminService.uploadTaxonomyImage(file, "cuisines");
                setCuisineImageUrl(url);
                toast.success("Cuisine image uploaded");
              } catch (err) {
                toast.error("Upload failed", normalizeApiError(err).message);
              } finally {
                setUploadingCuisineImg(false);
              }
            }}
            onRemove={() => setCuisineImageUrl(null)}
          />
        </form>
      </Modal>

      {/* Global Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? `Edit ${editingCat.name}` : "Create Global Category"}
        footer={
          <>
            <Button variant="outline" onClick={() => setCatModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="global-cat-form"
              disabled={uploadingCatImg}
              loading={mutations.createCategory.isPending || mutations.updateCategory.isPending}
            >
              Save Category
            </Button>
          </>
        }
      >
        <form id="global-cat-form" onSubmit={handleSaveCategory} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Category Name" htmlFor="gcat-name" required>
              <Input
                id="gcat-name"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g., Jollof & Rice, Smoothies"
              />
            </FormField>
            <FormField label="Kind" htmlFor="gcat-kind" required>
              <Select
                id="gcat-kind"
                value={catKind}
                onChange={(e) => setCatKind(e.target.value as "FOOD" | "DRINK")}
                options={[
                  { label: "FOOD", value: "FOOD" },
                  { label: "DRINK", value: "DRINK" },
                ]}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Slug (optional)" htmlFor="gcat-slug" hint="Auto-generated if left blank">
              <Input
                id="gcat-slug"
                value={catSlug}
                onChange={(e) => setCatSlug(e.target.value)}
                placeholder="food-jollof-rice"
              />
            </FormField>
            <FormField label="Sort Order" htmlFor="gcat-sort">
              <Input
                id="gcat-sort"
                type="number"
                min="0"
                value={catSortOrder}
                onChange={(e) => setCatSortOrder(e.target.value)}
              />
            </FormField>
          </div>
          <FormField label="Description" htmlFor="gcat-desc">
            <Textarea
              id="gcat-desc"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
            />
          </FormField>
          <Switch
            checked={catActive}
            onCheckedChange={setCatActive}
            label="Active"
            description="Visible across menus and marketplace search"
          />
          <FileUploadDropzone
            label="Category Icon / Photo"
            currentUrl={catImageUrl}
            uploading={uploadingCatImg}
            onFileSelected={async (file) => {
              setUploadingCatImg(true);
              try {
                const url = await adminService.uploadTaxonomyImage(file, "categories");
                setCatImageUrl(url);
                toast.success("Category image uploaded");
              } catch (err) {
                toast.error("Upload failed", normalizeApiError(err).message);
              } finally {
                setUploadingCatImg(false);
              }
            }}
            onRemove={() => setCatImageUrl(null)}
          />
        </form>
      </Modal>
    </AdminShell>
  );
}
