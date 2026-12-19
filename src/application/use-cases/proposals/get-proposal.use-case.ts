import { ProposalStatus } from "@/domain/enums/proposal-status";
import {
  getProposalInputSchema,
  getProposalOutputSchema,
  type GetProposalOutput,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { toProposalItemOutput } from "./proposal-mappers";

import { authorizeProposalClient, type ProposalAccessDeps } from "./proposal-access";

export interface GetProposalDeps extends ProposalAccessDeps {
  unitOfWork: UnitOfWorkPort;
}

/**
 * Expõe a proposta comercial pelo identificador opaco ou código público
 * recebido pelo cliente. Retorna apenas dados contratuais e o contexto do
 * evento, omitindo contatos pessoais (minimização de dados — LGPD, Art. 6º, III).
 */
export class GetProposalUseCase {
  constructor(private readonly deps: GetProposalDeps) {}

  async execute(rawInput: unknown, access: { admin?: boolean; pin?: string } = {}): Promise<GetProposalOutput> {
    const input = getProposalInputSchema.parse(rawInput);

    const result = await this.deps.unitOfWork.run(async (tx) => {
      const proposal =
        (await tx.proposals.findById(input.id)) ??
        (await tx.proposals.findByPublicCode(input.id.trim().toUpperCase()));
      if (!proposal) {
        throw new NotFoundError("Proposta");
      }

      if (!access.admin) await authorizeProposalClient(proposal, access.pin, this.deps);
      const quote = await tx.quoteRequests.findById(proposal.quoteRequestId);

      return {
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
        acceptedAt: proposal.acceptedAt?.toISOString() ?? null,
        expired:
          proposal.isExpired || proposal.status === ProposalStatus.EXPIRED,
        counterProposalMessage: proposal.counterProposalMessage,
        counterProposedAt: proposal.counterProposedAt?.toISOString() ?? null,
        event: quote
          ? {
              type: quote.eventType,
              date: quote.eventDate.toISOString(),
              location: quote.location,
              notes: quote.message.trim() ? quote.message.trim() : null,
            }
          : null,
      };
    });

    return getProposalOutputSchema.parse(result);
  }
}
