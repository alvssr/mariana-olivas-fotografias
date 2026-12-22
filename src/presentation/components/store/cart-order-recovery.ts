import { downloadTokenSchema } from "@/application/dtos/common";

const TRACKED_ORDER = "mo-current-order";
const LEGACY_ORDERS = "mo-album-orders";

/** Recupera os comprovantes legados para uso em memória antes de apagar a lista. */
export function recoverLegacyOrders(): string[] {
  try {
    const raw = localStorage.getItem(LEGACY_ORDERS);
    if (raw === null) return [];
    localStorage.removeItem(LEGACY_ORDERS);
    const stored: unknown = JSON.parse(raw);
    return Array.isArray(stored)
      ? [...new Set(stored.flatMap((entry: unknown) => downloadTokenSchema.safeParse(entry).data ?? []))]
      : [];
  } catch {
    // O armazenamento pode estar indisponível ou conter uma lista inválida.
    return [];
  }
}

/** Remove marcadores legados de downloads e recupera o checkout desta aba. */
export function restoreTrackedOrder(): string | null {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("mo-gallery-downloaded:")) localStorage.removeItem(key);
    }
  } catch { /* Armazenamento indisponível. */ }
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("album-download:")) sessionStorage.removeItem(key);
    }
    return downloadTokenSchema.safeParse(sessionStorage.getItem(TRACKED_ORDER)).data ?? null;
  } catch {
    return null;
  }
}

/** Conserva só o comprovante do checkout em andamento, na aba atual. */
export function trackOrder(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TRACKED_ORDER, token);
    else sessionStorage.removeItem(TRACKED_ORDER);
  } catch {
    // O comprovante continua disponível enquanto esta página estiver aberta.
  }
}

/** Lê o comprovante do link e remove o fragmento do histórico. */
export function consumeEmailedOrder(): string | null {
  const token = downloadTokenSchema.safeParse(new URLSearchParams(location.hash.slice(1)).get("pedido")).data;
  if (!token) return null;
  history.replaceState(history.state, "", location.pathname + location.search);
  return token;
}
