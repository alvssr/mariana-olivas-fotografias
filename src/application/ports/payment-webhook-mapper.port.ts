/**
 * Normaliza o payload bruto de um provedor de pagamento para o DTO
 * canônico de webhook. Implementado na infraestrutura (Asaas), mantendo a
 * apresentação independente de detalhes do provedor (Dependency Rule).
 */
export interface PaymentWebhookMapperPort {
  normalize(payload: unknown): unknown | null;
}
