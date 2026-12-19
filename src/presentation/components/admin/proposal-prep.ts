import type { AdminQuoteRequest } from "@/application/dtos/admin";
import type {
  AdminProposal,
  ProposalItemInput,
} from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";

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
const PACKAGE_PREFIX = "Pacote";

export function calculateProposalTotals(
  values: Pick<
    ProposalPrepValues,
    "baseValueCents" | "travelFeeCents" | "discountCents" | "depositCents"
  >,
): ProposalTotals {
  const subtotalCents = Math.max(0, values.baseValueCents) +
    Math.max(0, values.travelFeeCents);
  const totalCents = Math.max(0, subtotalCents - Math.max(0, values.discountCents));
  const remainingCents = Math.max(0, totalCents - Math.max(0, values.depositCents));
  return { subtotalCents, totalCents, remainingCents };
}

export function buildProposalItems(values: ProposalPrepValues): ProposalItemInput[] {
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
  if (values.deadlineDays < 0 || values.durationMinutes < 0 || values.includedPhotos < 0) {
    errors.push("Prazos, duração e quantidade de fotos não podem ser negativos.");
  }
  return errors;
}

/** Converte texto digitado em reais (ex.: "1.500,50") para centavos inteiros. */
export function parseCurrencyToCents(raw: string): number {
  const cleaned = raw.replace(/[^\d,.-]/g, "").trim();
  if (!cleaned) return 0;
  if (cleaned.includes(",")) {
    const [integerPart = "0", decimalPart = ""] = cleaned.replace(/\./g, "").split(",");
    const decimals = decimalPart.replace(/\D/g, "").padEnd(2, "0").slice(0, 2);
    const intValue = Number(integerPart.replace(/\D/g, "") || "0");
    return Math.round(intValue * 100 + Number(decimals || "0"));
  }
  const parts = cleaned.split(".");
  if (parts.length > 1 && parts[parts.length - 1]!.length <= 2) {
    return Math.round(Number(cleaned) * 100);
  }
  return Math.round(Number(cleaned.replace(/\./g, "")) * 100);
}

/** Formata centavos para o campo de entrada em reais, sem símbolo. */
export function formatCentsForInput(cents: number): string {
  return (Math.max(0, Math.round(cents)) / 100).toFixed(2).replace(".", ",");
}

export function formatCents(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

export function toDateInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

export function fromDateInputToIso(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const parsed = new Date(`${value}T23:59:59.000Z`);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString();
}

export function defaultExpirationDate(now: Date = new Date()): string {
  const date = new Date(now.getTime() + 14 * 86_400_000);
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
  return proposal.items.find((item) => item.description === TRAVEL_FEE_DESCRIPTION)
    ?.subtotalCents ?? 0;
}

export function proposalPrepValuesFrom(
  quote: AdminQuoteRequest,
  proposal: AdminProposal | null | undefined,
  now: Date = new Date(),
): ProposalPrepValues {
  return {
    title: proposal?.title ?? `Ensaio ${quote.eventType} — ${quote.clientName}`,
    serviceType: proposal?.serviceType || quote.eventType,
    durationMinutes: proposal?.durationMinutes ?? 0,
    includedPhotos: proposal?.includedPhotos ?? 0,
    deadlineDays: proposal?.deadlineDays ?? 15,
    scopeNotes: proposal?.scopeNotes || quote.message,
    baseValueCents: deriveBaseValueCents(proposal),
    extraPhotoPriceCents: proposal?.extraPhotoPriceCents ?? 0,
    discountCents: proposal?.discountCents ?? 0,
    travelFeeCents: deriveTravelFeeCents(proposal),
    paymentCondition: proposal?.paymentCondition || "Pix",
    paymentTerms: proposal?.paymentTerms ?? "",
    depositCents: proposal?.depositCents ?? 0,
    expiresAt: proposal ? toDateInputValue(proposal.expiresAt) : defaultExpirationDate(now),
  };
}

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

export function buildProposalPublicPath(publicCode: string): string {
  return `/proposta?codigo=${encodeURIComponent(publicCode)}`;
}

export function buildProposalPublicUrl(publicCode: string, origin: string): string {
  return `${origin.replace(/\/+$/, "")}${buildProposalPublicPath(publicCode)}`;
}

export function buildProposalShareMessage(input: {
  clientName: string;
  publicCode: string;
  link: string;
  pin: string;
}): string {
  return [
    `Olá, ${input.clientName}! Sua proposta comercial da Mariana Olivas Fotografias está pronta.`,
    "",
    `Código da proposta: ${input.publicCode}`,
    `Link de acompanhamento: ${input.link}`,
    `PIN de acesso: ${input.pin}`,
    "",
    "Acesse o link, informe o PIN e poderá aprovar, solicitar ajustes ou recusar a proposta.",
  ].join("\n");
}

export function buildProposalWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, "");
  const withCountry =
    digits.length >= 12 && digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}

export function buildProposalMailtoUrl(
  email: string,
  subject: string,
  message: string,
): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}

export function cardProposalCtaLabel(hasProposal: boolean): string {
  return hasProposal ? "Editar / Enviar proposta" : "Preparar proposta";
}

export function isProposalPrepColumn(status: QuoteRequestStatus): boolean {
  return (
    status === QuoteRequestStatus.NEW ||
    status === QuoteRequestStatus.IN_REVIEW ||
    status === QuoteRequestStatus.PROPOSAL_SENT
  );
}

/**
 * Mover um lead para "Proposta Enviada" sem proposta (ou com rascunho)
 * deve abrir o modal de preparação em vez de deixar o pipeline em R$ 0,00.
 */
export function shouldOpenProposalModalOnMove(
  targetStatus: QuoteRequestStatus,
  proposalStatus: ProposalStatus | null,
): boolean {
  if (targetStatus !== QuoteRequestStatus.PROPOSAL_SENT) return false;
  return proposalStatus === null || proposalStatus === ProposalStatus.DRAFT;
}
