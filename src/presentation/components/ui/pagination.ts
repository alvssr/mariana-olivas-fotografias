export const PAGE_SIZE_OPTIONS = [10, 30, 50] as const;

export type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];

export const DEFAULT_PAGE_SIZE: PageSize = 30;

export function isPageSize(value: number): value is PageSize {
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(value);
}

export interface PaginatedItems<T> {
  /** Página efetiva (1-based), limitada entre 1 e o total de páginas. */
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  items: T[];
}

/** Fatia uma lista em páginas, limitando a página solicitada ao intervalo válido. */
export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number,
): PaginatedItems<T> {
  const size =
    Number.isFinite(pageSize) && pageSize >= 1
      ? Math.floor(pageSize)
      : DEFAULT_PAGE_SIZE;
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const rawPage = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
  const page = Math.min(Math.max(1, rawPage), totalPages);
  const startIndex = (page - 1) * size;
  const endIndex = Math.min(startIndex + size, totalItems);
  return {
    page,
    pageSize: size,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    items: items.slice(startIndex, endIndex),
  };
}

/**
 * Retorna os IDs do intervalo contíguo (âncora → alvo) dentro da página
 * visível. Sem âncora na página atual, seleciona apenas o alvo.
 */
export function selectionRangeOnPage(
  visibleIds: readonly string[],
  anchorId: string | null,
  targetId: string,
): string[] {
  const targetIndex = visibleIds.indexOf(targetId);
  if (targetIndex < 0) return [];
  const anchorIndex = anchorId === null ? -1 : visibleIds.indexOf(anchorId);
  if (anchorIndex < 0) return [targetId];
  const start = Math.min(anchorIndex, targetIndex);
  const end = Math.max(anchorIndex, targetIndex);
  return visibleIds.slice(start, end + 1);
}
