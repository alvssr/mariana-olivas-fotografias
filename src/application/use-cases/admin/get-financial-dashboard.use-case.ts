import { Money } from "@/domain/value-objects/money";
import {
  financialDashboardInputSchema,
  financialDashboardOutputSchema,
  type FinancialDashboardOutput,
} from "@/application/dtos/admin";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { OrderRepository } from "@/application/ports/order.repository";
import type { TransactionRepository } from "@/application/ports/transaction.repository";
import {
  buildStatement,
  CSV_EXPORT_LIMIT,
  evolutionRange,
  mergeMonthlyNetRevenue,
  STATEMENT_RECENT_LIMIT,
  statementFilters,
} from "./financial-dashboard-helpers";
import {
  buildStatementCsv,
  statementCsvFilename,
} from "./financial-statement-csv";

export interface GetFinancialDashboardDeps {
  orders: OrderRepository;
  transactions: TransactionRepository;
  logger: LoggerPort;
  now?: () => Date;
}

/**
 * Consolida o dashboard financeiro (faturamento bruto/líquido, saldo,
 * recebível, ticket médio, evolução mensal e extrato) e a exportação CSV.
 * Todos os valores derivam de centavos inteiros (`Money`).
 */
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
      return financialDashboardOutputSchema.parse({
        format: "csv",
        filename: statementCsvFilename(),
        csv: buildStatementCsv(rows),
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
      gatewayRevenue,
    ] = await Promise.all([
      this.deps.orders.summarizeForDashboard(filter),
      this.deps.transactions.sumRefundedCents(filter),
      this.deps.orders.summarizeMonthlyPaidRevenue(range),
      this.deps.transactions.summarizeMonthlyRefundedCents(range),
      this.deps.transactions.listStatement({
        ...statementFilters(input),
        limit: STATEMENT_RECENT_LIMIT + 1,
      }),
      this.deps.transactions.summarizeGatewayRevenue(filter),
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
        asaasRevenue: {
          grossFormatted: Money.fromCents(gatewayRevenue.grossCents).format(),
          feesFormatted: Money.fromCents(gatewayRevenue.grossCents - gatewayRevenue.netCents).format(),
          netFormatted: Money.fromCents(gatewayRevenue.netCents).format(),
          reportedPayments: gatewayRevenue.reportedPayments,
          missingPayments: gatewayRevenue.missingPayments,
        },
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
