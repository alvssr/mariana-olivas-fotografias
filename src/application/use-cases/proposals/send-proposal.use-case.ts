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

import type { HasherPort } from "@/application/ports/hasher.port";
import { generateProposalPin } from "./proposal-access";

export interface SendProposalDeps {
  hasher: HasherPort;
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  now?: () => Date;
}

export class SendProposalUseCase {
  constructor(private readonly deps: SendProposalDeps) {}

  async execute(rawInput: unknown): Promise<SendProposalOutput> {
    const { proposalId, issuePin } = sendProposalInputSchema.parse(rawInput);
    const { proposal, pin } = await this.deps.unitOfWork.run(async (tx) => {
      const proposal = await tx.proposals.findByIdForUpdate(proposalId);
      if (!proposal) throw new NotFoundError("Proposta");
      if (issuePin || proposal.status === ProposalStatus.SENT) {
        if (proposal.status === ProposalStatus.CANCELLED) throw new NotFoundError("Proposta");
        if (proposal.pinHash && !issuePin) return { proposal, pin: null };
        if (proposal.status === ProposalStatus.DRAFT) {
          const pin = generateProposalPin();
          proposal.setPinHash(await this.deps.hasher.hash(pin));
          await tx.proposals.save(proposal);
          return { proposal, pin };
        }
        const pin = generateProposalPin();
        proposal.setPinHash(await this.deps.hasher.hash(pin));
        await tx.proposals.save(proposal);
        return { proposal, pin };
      }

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
      const pin = generateProposalPin();
      proposal.setPinHash(await this.deps.hasher.hash(pin));
      await tx.proposals.save(proposal);
      return { proposal, pin };
    });

    this.deps.logger.info("proposal.sent", sanitizeLogContext({ proposalId }));
    return sendProposalOutputSchema.parse({
      id: proposal.id,
      pin,
      status: proposal.status,
      sentAt: proposal.sentAt?.toISOString() ?? null,
    });
  }
}
