import type { Order } from "@/domain/entities/order";
import type { Transaction } from "@/domain/entities/transaction";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { Money } from "@/domain/value-objects/money";
import {
  financialDashboardInputSchema,
  financialDashboardOutputSchema,
  type FinancialDashboardInput,
  type FinancialDashboardOutput,
  type StatementEntry,
} from "@/application/dtos/admin";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { OrderRepository } from "@/application/ports/order.repository";
import type { TransactionRepository } from "@/application/ports/transaction.repository";

export interface GetFinancialDashboardDeps {
  orders: OrderRepository;
  transactions: TransactionRepository;
  logger: LoggerPort;
  now?: () => Date;
}

const EVOLUTION_MONTHS = 6;

function csvEscape(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function utcMonthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function addUtcMonths(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

function lastMonthKeys(reference: Date, count: number): string[] {
  const start = addUtcMonths(
    new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth(), 1)),
    -(count - 1),
  );
  return Array.from({ length: count }, (_, index) =>
    utcMonthKey(addUtcMonths(start, index)),
  );
}

function buildMonthlyNetRevenue(
  orders: readonly Order[],
  transactions: readonly Transaction[],
  reference: Date,
): Array<{ month: string; netCents: number; netFormatted: string }> {
  const months = lastMonthKeys(reference, EVOLUTION_MONTHS);
  const totals = new Map(months.map((month) => [month, 0]));

  for (const order of orders) {
    if (!order.paidAt) continue;
    const month = utcMonthKey(order.paidAt);
    if (!totals.has(month)) continue;
    totals.set(month, totals.get(month)! + order.total.toCents());
  }

  for (const transaction of transactions) {
    if (transaction.status !== TransactionStatus.REFUNDED) continue;
    const month = utcMonthKey(transaction.createdAt);
    if (!totals.has(month)) continue;
    totals.set(month, totals.get(month)! - transaction.amount.toCents());
  }

  return months.map((month) => {
    const netCents = totals.get(month) ?? 0;
    return {
      month,
      netCents,
      netFormatted: Money.fromCents(netCents).format(),
    };
  });
}

function selectTransactions(
  orders: readonly Order[],
  transactions: readonly Transaction[],
  filters: Pick<FinancialDashboardInput, "status" | "method" | "origin">,
) {
  const orderById = new Map(orders.map((order) => [order.id, order]));
  return transactions
    .filter(
      (transaction) => !filters.status || transaction.status === filters.status,
    )
    .filter(
      (transaction) => !filters.method || transaction.method === filters.method,
    )
    .filter(
      (transaction) =>
        !filters.origin ||
        orderById.get(transaction.orderId)?.type === filters.origin,
    )
    .map((transaction) => ({
      transaction,
      order: orderById.get(transaction.orderId),
    }));
}

function buildStatement(
  orders: readonly Order[],
  transactions: readonly Transaction[],
  filters: Pick<FinancialDashboardInput, "status" | "method" | "origin">,
): StatementEntry[] {
  return selectTransactions(orders, transactions, filters)
    .sort(
      (a, b) =>
        b.transaction.createdAt.getTime() - a.transaction.createdAt.getTime(),
    )
    .map(({ transaction, order }) => ({
      id: transaction.id,
      orderId: transaction.orderId,
      createdAt: transaction.createdAt.toISOString(),
      origin: order?.type ?? null,
      method: transaction.method,
      status: transaction.status,
      amountCents: transaction.amount.toCents(),
      amountFormatted: transaction.amount.format(),
    }));
}

export class GetFinancialDashboardUseCase {
  constructor(private readonly deps: GetFinancialDashboardDeps) {}

  async execute(rawInput: unknown): Promise<FinancialDashboardOutput> {
    const input = financialDashboardInputSchema.parse(rawInput);
    const filter = { from: input.from, to: input.to };

    if (input.format === "csv") {
      const [orders, transactions] = await Promise.all([
        this.deps.orders.list(filter),
        this.deps.transactions.list(filter),
      ]);
      const filtered = selectTransactions(orders, transactions, input);
      this.logGenerated(
        input.format,
        new Set(filtered.map(({ transaction }) => transaction.orderId)).size,
      );
      const header = [
        "data",
        "pedido",
        "tipo",
        "status",
        "metodo",
        "valor_centavos",
        "transacao_externa",
      ].join(",");
      const rows = [...filtered]
        .sort(
          (a, b) =>
            a.transaction.createdAt.getTime() -
            b.transaction.createdAt.getTime(),
        )
        .map(({ transaction, order }) =>
          [
            transaction.createdAt.toISOString(),
            transaction.orderId,
            order?.type ?? "",
            transaction.status,
            transaction.method,
            transaction.amount.toCents(),
            transaction.externalId ?? "",
          ]
            .map(csvEscape)
            .join(","),
        );
      return financialDashboardOutputSchema.parse({
        format: "csv",
        filename: `extrato-financeiro-${new Date().toISOString().slice(0, 10)}.csv`,
        csv: [header, ...rows].join("\n"),
      });
    }

    const reference = input.to ?? (this.deps.now?.() ?? new Date());
    const [ordersSummary, refundedCents, statementOrders, statementTransactions] =
      await Promise.all([
        this.deps.orders.summarizeForDashboard(filter),
        this.deps.transactions.sumRefundedCents(filter),
        this.deps.orders.list(filter),
        this.deps.transactions.list(filter),
      ]);

    let evolutionOrders = statementOrders;
    let evolutionTransactions = statementTransactions;
    if (filter.from || filter.to) {
      [evolutionOrders, evolutionTransactions] = await Promise.all([
        this.deps.orders.list(),
        this.deps.transactions.list(),
      ]);
    }

    const { grossCents, receivableCents, paidOrders, revenueByOrigin } =
      ordersSummary;
    const netCents = grossCents - refundedCents;
    const averageTicketCents =
      paidOrders > 0 ? Math.round(grossCents / paidOrders) : 0;
    this.logGenerated(input.format, paidOrders);

    return financialDashboardOutputSchema.parse({
      format: "json",
      dashboard: {
        period: {
          from: input.from ? input.from.toISOString() : null,
          to: input.to ? input.to.toISOString() : null,
        },
        grossRevenueCents: grossCents,
        grossRevenueFormatted: Money.fromCents(grossCents).format(),
        refundedCents,
        refundedFormatted: Money.fromCents(refundedCents).format(),
        netRevenueCents: netCents,
        netRevenueFormatted: Money.fromCents(netCents).format(),
        availableBalanceCents: netCents,
        availableBalanceFormatted: Money.fromCents(netCents).format(),
        receivableCents,
        receivableFormatted: Money.fromCents(receivableCents).format(),
        averageTicketCents,
        averageTicketFormatted: Money.fromCents(averageTicketCents).format(),
        paidOrders,
        revenueByOrigin,
        monthlyNetRevenue: buildMonthlyNetRevenue(
          evolutionOrders,
          evolutionTransactions,
          reference,
        ),
        statement: buildStatement(
          statementOrders,
          statementTransactions,
          input,
        ),
      },
    });
  }

  private logGenerated(format: "json" | "csv", paidOrders: number): void {
    this.deps.logger.info(
      "admin.dashboard.generated",
      sanitizeLogContext({ format, paidOrders }),
    );
  }
}
