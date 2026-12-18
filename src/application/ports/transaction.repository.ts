import type { Transaction } from "@/domain/entities/transaction";

export interface TransactionListFilter {
  from?: Date;
  to?: Date;
}

export interface TransactionRepository {
  findById(id: string): Promise<Transaction | null>;
  findByExternalId(externalId: string): Promise<Transaction | null>;
  findByOrderId(orderId: string): Promise<Transaction[]>;
  list(filter?: TransactionListFilter): Promise<Transaction[]>;
  sumRefundedCents(filter?: TransactionListFilter): Promise<number>;
  save(transaction: Transaction): Promise<void>;
}
