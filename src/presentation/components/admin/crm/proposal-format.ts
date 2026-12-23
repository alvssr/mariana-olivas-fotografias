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
const MINUTES_PER_HOUR = 60;
const MINUTES_DISPLAY_WIDTH = 2;

/** Converte texto digitado em reais (ex.: "1.500,50") para centavos inteiros. */
export function parseCurrencyToCents(raw: string): number {
  const cleaned = raw.replace(/[^\d,.-]/g, "").trim();
  if (!cleaned) return 0;
  if (cleaned.includes(",")) {
    const [integerPart = "0", decimalPart = ""] = cleaned
      .replace(/\./g, "")
      .split(",");
    const decimals = decimalPart.replace(/\D/g, "").padEnd(CURRENCY_DECIMAL_PLACES, "0").slice(0, CURRENCY_DECIMAL_PLACES);
    const intValue = Number(integerPart.replace(/\D/g, "") || "0");
    return Math.round(intValue * CENTS_PER_REAL + Number(decimals || "0"));
  }
  const parts = cleaned.split(".");
  if (parts.length > 1 && (parts.at(-1)?.length ?? 0) <= CURRENCY_DECIMAL_PLACES) {
    return Math.round(Number(cleaned) * CENTS_PER_REAL);
  }
  return Math.round(Number(cleaned.replace(/\./g, "")) * CENTS_PER_REAL);
}

/** Formata centavos para o campo de entrada em reais, sem símbolo. */
export function formatCentsForInput(cents: number): string {
  return (Math.max(0, Math.round(cents)) / CENTS_PER_REAL).toFixed(CURRENCY_DECIMAL_PLACES).replace(".", ",");
}

/** Formata centavos inteiros como moeda BRL (pt-BR), somente na borda de UI. */
export function formatCents(cents: number): string {
  return BRL_CURRENCY_FORMATTER.format(cents / CENTS_PER_REAL);
}

/**
 * Formata minutos como duração legível: `45min`, `8h` ou `1h30min`.
 * Retorna string vazia quando não há duração informada.
 */
export function formatDurationMinutes(totalMinutes: number): string {
  const minutes = Math.max(0, Math.floor(totalMinutes));
  if (minutes === 0) return "";
  if (minutes < MINUTES_PER_HOUR) return `${minutes}min`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const remainingMinutes = minutes % MINUTES_PER_HOUR;
  if (remainingMinutes === 0) return `${hours}h`;
  return `${hours}h${String(remainingMinutes).padStart(MINUTES_DISPLAY_WIDTH, "0")}min`;
}

/** Formata a data do evento (ISO) em pt-BR no fuso UTC, estável entre servidor e cliente. */
export function formatEventDate(isoDate: string): string {
  return EVENT_DATE_FORMATTER.format(new Date(isoDate));
}
