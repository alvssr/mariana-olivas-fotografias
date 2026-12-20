import type { PaymentWebhookMapperPort } from "@/application/ports/payment-webhook-mapper.port";
import { normalizeWebhookPayload } from "./asaas-webhook-payload";

/**
 * Adaptador de entrada do Asaas: converte o payload bruto no DTO canônico da
 * aplicação sem expor detalhes do provedor à camada de apresentação.
 */
export class AsaasWebhookPayloadMapper implements PaymentWebhookMapperPort {
  normalize(payload: unknown): unknown | null {
    return normalizeWebhookPayload(payload);
  }
}
