import type { Transaction } from "@/domain/entities/transaction";
import type { OrderStatus } from "@/domain/enums/order-status";
import type { OrderType } from "@/domain/enums/order-type";
import type { PaymentMethod } from "@/domain/enums/payment-method";
import type { TransactionStatus } from "@/domain/enums/transaction-status";

export interface TransactionListFilter {
  from?: Date;
  to?: Date;
}

export interface MonthlyPeriod {
  from: Date;
  /** Limite superior exclusivo (`<`): início do período seguinte. */
  to: Date;
}

export interface TransactionStatementFilter extends TransactionListFilter {
  status?: TransactionStatus;
  method?: PaymentMethod;
  origin?: OrderType;
  limit?: number;
  offset?: number;
}

export interface StatementRow {
  transaction: Transaction;
  origin: OrderType | null;
  orderStatus: OrderStatus | null;
  disputedAt: Date | null;
}

export interface MonthlyRefundTotals {
  month: string;
  cents: number;
}

export interface GatewayRevenueTotals {
  grossCents: number;
  netCents: number;
  reportedPayments: number;
  missingPayments: number;
}

export interface TransactionRepository {
  findById(id: string): Promise<Transaction | null>;
  findByExternalId(externalId: string): Promise<Transaction | null>;
  findByOrderId(orderId: string): Promise<Transaction[]>;
  list(filter?: TransactionListFilter): Promise<Transaction[]>;
  listStatement(filter?: TransactionStatementFilter): Promise<StatementRow[]>;
  sumRefundedCents(filter?: TransactionListFilter): Promise<number>;
  summarizeGatewayRevenue(filter?: TransactionListFilter): Promise<GatewayRevenueTotals>;
  summarizeMonthlyRefundedCents(
    filter: MonthlyPeriod,
  ): Promise<MonthlyRefundTotals[]>;
  save(transaction: Transaction): Promise<void>;
}
