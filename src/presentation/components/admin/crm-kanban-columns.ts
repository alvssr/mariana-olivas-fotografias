import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import type { BadgeTone } from "../ui/badge";

export interface ColumnTransition {
  status: QuoteRequestStatus;
  label: string;
}

export interface ColumnDefinition {
  status: QuoteRequestStatus;
  label: string;
  next: ColumnTransition[];
  highlight?: boolean;
}

/**
 * Colunas do funil de orçamentos na ordem exibida no Kanban.
 * As transições são fechadas (ADR-0009): cada coluna lista apenas os próximos
 * estados permitidos, e `PROPOSAL_SENT` destaca a etapa de proposta enviada.
 */
export const CRM_COLUMNS: readonly ColumnDefinition[] = [
  {
    status: QuoteRequestStatus.NEW,
    label: "Novo Orçamento",
    next: [
      { status: QuoteRequestStatus.IN_REVIEW, label: "Iniciar análise" },
      { status: QuoteRequestStatus.LOST, label: "Perder" },
    ],
  },
  {
    status: QuoteRequestStatus.IN_REVIEW,
    label: "Em Análise",
    next: [
      { status: QuoteRequestStatus.PROPOSAL_SENT, label: "Proposta enviada" },
      { status: QuoteRequestStatus.LOST, label: "Perder" },
    ],
  },
  {
    status: QuoteRequestStatus.PROPOSAL_SENT,
    label: "Proposta Enviada",
    next: [
      { status: QuoteRequestStatus.WON, label: "Marcar ganho" },
      { status: QuoteRequestStatus.LOST, label: "Perder" },
    ],
    highlight: true,
  },
  {
    status: QuoteRequestStatus.WON,
    label: "Ganho",
    next: [],
  },
  {
    status: QuoteRequestStatus.LOST,
    label: "Perdido",
    next: [],
  },
];

export const CRM_STATUS_TONE: Record<QuoteRequestStatus, BadgeTone> = {
  [QuoteRequestStatus.NEW]: "soft",
  [QuoteRequestStatus.IN_REVIEW]: "soft",
  [QuoteRequestStatus.PROPOSAL_SENT]: "primary",
  [QuoteRequestStatus.WON]: "primary",
  [QuoteRequestStatus.LOST]: "muted",
};
