import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { TransactionStatus } from "@/domain/enums/transaction-status";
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

const RECEIVABLE_STATUSES: readonly OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.AWAITING_PAYMENT,
];

function csvEscape(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export class GetFinancialDashboardUseCase {
  constructor(private readonly deps: GetFinancialDashboardDeps) {}

  async execute(rawInput: unknown): Promise<FinancialDashboardOutput> {
    const input = financialDashboardInputSchema.parse(rawInput);
    const filter = { from: input.from, to: input.to };

    const [orders, transactions] = await Promise.all([
      this.deps.orders.list(filter),
      this.deps.transactions.list(filter),
    ]);

    const paidOrders = orders.filter((order) => order.paidAt !== null);
    const grossCents = paidOrders.reduce(
      (sum, order) => sum + order.total.toCents(),
      0,
    );
    const refundedCents = transactions
      .filter((transaction) => transaction.status === TransactionStatus.REFUNDED)
      .reduce((sum, transaction) => sum + transaction.amount.toCents(), 0);
    const receivableCents = orders
      .filter((order) => RECEIVABLE_STATUSES.includes(order.status))
      .reduce((sum, order) => sum + order.total.toCents(), 0);

    const netCents = grossCents - refundedCents;
    const averageTicketCents =
      paidOrders.length > 0 ? Math.round(grossCents / paidOrders.length) : 0;

    const originMap = new Map<OrderType, { orders: number; grossCents: number }>();
    for (const order of paidOrders) {
      const current = originMap.get(order.type) ?? {
        orders: 0,
        grossCents: 0,
      };
      current.orders += 1;
      current.grossCents += order.total.toCents();
      originMap.set(order.type, current);
    }

    this.deps.logger.info(
      "admin.dashboard.generated",
      sanitizeLogContext({
        format: input.format,
        paidOrders: paidOrders.length,
      }),
    );

    if (input.format === "csv") {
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
        paidOrders: paidOrders.length,
        revenueByOrigin: [...originMap.entries()].map(([origin, value]) => ({
          origin,
          orders: value.orders,
          grossCents: value.grossCents,
        })),
      },
    });
  }
}
