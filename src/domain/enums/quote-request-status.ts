export enum QuoteRequestStatus {
  NEW = "NEW",
  IN_REVIEW = "IN_REVIEW",
  PROPOSAL_SENT = "PROPOSAL_SENT",
  WON = "WON",
  /** Status legado exibido na mesma coluna de WON. */
  EVENT_SCHEDULED = "EVENT_SCHEDULED",
  EDITING_AND_ALBUM = "EDITING_AND_ALBUM",
  ALBUM_DELIVERED = "ALBUM_DELIVERED",
  LOST = "LOST",
}

/** Fluxo fechado do CRM, compartilhado pelo domínio e pelo Kanban (ADR-0020). */
export const QUOTE_STATUS_TRANSITIONS: Readonly<Record<QuoteRequestStatus, readonly QuoteRequestStatus[]>> = {
  NEW: [QuoteRequestStatus.IN_REVIEW, QuoteRequestStatus.LOST],
  IN_REVIEW: [QuoteRequestStatus.PROPOSAL_SENT, QuoteRequestStatus.LOST],
  PROPOSAL_SENT: [QuoteRequestStatus.IN_REVIEW, QuoteRequestStatus.WON, QuoteRequestStatus.LOST],
  WON: [QuoteRequestStatus.EDITING_AND_ALBUM],
  EVENT_SCHEDULED: [QuoteRequestStatus.EDITING_AND_ALBUM],
  EDITING_AND_ALBUM: [QuoteRequestStatus.ALBUM_DELIVERED],
  ALBUM_DELIVERED: [],
  LOST: [],
};

const WON_STATUSES: ReadonlySet<string> = new Set([
  QuoteRequestStatus.WON,
  QuoteRequestStatus.EVENT_SCHEDULED,
  QuoteRequestStatus.EDITING_AND_ALBUM,
  QuoteRequestStatus.ALBUM_DELIVERED,
]);

/** Etapas que preservam o fechamento comercial e a reserva da data. */
export function isWonQuoteStatus(status: string): boolean {
  return WON_STATUSES.has(status);
}
