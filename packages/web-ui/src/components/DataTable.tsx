"use client";

import type { ReactNode } from "react";
import { cn } from "../tokens.js";
import { Button } from "./Button.js";
import { ChevronLeftIcon, ChevronRightIcon } from "./Icons.js";

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right" | "center" | undefined;
  className?: string | undefined;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: TableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  onRowClick?: ((row: T) => void) | undefined;
  mobileCardRender?: ((row: T) => ReactNode) | undefined;
  emptyTitle?: string | undefined;
  emptyDescription?: string | undefined;
  className?: string | undefined;
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  onRowClick,
  mobileCardRender,
  emptyTitle = "No records found",
  emptyDescription = "Try adjusting your search or filter criteria.",
  className,
}: DataTableProps<T>) {
  if (data.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#D4DFD9] bg-white px-6 py-12 text-center shadow-[0_1px_2px_rgba(13,38,33,0.03)]">
        <p className="text-sm font-bold text-[#0D2621]">{emptyTitle}</p>
        <p className="mt-1 text-xs text-[#64786E]">{emptyDescription}</p>
      </div>
    );
  }

  return (
    <div className={cn("space-y-3", className)}>
      {mobileCardRender && (
        <div className="space-y-3 sm:hidden">
          {data.map((row) => (
            <div
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                "rounded-2xl border border-[#E2EBE6] bg-white p-4 shadow-[0_1px_2px_rgba(13,38,33,0.04)]",
                onRowClick && "cursor-pointer active:bg-[#F5F7F6]"
              )}
            >
              {mobileCardRender(row)}
            </div>
          ))}
        </div>
      )}

      <div
        className={cn(
          "overflow-hidden rounded-2xl border border-[#E2EBE6] bg-white shadow-[0_1px_2px_rgba(13,38,33,0.04),0_4px_12px_rgba(13,38,33,0.03)]",
          mobileCardRender && "hidden sm:block"
        )}
      >
        <div className="chovia-scrollbar overflow-x-auto">
          <table className="min-w-full divide-y divide-[#E2EBE6] text-left text-sm">
            <thead className="bg-[#F8FAF9]">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className={cn(
                      "px-4 py-3 text-[11px] font-bold uppercase tracking-[0.06em] text-[#52665F] whitespace-nowrap",
                      col.align === "right" && "text-right",
                      col.align === "center" && "text-center",
                      col.className
                    )}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2EBE6]/80 bg-white">
              {data.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    "transition-colors hover:bg-[#F8FAF9]/80",
                    onRowClick && "cursor-pointer hover:bg-[#F2F6F4]"
                  )}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn(
                        "chovia-tabular px-4 py-3.5 text-sm text-[#0D2621] align-middle",
                        col.align === "right" && "text-right",
                        col.align === "center" && "text-center",
                        col.className
                      )}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export interface PaginationProps {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  onPageChange: (nextPage: number) => void;
  className?: string | undefined;
}

export function Pagination({
  page,
  totalPages,
  total,
  limit,
  onPageChange,
  className,
}: PaginationProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EBE6] bg-white px-4 py-3 text-xs text-[#52665F] shadow-[0_1px_2px_rgba(13,38,33,0.03)]",
        className
      )}
    >
      <span className="chovia-tabular">
        Showing <strong className="font-semibold text-[#0D2621]">{start}</strong>–
        <strong className="font-semibold text-[#0D2621]">{end}</strong> of{" "}
        <strong className="font-semibold text-[#0D2621]">{total}</strong>
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          leftIcon={<ChevronLeftIcon size={14} />}
        >
          Prev
        </Button>
        <span className="chovia-tabular px-2 font-semibold text-[#0D2621]">
          {page} / {safeTotalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= safeTotalPages}
          onClick={() => onPageChange(page + 1)}
          rightIcon={<ChevronRightIcon size={14} />}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export function FilterBar({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2EBE6] bg-white p-3.5 shadow-[0_1px_2px_rgba(13,38,33,0.03)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export interface TabItem {
  id: string;
  label: string;
  count?: number | undefined;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string | undefined;
}

export function Tabs({ items, activeId, onChange, className }: TabsProps) {
  return (
    <div
      className={cn(
        "inline-flex max-w-full flex-wrap items-center gap-1 rounded-2xl border border-[#E2EBE6] bg-[#F8FAF9] p-1",
        className
      )}
      role="tablist"
    >
      {items.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer",
              active
                ? "bg-[#235347] text-white shadow-[0_1px_2px_rgba(13,38,33,0.16)]"
                : "text-[#52665F] hover:bg-white hover:text-[#0D2621]"
            )}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={cn(
                  "chovia-tabular rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none",
                  active ? "bg-white/20 text-white" : "bg-[#E2EBE6]/70 text-[#0D2621]"
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
