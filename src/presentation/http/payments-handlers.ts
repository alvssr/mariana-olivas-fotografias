import * as cases from "@/application/use-cases";
import type { AppContainer } from "@/infrastructure/composition/container";
import { PayloadTooLargeError, UnauthorizedError } from "./http-error";
import { route } from "./http-utils";
import { json, parseJsonText } from "./responses";

export const MAX_WEBHOOK_PAYLOAD_BYTES = 1024 * 1024;

/**
 * Lê o corpo com limite explícito, interrompendo o stream ao exceder o teto
 * (mitiga consumo de memória por payloads ilimitados — OWASP ASVS).
 */
async function readBoundedBody(
  request: Request,
  maxBytes: number,
): Promise<string> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (Number.isFinite(length) && length > maxBytes) {
      throw new PayloadTooLargeError();
    }
  }

  const body = request.body;
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

/**
 * Verifica o token do Asaas antes de consumir o corpo e normaliza o evento
 * para o DTO canônico. Eventos fora do escopo retornam `null` e a rota
 * responde 200; payload suportado inválido lança erro de validação.
 */
async function readVerifiedWebhookEvent(
  deps: AppContainer,
  request: Request,
): Promise<unknown | null> {
  const headers = Object.fromEntries(request.headers);
  if (!(await deps.webhookVerifier.verify({ headers }))) {
    throw new UnauthorizedError();
  }
  const rawBody = await readBoundedBody(request, MAX_WEBHOOK_PAYLOAD_BYTES);
  return deps.webhookMapper.normalize(parseJsonText(rawBody));
}

/**
 * Webhook de pagamentos: autentica, normaliza e delega o processamento ao caso
 * de uso. A idempotência é garantida dentro da transação (ADR-0007).
 */
export const webhook = route(async (deps, request) => {
  const event = await readVerifiedWebhookEvent(deps, request);
  if (event === null) return json({ ignored: true });
  return json(await new cases.HandlePaymentWebhookUseCase(deps).execute(event));
});
