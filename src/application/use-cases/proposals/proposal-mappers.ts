import {
  adminProposalSchema,
  createProposalOutputSchema,
  proposalItemOutputSchema,
  type AdminProposal,
  type CreateProposalOutput,
  type ProposalItemOutput,
} from "@/application/dtos/proposals";
import type { Proposal, ProposalItem } from "@/domain/entities/proposal";

export function toProposalItemOutput(item: ProposalItem): ProposalItemOutput {
  return proposalItemOutputSchema.parse({
    description: item.description,
    quantity: item.quantity,
    unitPriceCents: item.unitPrice.toCents(),
    subtotalCents: item.subtotal.toCents(),
  });
}

export function toCreateProposalOutput(
  proposal: Proposal,
  pin: string | null = null,
): CreateProposalOutput {
  return createProposalOutputSchema.parse({
    id: proposal.id,
    quoteRequestId: proposal.quoteRequestId,
    publicCode: proposal.publicCode,
    pin,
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
    paymentCondition: proposal.paymentCondition,
    expiresAt: proposal.expiresAt.toISOString(),
    createdAt: proposal.createdAt.toISOString(),
  });
}

export function toAdminProposal(proposal: Proposal): AdminProposal {
  return adminProposalSchema.parse({
    id: proposal.id,
    quoteRequestId: proposal.quoteRequestId,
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
    paymentCondition: proposal.paymentCondition,
    expiresAt: proposal.expiresAt.toISOString(),
    createdAt: proposal.createdAt.toISOString(),
    sentAt: proposal.sentAt?.toISOString() ?? null,
    acceptedAt: proposal.acceptedAt?.toISOString() ?? null,
    declinedAt: proposal.declinedAt?.toISOString() ?? null,
    counterProposalMessage: proposal.counterProposalMessage,
    counterProposedAt: proposal.counterProposedAt?.toISOString() ?? null,
  });
}
