import * as cases from "@/application/use-cases";
import { InvalidJsonError, UnauthorizedError } from "./http-error";
import { route } from "./http-utils";
import { json } from "./responses";

/**
 * Webhook de pagamentos: verifica a assinatura antes de interpretar o corpo e
 * ignora eventos não mapeados. A idempotência é garantida pelo caso de uso
 * dentro da transação (ADR-0007).
 */
export const webhook = route(async (deps, request) => {
  const rawBody = await request.text();
  const headers = Object.fromEntries(request.headers);
  if (!(await deps.webhookVerifier.verify({ rawBody, headers }))) {
    throw new UnauthorizedError();
  }
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new InvalidJsonError();
  }
  const event = deps.webhookMapper.normalize(payload);
  if (event === null) return json({ ignored: true });
  return json(await new cases.HandlePaymentWebhookUseCase(deps).execute(event));
});
