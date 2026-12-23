/**
 * Chamadas HTTP do Portfólio Admin (ensaios e coleções editoriais).
 */

import type {
  AdminPortfolioCollection,
  AdminPortfolioItem,
} from "@/application/dtos/content";
import {
  AdminHttpError,
  HTTP_UNAUTHORIZED,
  assertAdminResponse,
} from "@/presentation/http/admin-client";

const PORTFOLIO_ENDPOINT = "/api/admin/portfolio";
const COLLECTIONS_ENDPOINT = "/api/admin/portfolio/collections";
const JSON_HEADERS = { "Content-Type": "application/json" } as const;

function portfolioItemEndpoint(id: string): string {
  return `${PORTFOLIO_ENDPOINT}/${encodeURIComponent(id)}`;
}

function collectionEndpoint(id: string): string {
  return `${COLLECTIONS_ENDPOINT}/${encodeURIComponent(id)}`;
}

export interface PortfolioWorkspace {
  items: AdminPortfolioItem[];
  collections: AdminPortfolioCollection[];
}

/** Carrega em paralelo os itens do portfólio e as coleções editoriais. */
export async function fetchPortfolioWorkspace(): Promise<PortfolioWorkspace> {
  const [itemsResponse, collectionsResponse] = await Promise.all([
    fetch(PORTFOLIO_ENDPOINT, { cache: "no-store" }),
    fetch(COLLECTIONS_ENDPOINT, { cache: "no-store" }),
  ]);
  if (
    itemsResponse.status === HTTP_UNAUTHORIZED ||
    collectionsResponse.status === HTTP_UNAUTHORIZED
  ) {
    throw new AdminHttpError("Sessão expirada.", HTTP_UNAUTHORIZED);
  }
  await assertAdminResponse(
    itemsResponse,
    "Não foi possível carregar o portfólio.",
  );
  await assertAdminResponse(
    collectionsResponse,
    "Não foi possível carregar as coleções.",
  );
  const [itemsPayload, collectionsPayload] = (await Promise.all([
    itemsResponse.json(),
    collectionsResponse.json(),
  ])) as [
    { items: AdminPortfolioItem[] },
    { items: AdminPortfolioCollection[] },
  ];
  return {
    items: itemsPayload.items,
    collections: collectionsPayload.items,
  };
}

/** Cria um novo ensaio no portfólio. */
export async function createPortfolioItem(
  payload: Record<string, unknown>,
): Promise<AdminPortfolioItem> {
  const response = await fetch(PORTFOLIO_ENDPOINT, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertAdminResponse(response, "Não foi possível salvar o item.");
  return (await response.json()) as AdminPortfolioItem;
}

/** Atualiza um ensaio existente do portfólio. */
export async function updatePortfolioItem(
  itemId: string,
  payload: Record<string, unknown>,
): Promise<AdminPortfolioItem> {
  const response = await fetch(portfolioItemEndpoint(itemId), {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertAdminResponse(response, "Não foi possível salvar o item.");
  return (await response.json()) as AdminPortfolioItem;
}

/** Exclui um ensaio do portfólio. */
export async function deletePortfolioItem(itemId: string): Promise<void> {
  const response = await fetch(portfolioItemEndpoint(itemId), {
    method: "DELETE",
  });
  await assertAdminResponse(response, "Não foi possível excluir o item.");
}

/** Cria uma coleção editorial do portfólio. */
export async function createPortfolioCollection(
  payload: Record<string, unknown>,
): Promise<AdminPortfolioCollection> {
  const response = await fetch(COLLECTIONS_ENDPOINT, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertAdminResponse(
    response,
    "Não foi possível salvar a coleção.",
  );
  return (await response.json()) as AdminPortfolioCollection;
}

/** Atualiza uma coleção editorial existente. */
export async function updatePortfolioCollection(
  collectionId: string,
  payload: Record<string, unknown>,
): Promise<AdminPortfolioCollection> {
  const response = await fetch(collectionEndpoint(collectionId), {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertAdminResponse(
    response,
    "Não foi possível salvar a coleção.",
  );
  return (await response.json()) as AdminPortfolioCollection;
}

/** Exclui uma coleção; os ensaios vinculados permanecem sem coleção. */
export async function deletePortfolioCollection(
  collectionId: string,
): Promise<void> {
  const response = await fetch(collectionEndpoint(collectionId), {
    method: "DELETE",
  });
  await assertAdminResponse(
    response,
    "Não foi possível excluir a coleção.",
  );
}
