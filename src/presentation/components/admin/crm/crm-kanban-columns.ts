import { isWonQuoteStatus, QUOTE_STATUS_TRANSITIONS, QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import type { BadgeTone } from "../../ui/badge";

export interface ColumnDefinition {
  status: QuoteRequestStatus;
  label: string;
  next: { status: QuoteRequestStatus; label: string }[];
  highlight: boolean;
}

const COLUMN_LABELS: Record<QuoteRequestStatus, string> = {
  NEW: "Novo Orçamento",
  IN_REVIEW: "Em Análise",
  PROPOSAL_SENT: "Proposta Enviada",
  WON: "Ganho / Evento agendado",
  EVENT_SCHEDULED: "Ganho / Evento agendado",
  EDITING_AND_ALBUM: "Edição e álbum",
  ALBUM_DELIVERED: "Álbum entregue",
  LOST: "Perdido",
};

const ACTION_LABELS: Partial<Record<QuoteRequestStatus, string>> = {
  IN_REVIEW: "Iniciar análise",
  PROPOSAL_SENT: "Proposta enviada",
  WON: "Marcar ganho",
  LOST: "Perder",
};

/** O domínio define a ordem das colunas e as transições permitidas. */
export const CRM_COLUMNS: readonly ColumnDefinition[] = Object.values(QuoteRequestStatus)
  .filter((status) => status !== QuoteRequestStatus.EVENT_SCHEDULED)
  .map((status) => ({
    status,
    label: COLUMN_LABELS[status],
    highlight: status === QuoteRequestStatus.PROPOSAL_SENT,
    next: QUOTE_STATUS_TRANSITIONS[status].map((target) => ({
      status: target,
      label: status === QuoteRequestStatus.PROPOSAL_SENT && target === QuoteRequestStatus.IN_REVIEW
        ? "Retornar à análise"
        : ACTION_LABELS[target] ?? COLUMN_LABELS[target],
    })),
  }));

export function crmStatusTone(status: QuoteRequestStatus): BadgeTone {
  if (status === QuoteRequestStatus.LOST) return "muted";
  return status === QuoteRequestStatus.PROPOSAL_SENT || isWonQuoteStatus(status) ? "primary" : "soft";
}
