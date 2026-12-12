let counter = 0;

/**
 * Gera identificadores únicos para agregados. Usa `crypto.randomUUID`
 * (CSPRNG) quando disponível; nunca usa `Math.random` para IDs.
 */
export function generateId(prefix?: string): string {
  const cryptoRef = globalThis.crypto;
  const uuid =
    cryptoRef && typeof cryptoRef.randomUUID === "function"
      ? cryptoRef.randomUUID()
      : `${Date.now().toString(36)}-${(counter += 1).toString(36)}`;
  return prefix ? `${prefix}_${uuid}` : uuid;
}
