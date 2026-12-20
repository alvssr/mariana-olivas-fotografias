/** Utilitários HTTP compartilhados pelo painel administrativo. */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Lê `message` de uma resposta JSON de erro sem confiar no formato do corpo. */
export async function readApiErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  const payload: unknown = await response.json().catch(() => null);
  if (!isRecord(payload)) return fallback;
  const message = Reflect.get(payload, "message");
  return typeof message === "string" && message.length > 0 ? message : fallback;
}
