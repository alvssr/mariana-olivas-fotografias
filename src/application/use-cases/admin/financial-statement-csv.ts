import type { StatementRow } from "@/application/ports/transaction.repository";

const CSV_HEADER = [
  "data",
  "pedido",
  "tipo",
  "status",
  "metodo",
  "valor_centavos",
  "transacao_externa",
];
const CSV_QUOTE_PATTERN = /[",\n]/;

function csvEscape(value: string | number): string {
  const text = String(value);
  return CSV_QUOTE_PATTERN.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Gera o extrato CSV ordenado cronologicamente (mais antigo primeiro), com
 * escape de campos e cabeçalho estável para conciliação financeira.
 */
export function buildStatementCsv(rows: readonly StatementRow[]): string {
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
  return [CSV_HEADER.join(","), ...csvRows].join("\n");
}

/** Nome do arquivo CSV com a data UTC corrente do relatório. */
export function statementCsvFilename(): string {
  return `extrato-financeiro-${new Date().toISOString().slice(0, 10)}.csv`;
}
