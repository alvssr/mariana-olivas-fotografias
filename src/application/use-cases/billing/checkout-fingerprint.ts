/**
 * Gera a impressão digital determinística (SHA-256) de uma requisição de
 * checkout, usada para detectar reutilização conflitante da chave.
 */
export async function fingerprint(values: readonly unknown[]): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(values));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
