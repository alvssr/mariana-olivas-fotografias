const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

/** Formata os centavos para exibição pública em reais. */
export function formatCurrency(cents: number): string {
  return currencyFormatter.format(cents / 100);
}

/** Exibe datas contratuais no fuso horário do estúdio. */
export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(date);
}
