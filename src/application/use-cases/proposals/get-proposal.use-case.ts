import { ProposalStatus } from "@/domain/enums/proposal-status";
import {
  getProposalInputSchema,
  getProposalOutputSchema,
  type GetProposalOutput,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";

export interface GetProposalDeps {
  unitOfWork: UnitOfWorkPort;
}

/**
 * Expõe a proposta comercial pelo identificador opaco recebido pelo cliente.
 * Retorna apenas dados contratuais e o contexto do evento, omitindo contatos
 * pessoais (minimização de dados — LGPD, Art. 6º, III).
 */
export class GetProposalUseCase {
  constructor(private readonly deps: GetProposalDeps) {}

  async execute(rawInput: unknown): Promise<GetProposalOutput> {
    const input = getProposalInputSchema.parse(rawInput);

    const result = await this.deps.unitOfWork.run(async (tx) => {
      const proposal = await tx.proposals.findById(input.id);
      if (!proposal) {
        throw new NotFoundError("Proposta");
      }

      const quote = await tx.quoteRequests.findById(proposal.quoteRequestId);

      return {
        id: proposal.id,
        quoteRequestId: proposal.quoteRequestId,
        title: proposal.title,
        status: proposal.status,
        totalCents: proposal.total.toCents(),
        depositCents: proposal.depositAmount.toCents(),
        expiresAt: proposal.expiresAt.toISOString(),
        createdAt: proposal.createdAt.toISOString(),
        acceptedAt: proposal.acceptedAt?.toISOString() ?? null,
        expired:
          proposal.isExpired || proposal.status === ProposalStatus.EXPIRED,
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
