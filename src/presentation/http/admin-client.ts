/** Utilitários HTTP para os clientes do painel administrativo. */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export const HTTP_UNAUTHORIZED = 401;

/** Erro HTTP do painel administrativo preservando o status para tratar 401/409. */
export class AdminHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AdminHttpError";
    this.status = status;
  }
}

/** Retorna a resposta quando OK ou lança AdminHttpError com a mensagem do backend. */
export async function assertAdminResponse(
  response: Response,
  fallback: string,
): Promise<Response> {
  if (!response.ok) {
    throw new AdminHttpError(
      await readApiErrorMessage(response, fallback),
      response.status,
    );
  }
  return response;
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
