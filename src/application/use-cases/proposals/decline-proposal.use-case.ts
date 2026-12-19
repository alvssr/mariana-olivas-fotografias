import {
  declineProposalInputSchema,
  declineProposalOutputSchema,
  type DeclineProposalOutput,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import type { QuoteRequest } from "@/domain/entities/quote-request";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";

import {
  authorizeProposalClient,
  PROPOSAL_DEPOSIT_RESERVATION,
  type ProposalAccessDeps,
} from "./proposal-access";
import { CheckoutPendingError } from "@/application/errors/application-error";

export interface DeclineProposalDeps extends ProposalAccessDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  now?: () => Date;
}

function markLeadLost(quote: QuoteRequest): void {
  if (quote.status === QuoteRequestStatus.WON || quote.status === QuoteRequestStatus.LOST) {
    return;
  }
  if (quote.status === QuoteRequestStatus.NEW) {
    quote.updateStatus(QuoteRequestStatus.IN_REVIEW);
  }
  if (quote.status === QuoteRequestStatus.IN_REVIEW) {
    quote.updateStatus(QuoteRequestStatus.PROPOSAL_SENT);
  }
  quote.updateStatus(QuoteRequestStatus.LOST);
}

/** Cliente recusa a proposta pelo link público; o CRM reflete a perda. */
export class DeclineProposalUseCase {
  constructor(private readonly deps: DeclineProposalDeps) {}

  async execute(rawInput: unknown, pin?: string): Promise<DeclineProposalOutput> {
    const input = declineProposalInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();

    const proposal = await this.deps.unitOfWork.run(async (tx) => {
      const found = await authorizeProposalClient(
        await tx.proposals.findByIdForUpdate(input.proposalId),
        pin,
        this.deps,
      );
      if (await tx.idempotency.get(PROPOSAL_DEPOSIT_RESERVATION, found.id)) {
        throw new CheckoutPendingError();
      }
      if (found.status === ProposalStatus.DECLINED) return found;

      const quote = await tx.quoteRequests.findById(found.quoteRequestId);
      if (!quote) throw new NotFoundError("Solicitação de orçamento");

      found.decline(now);
      markLeadLost(quote);
      await tx.quoteRequests.save(quote);
      await tx.proposals.save(found);
      return found;
    });

    this.deps.logger.info(
      "proposal.declined",
      sanitizeLogContext({ proposalId: proposal.id }),
    );

    return declineProposalOutputSchema.parse({
      proposalId: proposal.id,
      status: proposal.status,
      declinedAt: (proposal.declinedAt ?? now).toISOString(),
    });
  }
}
