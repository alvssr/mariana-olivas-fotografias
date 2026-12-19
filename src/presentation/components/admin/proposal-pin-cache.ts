/**
 * Cache de sessão do admin para PINs em claro de propostas.
 *
 * O banco persiste apenas o hash do PIN (ADR-0014). O PIN recém-gerado é
 * guardado por sessão do navegador (`sessionStorage`) para permanecer visível
 * no card do Kanban durante a sessão administrativa, sem trafegar em consultas
 * públicas nem em payloads de listagem. Quando a sessão é encerrada/recarregada
 * sem o cache, o card oferece a ação explícita de regenerar o PIN.
 */
export const PROPOSAL_PIN_STORAGE_KEY = "mariana:admin:proposal-pins";

let memoryFallback: Record<string, string> = {};

function sessionStore(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function sanitizeCache(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [proposalId, pin] of Object.entries(value)) {
    if (typeof pin === "string" && pin.length > 0) {
      result[proposalId] = pin;
    }
  }
  return result;
}

export function readProposalPinCache(): Record<string, string> {
  const store = sessionStore();
  if (!store) return { ...memoryFallback };
  try {
    const raw = store.getItem(PROPOSAL_PIN_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeCache(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveProposalPin(proposalId: string, pin: string): void {
  if (!proposalId || !pin) return;
  const next = { ...readProposalPinCache(), [proposalId]: pin };
  const store = sessionStore();
  if (!store) {
    memoryFallback = next;
    return;
  }
  try {
    store.setItem(PROPOSAL_PIN_STORAGE_KEY, JSON.stringify(next));
  } catch {
    memoryFallback = next;
  }
}

export function clearProposalPinCache(): void {
  memoryFallback = {};
  const store = sessionStore();
  if (!store) return;
  try {
    store.removeItem(PROPOSAL_PIN_STORAGE_KEY);
  } catch {
    // sessão indisponível: nada a limpar
  }
}
