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

export interface GetFinancialDashboardDeps {
  orders: OrderRepository;
  transactions: TransactionRepository;
  logger: LoggerPort;
}

function csvEscape(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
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
      this.logGenerated(input.format, orders.filter((order) => order.paidAt !== null).length);
      const orderById = new Map(orders.map((order) => [order.id, order]));
      const header = [
        "data",
        "pedido",
        "tipo",
        "status",
        "metodo",
        "valor_centavos",
        "transacao_externa",
      ].join(",");
      const rows = [...transactions]
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((transaction) => {
          const order = orderById.get(transaction.orderId);
          return [
            transaction.createdAt.toISOString(),
            transaction.orderId,
            order?.type ?? "",
            transaction.status,
            transaction.method,
            transaction.amount.toCents(),
            transaction.externalId ?? "",
          ]
            .map(csvEscape)
            .join(",");
        });
      return financialDashboardOutputSchema.parse({
        format: "csv",
        filename: `extrato-financeiro-${new Date().toISOString().slice(0, 10)}.csv`,
        csv: [header, ...rows].join("\n"),
      });
    }

    const [orders, refundedCents] = await Promise.all([
      this.deps.orders.summarizeForDashboard(filter),
      this.deps.transactions.sumRefundedCents(filter),
    ]);
    const { grossCents, receivableCents, paidOrders, revenueByOrigin } = orders;
    const netCents = grossCents - refundedCents;
    const averageTicketCents = paidOrders > 0 ? Math.round(grossCents / paidOrders) : 0;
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
      },
    });
  }

  private logGenerated(format: "json" | "csv", paidOrders: number): void {
    this.deps.logger.info("admin.dashboard.generated", sanitizeLogContext({ format, paidOrders }));
  }
}
