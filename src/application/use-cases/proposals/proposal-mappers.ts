import {
  adminProposalSchema,
  createProposalOutputSchema,
  getProposalOutputSchema,
  proposalItemOutputSchema,
  type AdminProposal,
  type CreateProposalOutput,
  type GetProposalOutput,
  type ProposalItemOutput,
} from "@/application/dtos/proposals";
import type { Proposal, ProposalItem } from "@/domain/entities/proposal";
import type { QuoteRequest } from "@/domain/entities/quote-request";

/** Converte um item da proposta para o formato contratual de saída. */
export function toProposalItemOutput(item: ProposalItem): ProposalItemOutput {
  return proposalItemOutputSchema.parse({
    description: item.description,
    quantity: item.quantity,
    unitPriceCents: item.unitPrice.toCents(),
    subtotalCents: item.subtotal.toCents(),
  });
}

/** Campos contratuais e financeiros compartilhados pelos DTOs de proposta. */
function toProposalContractFields(proposal: Proposal) {
  return {
    id: proposal.id,
    publicCode: proposal.publicCode,
    title: proposal.title,
    status: proposal.status,
    items: proposal.items.map(toProposalItemOutput),
    subtotalCents: proposal.subtotal.toCents(),
    discountCents: proposal.discount.toCents(),
    totalCents: proposal.total.toCents(),
    depositCents: proposal.depositAmount.toCents(),
    paymentTerms: proposal.paymentTerms,
    deadlineDays: proposal.deadlineDays,
    serviceType: proposal.serviceType,
    durationMinutes: proposal.durationMinutes,
    includedPhotos: proposal.includedPhotos,
    extraPhotoPriceCents: proposal.extraPhotoPrice.toCents(),
    travelFeeCents: proposal.travelFee.toCents(),
    scopeNotes: proposal.scopeNotes,
    serviceDetails: proposal.serviceDetails,
    extraHourPriceCents: proposal.extraHourPrice?.toCents() ?? null,
    paymentCondition: proposal.paymentCondition,
    expiresAt: proposal.expiresAt.toISOString(),
    createdAt: proposal.createdAt.toISOString(),
  };
}

/** DTO de criação administrativa; o PIN em claro só é exposto na emissão. */
export function toCreateProposalOutput(
  proposal: Proposal,
  pin: string | null = null,
): CreateProposalOutput {
  return createProposalOutputSchema.parse({
    ...toProposalContractFields(proposal),
    quoteRequestId: proposal.quoteRequestId,
    pin,
  });
}

/** DTO administrativo do CRM, com marcos de negociação e contraproposta. */
export function toAdminProposal(proposal: Proposal): AdminProposal {
  return adminProposalSchema.parse({
    ...toProposalContractFields(proposal),
    quoteRequestId: proposal.quoteRequestId,
    sentAt: proposal.sentAt?.toISOString() ?? null,
    acceptedAt: proposal.acceptedAt?.toISOString() ?? null,
    declinedAt: proposal.declinedAt?.toISOString() ?? null,
    counterProposalMessage: proposal.counterProposalMessage,
    counterProposedAt: proposal.counterProposedAt?.toISOString() ?? null,
  });
}

/**
 * DTO público da proposta, com contexto do evento e sem contatos pessoais
 * (minimização de dados — LGPD, Art. 6º, III).
 */
export function toGetProposalOutput(
  proposal: Proposal,
  quote: QuoteRequest | null,
  now: Date,
): GetProposalOutput {
  return getProposalOutputSchema.parse({
    ...toProposalContractFields(proposal),
    acceptedAt: proposal.acceptedAt?.toISOString() ?? null,
    expired: proposal.isExpired(now),
    counterProposalMessage: proposal.counterProposalMessage,
    counterProposedAt: proposal.counterProposedAt?.toISOString() ?? null,
    event: quote
      ? {
          type: quote.eventType,
          date: quote.eventDate.toISOString(),
          location: proposal.serviceDetails?.eventLocation ?? quote.location,
          notes: null,
        }
      : null,
  });
}
