import {
  updateQuoteStatusInputSchema,
  updateQuoteStatusOutputSchema,
  type UpdateQuoteStatusOutput,
} from "@/application/dtos/quotes";
import { CheckoutPendingError, NotFoundError } from "@/application/errors/application-error";
import type { Proposal } from "@/domain/entities/proposal";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { PROPOSAL_DEPOSIT_RESERVATION } from "../proposals/proposal-access";

export interface UpdateQuoteStatusDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  now?: () => Date;
}

export class UpdateQuoteStatusUseCase {
  constructor(private readonly deps: UpdateQuoteStatusDeps) {}

  async execute(rawInput: unknown): Promise<UpdateQuoteStatusOutput> {
    const input = updateQuoteStatusInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();

    const quote = await this.deps.unitOfWork.run(async (tx) => {
      let current = await tx.quoteRequests.findById(input.quoteRequestId);
      let linkedProposal: Proposal | null = null;
      if (current?.linkedProposalId) {
        const proposalId = current.linkedProposalId;
        linkedProposal = await tx.proposals.findByIdForUpdate(proposalId);
        if (await tx.idempotency.get(PROPOSAL_DEPOSIT_RESERVATION, proposalId)) {
          throw new CheckoutPendingError();
        }
      }
      current = await tx.quoteRequests.findById(input.quoteRequestId, "for-update");
      if (!current) throw new NotFoundError("Solicitação de orçamento");
      if (input.expectedStatus && current.status !== input.expectedStatus) {
        throw new BusinessRuleError("O card mudou de etapa. Atualize o CRM antes de tentar novamente.");
      }
      if (input.status === QuoteRequestStatus.PROPOSAL_SENT) {
        if (
          !linkedProposal ||
          linkedProposal.id !== current.linkedProposalId ||
          linkedProposal.status === ProposalStatus.DRAFT ||
          linkedProposal.status === ProposalStatus.CANCELLED
        ) {
          throw new BusinessRuleError(
            "Envie a proposta comercial antes de mover o card para Proposta Enviada.",
          );
        }
      }
      current.updateStatus(input.status, linkedProposal?.status);
      await tx.quoteRequests.save(current);
      return current;
    });

    this.deps.logger.info(
      "quote.status.updated",
      sanitizeLogContext({
        quoteRequestId: quote.id,
        status: quote.status,
      }),
    );

    return updateQuoteStatusOutputSchema.parse({
      id: quote.id,
      status: quote.status,
      updatedAt: now.toISOString(),
    });
  }
}
