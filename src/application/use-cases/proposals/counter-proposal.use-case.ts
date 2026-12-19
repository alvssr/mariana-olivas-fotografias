import {
  counterProposalInputSchema,
  counterProposalOutputSchema,
  type CounterProposalOutput,
} from "@/application/dtos/proposals";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { CheckoutPendingError, NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";

import { authorizeProposalClient, PROPOSAL_DEPOSIT_RESERVATION, type ProposalAccessDeps } from "./proposal-access";

export interface CounterProposalDeps extends ProposalAccessDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  now?: () => Date;
}

/** Cliente pede ajuste na proposta pública; a mensagem fica visível no CRM. */
export class CounterProposalUseCase {
  constructor(private readonly deps: CounterProposalDeps) {}

  async execute(rawInput: unknown, pin?: string): Promise<CounterProposalOutput> {
    const input = counterProposalInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();

    const proposal = await this.deps.unitOfWork.run(async (tx) => {
      const byCode = await tx.proposals.findByPublicCode(input.publicCode.toUpperCase());
      const found = await authorizeProposalClient(
        await tx.proposals.findByIdForUpdate(byCode?.id ?? input.publicCode), pin, this.deps,
      );
      if (await tx.idempotency.get(PROPOSAL_DEPOSIT_RESERVATION, found.id)) {
        throw new CheckoutPendingError();
      }
      const quote = await tx.quoteRequests.findById(found.quoteRequestId);
      if (!quote) throw new NotFoundError("Solicitação de orçamento");
      found.counterPropose(input.message, now);
      if (quote.status !== QuoteRequestStatus.IN_REVIEW) {
        quote.updateStatus(QuoteRequestStatus.IN_REVIEW);
        await tx.quoteRequests.save(quote);
      }
      await tx.proposals.save(found);
      return found;
    });

    this.deps.logger.info(
      "proposal.counter_proposal",
      sanitizeLogContext({ proposalId: proposal.id }),
    );

    return counterProposalOutputSchema.parse({
      proposalId: proposal.id,
      status: proposal.status,
      message: proposal.counterProposalMessage,
      counterProposedAt: proposal.counterProposedAt!.toISOString(),
    });
  }
}
