/**
 * Regras puras de preparação de proposta comercial no CRM.
 *
 * Responsabilidades: estado do formulário, adaptação das regras do plano,
 * itens/payload, pré-preenchimento e decisões de fluxo do Kanban.
 * Formatação monetária/duração e compartilhamento ficam nos módulos dedicados
 * `proposal-format.ts` e `proposal-sharing.ts`, reexportados aqui para manter
 * o contrato público existente.
 *
 * Invariante de fluxo: mover um lead para `PROPOSAL_SENT` sem proposta ou com
 * rascunho deve abrir o modal de preparação; a transição real só acontece após
 * o envio confirmado pelo servidor.
 */

import type { AdminQuoteRequest } from "@/application/dtos/admin";
import { centsSchema } from "@/application/dtos/common";
import {
  proposalServiceDetailsSchema,
  type AdminProposal,
  type ProposalItemInput,
} from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { isProposalDeadlineReached, type ProposalServiceDetails } from "@/domain/entities/proposal";
import { InvalidMoneyError } from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";
import {
  evaluateProposalAmounts,
  isProposalPlanQuantity,
  PROPOSAL_PLAN_LIMITS,
  type ProposalAmountIssue,
} from "@/domain/value-objects/proposal-plan";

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
  serviceDetails: ProposalServiceDetails;
  baseValueCents: number;
  extraPhotoPriceCents: number;
  discountCents: number;
  travelFeeCents: number;
  additionalFeeCents: number;
  extraHourPriceCents: number | null;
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

const LEGACY_TRAVEL_FEE_DESCRIPTION = "Deslocamento e adicionais";
const TRAVEL_FEE_DESCRIPTION = "Taxa de deslocamento";
const ADDITIONAL_FEE_DESCRIPTION = "Outros adicionais";
export const PROPOSAL_DEADLINE_DAYS = 15;
export const PROPOSAL_EXPIRATION_DAYS = 14;
export const DEFAULT_PAYMENT_CONDITION = "Pix";
export const PROPOSAL_TITLE_PREFIX = "Ensaio";

const PACKAGE_PREFIX = "Pacote";
const DAY_IN_MS = 86_400_000;
const DATE_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

type ProposalPrepAmounts = Pick<
  ProposalPrepValues,
  "baseValueCents" | "travelFeeCents" | "discountCents" | "depositCents"
> & Partial<Pick<ProposalPrepValues, "additionalFeeCents">>;

const AMOUNT_MESSAGES: Record<ProposalAmountIssue, string> = {
  negativeDiscount: "O desconto não pode ser negativo.",
  discountWithoutItems: "O desconto exige itens na proposta.",
  discountAboveSubtotal: "O desconto não pode exceder o valor base com adicionais.",
  inconsistentTotal: "O total deve corresponder ao subtotal menos o desconto.",
  nonPositiveTotal: "O total da proposta deve ser positivo.",
  negativeDeposit: "O sinal não pode ser negativo.",
  depositAboveTotal: "O sinal não pode exceder o total da proposta.",
};

function evaluatePrepAmounts(values: ProposalPrepAmounts) {
  try {
    return evaluateProposalAmounts(
      [
        Money.fromCents(Math.max(0, values.baseValueCents)),
        Money.fromCents(Math.max(0, values.travelFeeCents)),
        Money.fromCents(Math.max(0, values.additionalFeeCents ?? 0)),
      ],
      Money.fromCents(values.discountCents),
      Money.fromCents(values.depositCents),
    );
  } catch (error) {
    if (error instanceof InvalidMoneyError) return null;
    throw error;
  }
}

/** Calcula subtotal, total e saldo restante em centavos inteiros. */
export function calculateProposalTotals(values: ProposalPrepAmounts): ProposalTotals {
  const plan = evaluatePrepAmounts(values);
  return {
    subtotalCents: plan?.subtotal.toCents() ?? 0,
    totalCents: plan?.total.toCents() ?? 0,
    remainingCents: plan?.remaining.toCents() ?? 0,
  };
}

/** Converte o formulário nos itens comerciais persistidos na proposta. */
export function buildProposalItems(
  values: ProposalPrepValues,
): ProposalItemInput[] {
  const items: ProposalItemInput[] = [];
  if (values.baseValueCents > 0) {
    items.push({
      description: `${PACKAGE_PREFIX} — ${values.title.trim() || "Serviço fotográfico"}`.slice(0, 200),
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
  if (values.additionalFeeCents > 0) {
    items.push({
      description: ADDITIONAL_FEE_DESCRIPTION,
      quantity: 1,
      unitPriceCents: values.additionalFeeCents,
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
  if (!Number.isSafeInteger(values.baseValueCents) || values.baseValueCents <= 0) {
    errors.push("Informe um valor base maior que zero.");
  }
  if (!Number.isSafeInteger(values.travelFeeCents) || values.travelFeeCents < 0 ||
      !Number.isSafeInteger(values.extraPhotoPriceCents) || values.extraPhotoPriceCents < 0) {
    errors.push("Informe valores válidos para deslocamento e foto extra.");
  }
  if (!centsSchema.safeParse(values.additionalFeeCents).success) {
    errors.push("Informe um valor válido para outros adicionais.");
  }
  if (!centsSchema.nullable().safeParse(values.extraHourPriceCents).success) {
    errors.push("Informe um valor válido para a hora extra.");
  }
  const details = proposalServiceDetailsSchema.safeParse(values.serviceDetails);
  if (!details.success) errors.push(...details.error.issues.map((issue) => issue.message));
  const plan = evaluatePrepAmounts(values);
  if (plan) errors.push(...plan.issues.map((issue) => AMOUNT_MESSAGES[issue]));
  else errors.push("Informe valores monetários válidos em centavos.");
  const expiration = fromDateInputToIso(values.expiresAt);
  if (!expiration) {
    errors.push("Informe uma data de validade válida.");
  } else if (isProposalDeadlineReached(new Date(expiration), new Date())) {
    errors.push("A validade deve ser uma data futura.");
  }
  if (
    !isProposalPlanQuantity(values.deadlineDays, "deadlineDays") ||
    !isProposalPlanQuantity(values.durationMinutes, "durationMinutes") ||
    !isProposalPlanQuantity(values.includedPhotos, "includedPhotos")
  ) {
    errors.push(
      `Use inteiros de zero até ${PROPOSAL_PLAN_LIMITS.deadlineDays} dias, ` +
      `${PROPOSAL_PLAN_LIMITS.durationMinutes} minutos e ${PROPOSAL_PLAN_LIMITS.includedPhotos} fotos.`,
    );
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
  if (proposal.items.length > 0) {
    const fees = proposal.items.filter((item) =>
      item.description === TRAVEL_FEE_DESCRIPTION ||
      item.description === LEGACY_TRAVEL_FEE_DESCRIPTION ||
      item.description === ADDITIONAL_FEE_DESCRIPTION,
    );
    return Math.max(0, proposal.subtotalCents - fees.reduce((sum, item) => sum + item.subtotalCents, 0));
  }
  return Math.max(0, proposal.totalCents + proposal.discountCents);
}

function deriveTravelFeeCents(proposal: AdminProposal | null | undefined): number {
  if (!proposal) return 0;
  if (proposal.travelFeeCents > 0) return proposal.travelFeeCents;
  return (
    proposal.items.find((item) =>
      item.description === TRAVEL_FEE_DESCRIPTION || item.description === LEGACY_TRAVEL_FEE_DESCRIPTION,
    )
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
      `${PROPOSAL_TITLE_PREFIX} ${quote.eventType} — ${quote.clientName}`.slice(0, 200),
    serviceType: proposal?.serviceType || quote.eventType,
    durationMinutes: proposal?.durationMinutes ?? 0,
    includedPhotos: proposal?.includedPhotos ?? 0,
    deadlineDays: proposal?.deadlineDays ?? 0,
    scopeNotes: proposal?.scopeNotes ?? "",
    serviceDetails: proposal?.serviceDetails ?? {
      eventLocation: quote.location,
      eventTime: quote.eventTime ?? null,
      introduction: "Olá! Que alegria fazer parte desse momento. Preparamos esta proposta com carinho para contar a sua história em fotografias. Conte com a gente para tirar qualquer dúvida!",
      includedScope: "",
      excludedScope: "",
      previewBusinessDays: null,
      // O prazo legado não especificava dias úteis; só muda quando for preenchido.
      finalDeliveryBusinessDays: proposal?.deadlineDays ? null : PROPOSAL_DEADLINE_DAYS,
      includesRaw: false,
      balanceTerms: proposal?.paymentTerms || "Saldo até a data do ensaio ou evento.",
      reschedulingTerms: "Em caso de chuva ou condições inadequadas para um ensaio externo, combinaremos uma nova data conforme a disponibilidade. Outros pedidos de remarcação devem ser comunicados com antecedência.",
      usageTerms: "As imagens são licenciadas para uso pessoal. A publicação no portfólio ou nas redes do estúdio depende de autorização expressa do cliente.",
    },
    baseValueCents: deriveBaseValueCents(proposal),
    extraPhotoPriceCents: proposal?.extraPhotoPriceCents ?? 0,
    discountCents: proposal?.discountCents ?? 0,
    travelFeeCents: deriveTravelFeeCents(proposal),
    additionalFeeCents: proposal?.items.find((item) => item.description === ADDITIONAL_FEE_DESCRIPTION)?.subtotalCents ?? 0,
    extraHourPriceCents: proposal?.extraHourPriceCents ?? null,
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
    serviceDetails: values.serviceDetails,
    extraHourPriceCents: values.extraHourPriceCents,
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
