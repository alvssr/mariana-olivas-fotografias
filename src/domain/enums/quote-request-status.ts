import { ProposalStatus } from "./proposal-status";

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

/** Avanços do CRM, compartilhados pelo domínio e pelo Kanban (ADR-0020). */
export const QUOTE_STATUS_TRANSITIONS: Readonly<Record<QuoteRequestStatus, readonly QuoteRequestStatus[]>> = {
  NEW: [QuoteRequestStatus.IN_REVIEW, QuoteRequestStatus.LOST],
  IN_REVIEW: [QuoteRequestStatus.PROPOSAL_SENT, QuoteRequestStatus.LOST],
  PROPOSAL_SENT: [QuoteRequestStatus.WON, QuoteRequestStatus.LOST],
  WON: [QuoteRequestStatus.EDITING_AND_ALBUM],
  EVENT_SCHEDULED: [QuoteRequestStatus.EDITING_AND_ALBUM],
  EDITING_AND_ALBUM: [QuoteRequestStatus.ALBUM_DELIVERED],
  ALBUM_DELIVERED: [],
  LOST: [],
};

const PREVIOUS_QUOTE_STATUSES: Readonly<Partial<Record<QuoteRequestStatus, QuoteRequestStatus>>> = {
  IN_REVIEW: QuoteRequestStatus.NEW,
  PROPOSAL_SENT: QuoteRequestStatus.IN_REVIEW,
  EDITING_AND_ALBUM: QuoteRequestStatus.WON,
  ALBUM_DELIVERED: QuoteRequestStatus.EDITING_AND_ALBUM,
};

/** Etapa anterior válida; o retorno do ganho exige uma proposta ainda aberta. */
export function getPreviousQuoteStatus(
  status: QuoteRequestStatus,
  proposalStatus?: ProposalStatus,
): QuoteRequestStatus | undefined {
  if (status === QuoteRequestStatus.WON || status === QuoteRequestStatus.EVENT_SCHEDULED) {
    return proposalStatus === ProposalStatus.SENT || proposalStatus === ProposalStatus.VIEWED
      ? QuoteRequestStatus.PROPOSAL_SENT
      : undefined;
  }
  return PREVIOUS_QUOTE_STATUSES[status];
}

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
