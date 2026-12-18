import { Money } from "@/domain/value-objects/money";
import {
  financialDashboardInputSchema,
  financialDashboardOutputSchema,
  type FinancialDashboardInput,
  type FinancialDashboardOutput,
  type MonthlyNetRevenue,
  type StatementEntry,
} from "@/application/dtos/admin";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { OrderRepository } from "@/application/ports/order.repository";
import type {
  StatementRow,
  TransactionRepository,
} from "@/application/ports/transaction.repository";

export interface GetFinancialDashboardDeps {
  orders: OrderRepository;
  transactions: TransactionRepository;
  logger: LoggerPort;
  now?: () => Date;
}

const EVOLUTION_MONTHS = 6;
const STATEMENT_RECENT_LIMIT = 100;
const CSV_EXPORT_LIMIT = 5_000;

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

function startOfUtcMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function lastMonthKeys(reference: Date, count: number): string[] {
  const start = addUtcMonths(startOfUtcMonth(reference), -(count - 1));
  return Array.from({ length: count }, (_, index) =>
    utcMonthKey(addUtcMonths(start, index)),
  );
}

function evolutionRange(
  reference: Date,
  cutoff?: Date,
): { from: Date; to: Date } {
  const from = addUtcMonths(
    startOfUtcMonth(reference),
    -(EVOLUTION_MONTHS - 1),
  );
  const to = cutoff ?? addUtcMonths(startOfUtcMonth(reference), 1);
  return { from, to };
}

function mergeMonthlyNetRevenue(
  reference: Date,
  paidBuckets: readonly { month: string; cents: number }[],
  refundedBuckets: readonly { month: string; cents: number }[],
): MonthlyNetRevenue[] {
  const months = lastMonthKeys(reference, EVOLUTION_MONTHS);
  const totals = new Map(months.map((month) => [month, 0]));

  for (const bucket of paidBuckets) {
    if (!totals.has(bucket.month)) continue;
    totals.set(bucket.month, totals.get(bucket.month)! + bucket.cents);
  }

  for (const bucket of refundedBuckets) {
    if (!totals.has(bucket.month)) continue;
    totals.set(bucket.month, totals.get(bucket.month)! - bucket.cents);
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

function buildStatement(rows: readonly StatementRow[]): StatementEntry[] {
  return [...rows]
    .sort(
      (a, b) =>
        b.transaction.createdAt.getTime() -
          a.transaction.createdAt.getTime() ||
        a.transaction.id.localeCompare(b.transaction.id),
    )
    .map(({ transaction, origin }) => ({
      id: transaction.id,
      orderId: transaction.orderId,
      createdAt: transaction.createdAt.toISOString(),
      origin,
      method: transaction.method,
      status: transaction.status,
      amountCents: transaction.amount.toCents(),
      amountFormatted: transaction.amount.format(),
    }));
}

function statementFilters(input: FinancialDashboardInput) {
  return {
    from: input.from,
    to: input.to,
    status: input.status,
    method: input.method,
    origin: input.origin,
  };
}

export class GetFinancialDashboardUseCase {
  constructor(private readonly deps: GetFinancialDashboardDeps) {}

  async execute(rawInput: unknown): Promise<FinancialDashboardOutput> {
    const input = financialDashboardInputSchema.parse(rawInput);
    const filter = { from: input.from, to: input.to };

    if (input.format === "csv") {
      const fetchedRows = await this.deps.transactions.listStatement({
        ...statementFilters(input),
        limit: CSV_EXPORT_LIMIT + 1,
      });
      const truncated = fetchedRows.length > CSV_EXPORT_LIMIT;
      const limitReached = fetchedRows.length >= CSV_EXPORT_LIMIT;
      const rows = fetchedRows.slice(0, CSV_EXPORT_LIMIT);
      this.logGenerated(
        input.format,
        new Set(rows.map(({ transaction }) => transaction.orderId)).size,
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
      const csvRows = [...rows]
        .sort(
          (a, b) =>
            a.transaction.createdAt.getTime() -
              b.transaction.createdAt.getTime() ||
            a.transaction.id.localeCompare(b.transaction.id),
        )
        .map(({ transaction, origin }) =>
          [
            transaction.createdAt.toISOString(),
            transaction.orderId,
            origin ?? "",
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
        csv: [header, ...csvRows].join("\n"),
        truncated,
        limitReached,
        limit: CSV_EXPORT_LIMIT,
      });
    }

    const reference = input.to ?? (this.deps.now?.() ?? new Date());
    const range = evolutionRange(reference, input.to);
    const [
      ordersSummary,
      refundedCents,
      paidBuckets,
      refundedBuckets,
      fetchedRows,
    ] = await Promise.all([
      this.deps.orders.summarizeForDashboard(filter),
      this.deps.transactions.sumRefundedCents(filter),
      this.deps.orders.summarizeMonthlyPaidRevenue(range),
      this.deps.transactions.summarizeMonthlyRefundedCents(range),
      this.deps.transactions.listStatement({
        ...statementFilters(input),
        limit: STATEMENT_RECENT_LIMIT + 1,
      }),
    ]);
    const statementTruncated = fetchedRows.length > STATEMENT_RECENT_LIMIT;
    const rows = fetchedRows.slice(0, STATEMENT_RECENT_LIMIT);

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
        monthlyNetRevenue: mergeMonthlyNetRevenue(
          reference,
          paidBuckets,
          refundedBuckets,
        ),
        statementLimit: STATEMENT_RECENT_LIMIT,
        statementTruncated,
        statement: buildStatement(rows),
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
