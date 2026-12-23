/**
 * Formatação pura de valores e durações do setor de propostas.
 * Mantida isolada da UI para ser reutilizada pelo modal, CRM e testes.
 */

const BRL_CURRENCY_FORMATTER = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const EVENT_DATE_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

const CENTS_PER_REAL = 100;
const CURRENCY_DECIMAL_PLACES = 2;
export { formatDurationMinutes } from "../../proposals/proposal-display-format";

/** Converte texto digitado em reais (ex.: "1.500,50") para centavos inteiros. */
export function parseCurrencyToCents(raw: string): number {
  if (!raw.trim()) return 0;
  const cleaned = raw.trim().replace(/^R\$\s*/, "");
  // Aceita vírgula brasileira ou ponto decimal; dígitos inválidos não viram zero.
  const brazilian = /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{0,2})?$/;
  const decimal = /^\d+\.\d{0,2}$/;
  if (brazilian.test(cleaned) || /^,\d{1,2}$/.test(cleaned)) {
    return Math.round(Number(cleaned.replace(/\./g, "").replace(",", ".")) * CENTS_PER_REAL);
  }
  return decimal.test(cleaned) || /^\.\d{1,2}$/.test(cleaned)
    ? Math.round(Number(cleaned) * CENTS_PER_REAL)
    : NaN;
}

/** Formata centavos para o campo de entrada em reais, sem símbolo. */
export function formatCentsForInput(cents: number): string {
  return (Math.max(0, Math.round(cents)) / CENTS_PER_REAL).toFixed(CURRENCY_DECIMAL_PLACES).replace(".", ",");
}

/** Formata centavos inteiros como moeda BRL (pt-BR), somente na borda de UI. */
export function formatCents(cents: number): string {
  return BRL_CURRENCY_FORMATTER.format(cents / CENTS_PER_REAL);
}

/** Formata a data do evento (ISO) em pt-BR no fuso UTC, estável entre servidor e cliente. */
export function formatEventDate(isoDate: string): string {
  return EVENT_DATE_FORMATTER.format(new Date(isoDate));
}
