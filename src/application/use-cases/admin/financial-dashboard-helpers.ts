import { Money } from "@/domain/value-objects/money";
import type {
  FinancialDashboardInput,
  MonthlyNetRevenue,
  StatementEntry,
} from "@/application/dtos/admin";
import type {
  StatementRow,
  TransactionStatementFilter,
} from "@/application/ports/transaction.repository";
import { canOverrideOrderStatus } from "../billing/payment-webhook-transitions";

const EVOLUTION_MONTHS = 6;

/** Quantidade de transações recentes no resumo do painel. */
export const STATEMENT_RECENT_LIMIT = 100;

/** Limite de linhas da exportação CSV do extrato. */
export const CSV_EXPORT_LIMIT = 5_000;

/** Converte uma data para a chave mensal UTC no formato `yyyy-MM`. */
function utcMonthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Soma meses no primeiro dia do mês em UTC, preservando o fuso do painel. */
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

/** Período de evolução de receita: últimos 6 meses até o corte informado. */
export function evolutionRange(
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

/** Consolida receita líquida mensal (recebido menos estornado). */
export function mergeMonthlyNetRevenue(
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

/** Ordena o extrato do mais recente para o mais antigo com desempate por id. */
export function buildStatement(rows: readonly StatementRow[]): StatementEntry[] {
  return [...rows]
    .sort(
      (a, b) =>
        b.transaction.createdAt.getTime() -
          a.transaction.createdAt.getTime() ||
        a.transaction.id.localeCompare(b.transaction.id),
    )
    .map(({ transaction, origin, orderStatus, disputedAt }) => ({
      id: transaction.id,
      orderId: transaction.orderId,
      createdAt: transaction.createdAt.toISOString(),
      origin,
      method: transaction.method,
      status: transaction.status,
      disputed: disputedAt !== null,
      canOverrideStatus: canOverrideOrderStatus(orderStatus, transaction.status),
      amountCents: transaction.amount.toCents(),
      amountFormatted: transaction.amount.format(),
      ...(transaction.gatewayNet && { gatewayNetFormatted: transaction.gatewayNet.format() }),
    }));
}

/** Monta o filtro de extrato compartilhado entre o painel JSON e o CSV. */
export function statementFilters(
  input: FinancialDashboardInput,
): TransactionStatementFilter {
  return {
    from: input.from,
    to: input.to,
    status: input.status,
    method: input.method,
    origin: input.origin,
  };
}
