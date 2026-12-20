/**
 * Regras puras de preparação de proposta comercial no CRM.
 *
 * Responsabilidades: estado do formulário, cálculo de totais em centavos,
 * itens/payload, validação, pré-preenchimento e decisões de fluxo do Kanban.
 * Formatação monetária/duração e compartilhamento ficam nos módulos dedicados
 * `proposal-format.ts` e `proposal-sharing.ts`, reexportados aqui para manter
 * o contrato público existente.
 *
 * Invariante de fluxo: mover um lead para `PROPOSAL_SENT` sem proposta ou com
 * rascunho deve abrir o modal de preparação; a transição real só acontece após
 * o envio confirmado pelo servidor.
 */

import type { AdminQuoteRequest } from "@/application/dtos/admin";
import type {
  AdminProposal,
  ProposalItemInput,
} from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";

export {
  formatCents,
  formatCentsForInput,
  formatDurationMinutes,
  formatEventDate,
  parseCurrencyToCents,
} from "./proposal-format";
export {
  buildProposalPublicPath,
  buildProposalPublicUrl,
  buildProposalShareMessage,
  buildProposalWhatsAppUrl,
} from "./proposal-sharing";

/**
 * Estado do formulário de preparação/envio de proposta no CRM.
 * Valores monetários permanecem em centavos inteiros (Money Value Object)
 * durante toda a edição e só são formatados na borda de apresentação.
 */
export interface ProposalPrepValues {
  title: string;
  serviceType: string;
  durationMinutes: number;
  includedPhotos: number;
  deadlineDays: number;
  scopeNotes: string;
  baseValueCents: number;
  extraPhotoPriceCents: number;
  discountCents: number;
  travelFeeCents: number;
  paymentCondition: string;
  paymentTerms: string;
  depositCents: number;
  expiresAt: string;
}

export interface ProposalTotals {
  subtotalCents: number;
  totalCents: number;
  remainingCents: number;
}

export const TRAVEL_FEE_DESCRIPTION = "Deslocamento e adicionais";
export const PROPOSAL_DEADLINE_DAYS = 15;
export const PROPOSAL_EXPIRATION_DAYS = 14;
export const DEFAULT_PAYMENT_CONDITION = "Pix";
export const PROPOSAL_TITLE_PREFIX = "Ensaio";

const PACKAGE_PREFIX = "Pacote";
const DAY_IN_MS = 86_400_000;
const DATE_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Calcula subtotal, total e saldo restante em centavos inteiros. */
export function calculateProposalTotals(
  values: Pick<
    ProposalPrepValues,
    "baseValueCents" | "travelFeeCents" | "discountCents" | "depositCents"
  >,
): ProposalTotals {
  const subtotalCents =
    Math.max(0, values.baseValueCents) + Math.max(0, values.travelFeeCents);
  const totalCents = Math.max(
    0,
    subtotalCents - Math.max(0, values.discountCents),
  );
  const remainingCents = Math.max(
    0,
    totalCents - Math.max(0, values.depositCents),
  );
  return { subtotalCents, totalCents, remainingCents };
}

/** Converte o formulário nos itens comerciais persistidos na proposta. */
export function buildProposalItems(
  values: ProposalPrepValues,
): ProposalItemInput[] {
  const items: ProposalItemInput[] = [];
  if (values.baseValueCents > 0) {
    items.push({
      description: `${PACKAGE_PREFIX} — ${values.title.trim() || "Serviço fotográfico"}`,
      quantity: 1,
      unitPriceCents: values.baseValueCents,
    });
  }
  if (values.travelFeeCents > 0) {
    items.push({
      description: TRAVEL_FEE_DESCRIPTION,
      quantity: 1,
      unitPriceCents: values.travelFeeCents,
    });
  }
  return items;
}

/** Valida o formulário antes de salvar/enviar, retornando mensagens amigáveis. */
export function validateProposalPrep(values: ProposalPrepValues): string[] {
  const errors: string[] = [];
  if (values.title.trim().length < 2) {
    errors.push("Informe o título/pacote da proposta.");
  }
  if (!Number.isInteger(values.baseValueCents) || values.baseValueCents <= 0) {
    errors.push("Informe um valor base maior que zero.");
  }
  if (values.discountCents > values.baseValueCents + values.travelFeeCents) {
    errors.push("O desconto não pode exceder o valor base com adicionais.");
  }
  if (values.depositCents < 0) {
    errors.push("O sinal não pode ser negativo.");
  }
  const totals = calculateProposalTotals(values);
  if (totals.totalCents <= 0) {
    errors.push("O total da proposta deve ser positivo.");
  }
  if (values.depositCents > totals.totalCents) {
    errors.push("O sinal não pode exceder o total da proposta.");
  }
  const expiration = fromDateInputToIso(values.expiresAt);
  if (!expiration) {
    errors.push("Informe uma data de validade válida.");
  } else if (Date.parse(expiration) <= Date.now()) {
    errors.push("A validade deve ser uma data futura.");
  }
  if (
    values.deadlineDays < 0 ||
    values.durationMinutes < 0 ||
    values.includedPhotos < 0
  ) {
    errors.push("Prazos, duração e quantidade de fotos não podem ser negativos.");
  }
  return errors;
}

/** Converte data ISO em valor de `<input type="date">` (YYYY-MM-DD). */
export function toDateInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

/** Converte YYYY-MM-DD em ISO no fim do dia UTC; vazio quando inválido. */
export function fromDateInputToIso(value: string): string {
  if (!DATE_INPUT_PATTERN.test(value)) return "";
  const parsed = new Date(`${value}T23:59:59.000Z`);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString();
}

/** Sugere validade padrão futura (14 dias corridos a partir de `now`). */
export function defaultExpirationDate(now: Date = new Date()): string {
  const date = new Date(
    now.getTime() + PROPOSAL_EXPIRATION_DAYS * DAY_IN_MS,
  );
  return date.toISOString().slice(0, 10);
}

function deriveBaseValueCents(proposal: AdminProposal | null | undefined): number {
  if (!proposal) return 0;
  const packageItem = proposal.items.find((item) =>
    item.description.startsWith(PACKAGE_PREFIX),
  );
  if (packageItem) return packageItem.subtotalCents;
  const travelItem = proposal.items.find(
    (item) => item.description === TRAVEL_FEE_DESCRIPTION,
  );
  if (proposal.items.length > 0) {
    return Math.max(0, proposal.subtotalCents - (travelItem?.subtotalCents ?? 0));
  }
  return Math.max(0, proposal.totalCents + proposal.discountCents);
}

function deriveTravelFeeCents(proposal: AdminProposal | null | undefined): number {
  if (!proposal) return 0;
  if (proposal.travelFeeCents > 0) return proposal.travelFeeCents;
  return (
    proposal.items.find((item) => item.description === TRAVEL_FEE_DESCRIPTION)
      ?.subtotalCents ?? 0
  );
}

/** Pré-preenche o formulário com os dados do lead e da proposta existente. */
export function proposalPrepValuesFrom(
  quote: AdminQuoteRequest,
  proposal: AdminProposal | null | undefined,
  now: Date = new Date(),
): ProposalPrepValues {
  return {
    title:
      proposal?.title ??
      `${PROPOSAL_TITLE_PREFIX} ${quote.eventType} — ${quote.clientName}`,
    serviceType: proposal?.serviceType || quote.eventType,
    durationMinutes: proposal?.durationMinutes ?? 0,
    includedPhotos: proposal?.includedPhotos ?? 0,
    deadlineDays: proposal?.deadlineDays ?? PROPOSAL_DEADLINE_DAYS,
    scopeNotes: proposal?.scopeNotes || quote.message,
    baseValueCents: deriveBaseValueCents(proposal),
    extraPhotoPriceCents: proposal?.extraPhotoPriceCents ?? 0,
    discountCents: proposal?.discountCents ?? 0,
    travelFeeCents: deriveTravelFeeCents(proposal),
    paymentCondition: proposal?.paymentCondition || DEFAULT_PAYMENT_CONDITION,
    paymentTerms: proposal?.paymentTerms ?? "",
    depositCents: proposal?.depositCents ?? 0,
    expiresAt: proposal
      ? toDateInputValue(proposal.expiresAt)
      : defaultExpirationDate(now),
  };
}

/** Monta o payload de criação/atualização da proposta a partir do formulário. */
export function buildProposalPayload(values: ProposalPrepValues) {
  return {
    title: values.title.trim(),
    items: buildProposalItems(values),
    discountCents: values.discountCents,
    depositCents: values.depositCents,
    paymentTerms: values.paymentTerms.trim(),
    deadlineDays: values.deadlineDays,
    serviceType: values.serviceType.trim(),
    durationMinutes: values.durationMinutes,
    includedPhotos: values.includedPhotos,
    extraPhotoPriceCents: values.extraPhotoPriceCents,
    travelFeeCents: values.travelFeeCents,
    scopeNotes: values.scopeNotes.trim(),
    paymentCondition: values.paymentCondition.trim(),
    expiresAt: fromDateInputToIso(values.expiresAt),
  };
}

export type ProposalPayload = ReturnType<typeof buildProposalPayload>;

/** Rótulo do CTA do card conforme já exista proposta vinculada ao lead. */
export function cardProposalCtaLabel(hasProposal: boolean): string {
  return hasProposal ? "Editar / Enviar proposta" : "Preparar proposta";
}

/** Indica as colunas em que o preparo/edição da proposta está disponível. */
export function isProposalPrepColumn(status: QuoteRequestStatus): boolean {
  return (
    status === QuoteRequestStatus.NEW ||
    status === QuoteRequestStatus.IN_REVIEW ||
    status === QuoteRequestStatus.PROPOSAL_SENT
  );
}

/**
 * Mover um lead para `PROPOSAL_SENT` sem proposta (ou com rascunho) deve abrir
 * o modal de preparação em vez de mover o card para uma proposta sem valores.
 */
export function shouldOpenProposalModalOnMove(
  targetStatus: QuoteRequestStatus,
  proposalStatus: ProposalStatus | null,
): boolean {
  if (targetStatus !== QuoteRequestStatus.PROPOSAL_SENT) return false;
  return proposalStatus === null || proposalStatus === ProposalStatus.DRAFT;
}
