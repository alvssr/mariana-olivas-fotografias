import type {
  UnitOfWorkContext,
  UnitOfWorkPort,
} from "@/application/ports/unit-of-work.port";
import type { Database } from "../database";
import {
  DrizzlePortfolioRepository,
  DrizzleProposalRepository,
  DrizzleQuoteRequestRepository,
} from "./content.repositories";
import { DrizzleGalleryRepository } from "./galleries.repository";
import { DrizzleIdempotencyStore } from "./idempotency-store";
import {
  DrizzleOrderRepository,
  DrizzleTransactionRepository,
  DrizzleWebhookEventRepository,
} from "./orders.repository";

/**
 * Unit of Work sobre transações do PostgreSQL (Kleppmann, DDIA). Todas as
 * escritas de um caso de uso compartilham o mesmo contexto transacional e
 * sofrem rollback atômico em caso de erro.
 */
export class DrizzleUnitOfWork implements UnitOfWorkPort {
  constructor(private readonly db: Database) {}

  async run<T>(
    work: (context: UnitOfWorkContext) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(async (tx) => {
      const executor = tx as unknown as Database;
      const context: UnitOfWorkContext = {
        quoteRequests: new DrizzleQuoteRequestRepository(executor),
        proposals: new DrizzleProposalRepository(executor),
        galleries: new DrizzleGalleryRepository(executor),
        orders: new DrizzleOrderRepository(executor),
        transactions: new DrizzleTransactionRepository(executor),
        webhookEvents: new DrizzleWebhookEventRepository(executor),
        idempotency: new DrizzleIdempotencyStore(executor),
      };
      return work(context);
    });
  }
}

export { DrizzlePortfolioRepository };
