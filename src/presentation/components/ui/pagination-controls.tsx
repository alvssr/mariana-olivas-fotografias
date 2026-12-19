"use client";

import { cn } from "./cn";
import { PAGE_SIZE_OPTIONS, type PageSize } from "./pagination";

export function PaginationControls({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel = "mídia(s)",
  disabled = false,
  className,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: PageSize) => void;
  itemLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3",
        className,
      )}
    >
      <label className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
        <span>Itens por página</span>
        <select
          aria-label="Itens por página"
          value={pageSize}
          disabled={disabled}
          onChange={(event) => onPageSizeChange(Number(event.target.value) as PageSize)}
          className="min-h-[44px] rounded-sm border border-border bg-surface px-3 py-2 font-sans text-body-sm text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          {PAGE_SIZE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
          Página {safePage} de {safeTotalPages} · {totalItems} {itemLabel}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled || safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            className="min-h-[44px] rounded-sm border border-border bg-surface px-3 py-2 font-label text-label-md text-on-surface transition-colors duration-200 hover:border-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            Anterior
          </button>
          <button
            type="button"
            disabled={disabled || safePage >= safeTotalPages}
            onClick={() => onPageChange(Math.min(safeTotalPages, safePage + 1))}
            className="min-h-[44px] rounded-sm border border-border bg-surface px-3 py-2 font-label text-label-md text-on-surface transition-colors duration-200 hover:border-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            Próxima
          </button>
        </div>
      </div>
    </div>
  );
}
