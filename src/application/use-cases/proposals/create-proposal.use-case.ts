import { Proposal } from "@/domain/entities/proposal";
import { Money } from "@/domain/value-objects/money";
import {
  createProposalInputSchema,
  createProposalOutputSchema,
  type CreateProposalOutput,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";

export interface CreateProposalDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

export class CreateProposalUseCase {
  constructor(private readonly deps: CreateProposalDeps) {}

  async execute(rawInput: unknown): Promise<CreateProposalOutput> {
    const input = createProposalInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();
    const id = (this.deps.idFactory ?? (() => generateId("proposal")))();

    const proposal = await this.deps.unitOfWork.run(async (tx) => {
      const quote = await tx.quoteRequests.findById(input.quoteRequestId);
      if (!quote) {
        throw new NotFoundError("Solicitação de orçamento");
      }

      const created = Proposal.create({
        id,
        quoteRequestId: quote.id,
        title: input.title,
        total: Money.fromCents(input.totalCents),
        depositAmount: Money.fromCents(input.depositCents),
        expiresAt: input.expiresAt,
        createdAt: now,
      });

      quote.linkProposal(created.id);
      await tx.proposals.save(created);
      await tx.quoteRequests.save(quote);
      return created;
    });

    this.deps.logger.info(
      "proposal.created",
      sanitizeLogContext({
        proposalId: proposal.id,
        quoteRequestId: proposal.quoteRequestId,
      }),
    );

    return createProposalOutputSchema.parse({
      id: proposal.id,
      quoteRequestId: proposal.quoteRequestId,
      status: proposal.status,
      totalCents: proposal.total.toCents(),
      depositCents: proposal.depositAmount.toCents(),
      expiresAt: proposal.expiresAt.toISOString(),
      createdAt: proposal.createdAt.toISOString(),
    });
  }
}
