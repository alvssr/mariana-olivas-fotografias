/**
 * Funções puras de busca, agrupamento e datas do CRM Kanban.
 * Sem estado React ou chamadas HTTP, facilitam testes determinísticos.
 */

import type { AdminQuoteRequest } from "@/application/dtos/admin";
import { isWonQuoteStatus, QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import {
  CRM_COLUMNS,
  type ColumnDefinition,
} from "./crm-kanban-columns";

const DATE_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const MS_PER_HOUR = 3_600_000;
const HOURS_PER_DAY = 24;
const DAYS_PER_MONTH = 30;
const LEAD_QUERY_PREFIX = /^#+\s*/;

/**
 * Normaliza o termo de busca preservando a grafia para exibição:
 * remove espaços nas pontas e `#` inicial colado com o protocolo.
 */
export function normalizeLeadQuery(value: string): string {
  return value.trim().replace(LEAD_QUERY_PREFIX, "").trim();
}

function normalizeForMatch(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "");
}

/**
 * Verifica se o lead corresponde ao termo por protocolo, nome ou e-mail,
 * ignorando caixa, espaços e prefixo `#`.
 */
export function matchesLeadQuery(
  quote: AdminQuoteRequest,
  query: string,
): boolean {
  const needle = normalizeForMatch(normalizeLeadQuery(query));
  if (!needle) return true;
  const haystacks = [quote.id, quote.clientName, quote.email];
  return haystacks.some((field) =>
    normalizeForMatch(field).includes(needle),
  );
}

/** Formata data ISO do lead em pt-BR (dd/mm/aaaa). */
export function formatLeadDate(value: string): string {
  return DATE_FORMATTER.format(new Date(value));
}

/**
 * Descreve quando o lead foi criado em linguagem relativa curta.
 * `nowMs` é injetável para testes; entradas inválidas retornam string vazia.
 */
export function relativeCreated(
  value: string,
  nowMs: number = Date.now(),
): string {
  const created = new Date(value).getTime();
  const diffMs = nowMs - created;
  if (Number.isNaN(diffMs)) return "";
  const hours = Math.floor(diffMs / MS_PER_HOUR);
  if (hours < 1) return "Agora";
  if (hours < HOURS_PER_DAY) return `Há ${hours}h`;
  const days = Math.floor(hours / HOURS_PER_DAY);
  if (days === 1) return "Ontem";
  if (days < DAYS_PER_MONTH) return `Há ${days} dias`;
  return formatLeadDate(value);
}

/**
 * Agrupa os leads por coluna do funil e ordena cada coluna do mais recente
 * para o mais antigo. Todas as colunas são inicializadas, mesmo vazias.
 */
export function groupQuotesByStatus(
  quotes: readonly AdminQuoteRequest[],
  columns: readonly ColumnDefinition[] = CRM_COLUMNS,
): Map<QuoteRequestStatus, AdminQuoteRequest[]> {
  const map = new Map<QuoteRequestStatus, AdminQuoteRequest[]>();
  for (const column of columns) map.set(column.status, []);
  for (const quote of quotes) {
    const status = quote.status === QuoteRequestStatus.EVENT_SCHEDULED
      ? QuoteRequestStatus.WON
      : quote.status;
    map.get(status)?.push(quote);
  }
  for (const column of columns) {
    map
      .get(column.status)
      ?.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
  }
  return map;
}

/** Conta leads ativos (fora de Ganho/Perdido) para o resumo do topo. */
export function countActiveLeads(quotes: readonly AdminQuoteRequest[]): number {
  return quotes.filter(
    (quote) =>
      !isWonQuoteStatus(quote.status) &&
      quote.status !== QuoteRequestStatus.LOST,
  ).length;
}
