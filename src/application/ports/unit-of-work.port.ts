import type { GalleryRepository } from "./gallery.repository";
import type { IdempotencyStorePort } from "./idempotency-store.port";
import type { OrderRepository } from "./order.repository";
import type { ProposalRepository } from "./proposal.repository";
import type { QuoteRequestRepository } from "./quote-request.repository";
import type { TransactionRepository } from "./transaction.repository";
import type { WebhookEventRepository } from "./webhook-event.repository";

/**
 * Repositórios vinculados a uma transação ACID. Todas as escritas devem
 * ocorrer por meio do contexto para garantir atomicidade (Kleppmann,
 * DDIA — transações e invariantes; ADR-0005).
 */
export interface UnitOfWorkContext {
  quoteRequests: QuoteRequestRepository;
  proposals: ProposalRepository;
  galleries: GalleryRepository;
  orders: OrderRepository;
  transactions: TransactionRepository;
  webhookEvents: WebhookEventRepository;
  idempotency: IdempotencyStorePort;
}

export interface UnitOfWorkPort {
  run<T>(work: (context: UnitOfWorkContext) => Promise<T>): Promise<T>;
}
