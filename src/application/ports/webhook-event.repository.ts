/**
 * Registro idempotente de eventos de webhook. A chave de unicidade é
 * `gatewayEventId`; o reenvio do mesmo evento não pode gerar nova
 * transação (Kleppmann, DDIA — idempotência).
 */
export interface WebhookEvent {
  id: string;
  gatewayEventId: string;
  provider: string;
  eventType: string;
  receivedAt: Date;
  processedAt: Date | null;
}

export interface WebhookEventRepository {
  findByGatewayEventId(gatewayEventId: string): Promise<WebhookEvent | null>;
  save(event: WebhookEvent): Promise<void>;
}
