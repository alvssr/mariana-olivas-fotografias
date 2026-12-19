import {
  counterProposalInputSchema,
  counterProposalOutputSchema,
  type CounterProposalOutput,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";

export interface CounterProposalDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  now?: () => Date;
}

/** Cliente pede ajuste na proposta pública; a mensagem fica visível no CRM. */
export class CounterProposalUseCase {
  constructor(private readonly deps: CounterProposalDeps) {}

  async execute(rawInput: unknown): Promise<CounterProposalOutput> {
    const input = counterProposalInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();

    const proposal = await this.deps.unitOfWork.run(async (tx) => {
      const found =
        (await tx.proposals.findByPublicCode(input.publicCode.trim().toUpperCase())) ??
        (await tx.proposals.findById(input.publicCode));
      if (!found) throw new NotFoundError("Proposta");
      found.counterPropose(input.message, now);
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
