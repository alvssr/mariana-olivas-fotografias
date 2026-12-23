import * as cases from "@/application/use-cases";
import {
  PaymentReconciliationRequiredError,
  UnrelatedWebhookPaymentError,
} from "@/application/errors/application-error";
import { after } from "next/server";
import type { AppContainer } from "@/infrastructure/composition/container";
import { UnauthorizedError } from "./http-error";
import { route } from "./http-utils";
import { json, readJson } from "./responses";

export const MAX_WEBHOOK_PAYLOAD_BYTES = 1024 * 1024;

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
  return deps.webhookMapper.normalize(await readJson(request, MAX_WEBHOOK_PAYLOAD_BYTES));
}

/**
 * Webhook de pagamentos: autentica, normaliza e delega o processamento ao caso
 * de uso. A idempotência é garantida dentro da transação (ADR-0007).
 */
export const webhook = route(async (deps, request) => {
  const event = await readVerifiedWebhookEvent(deps, request);
  if (event === null) return json({ ignored: true });
  try {
    return json(await new cases.HandlePaymentWebhookUseCase(deps).execute(event, (deliver) => {
      try {
        after(deliver);
      } catch {
        // Direct invocation without a Next.js request context (for example HTTP tests).
        return deliver();
      }
    }));
  } catch (error) {
    if (error instanceof UnrelatedWebhookPaymentError) return json({ ignored: true });
    if (error instanceof PaymentReconciliationRequiredError) {
      return json({ accepted: true, reconciliationRequired: true });
    }
    throw error;
  }
});
