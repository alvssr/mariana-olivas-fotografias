import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import {
  sendProposalInputSchema,
  sendProposalOutputSchema,
  type SendProposalOutput,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";

export interface SendProposalDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  now?: () => Date;
}

export class SendProposalUseCase {
  constructor(private readonly deps: SendProposalDeps) {}

  async execute(rawInput: unknown): Promise<SendProposalOutput> {
    const { proposalId } = sendProposalInputSchema.parse(rawInput);
    const proposal = await this.deps.unitOfWork.run(async (tx) => {
      const proposal = await tx.proposals.findByIdForUpdate(proposalId);
      if (!proposal) throw new NotFoundError("Proposta");
      if (proposal.status === ProposalStatus.SENT) return proposal;

      const quote = await tx.quoteRequests.findById(proposal.quoteRequestId);
      if (!quote) throw new NotFoundError("Solicitação de orçamento");

      proposal.send(this.deps.now?.());
      if (quote.status !== QuoteRequestStatus.PROPOSAL_SENT) {
        if (quote.status === QuoteRequestStatus.NEW) {
          quote.updateStatus(QuoteRequestStatus.IN_REVIEW);
        }
        quote.updateStatus(QuoteRequestStatus.PROPOSAL_SENT);
        await tx.quoteRequests.save(quote);
      }
      await tx.proposals.save(proposal);
      return proposal;
    });

    this.deps.logger.info("proposal.sent", sanitizeLogContext({ proposalId }));
    return sendProposalOutputSchema.parse({
      id: proposal.id,
      status: proposal.status,
      sentAt: proposal.sentAt?.toISOString() ?? null,
    });
  }
}
