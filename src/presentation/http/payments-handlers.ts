import * as cases from "@/application/use-cases";
import type { AppContainer } from "@/infrastructure/composition/container";
import { UnauthorizedError } from "./http-error";
import { route } from "./http-utils";
import { json, parseJsonText } from "./responses";

/**
 * Verifica a assinatura do Asaas antes de interpretar o corpo e normaliza o
 * evento para o DTO canônico. Eventos não mapeados retornam `null` e a rota
 * responde 200 para evitar retentativas infinitas do provedor.
 */
async function readVerifiedWebhookEvent(
  deps: AppContainer,
  request: Request,
): Promise<unknown | null> {
  const rawBody = await request.text();
  const headers = Object.fromEntries(request.headers);
  if (!(await deps.webhookVerifier.verify({ rawBody, headers }))) {
    throw new UnauthorizedError();
  }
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
