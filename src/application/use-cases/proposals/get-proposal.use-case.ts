import {
  getProposalInputSchema,
  type GetProposalOutput,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { authorizeProposalClient, type ProposalAccessDeps } from "./proposal-access";
import { toGetProposalOutput } from "./proposal-mappers";

export interface GetProposalDeps extends ProposalAccessDeps {
  unitOfWork: UnitOfWorkPort;
  now?: () => Date;
}

/**
 * Expõe a proposta comercial pelo identificador opaco ou código público
 * recebido pelo cliente. Retorna apenas dados contratuais e o contexto do
 * evento, omitindo contatos pessoais (minimização de dados — LGPD, Art. 6º, III).
 */
export class GetProposalUseCase {
  constructor(private readonly deps: GetProposalDeps) {}

  async execute(
    rawInput: unknown,
    access: { admin?: boolean; pin?: string } = {},
  ): Promise<GetProposalOutput> {
    const input = getProposalInputSchema.parse(rawInput);

    const { proposal, quote } = await this.deps.unitOfWork.run(async (tx) => {
      const proposal =
        (await tx.proposals.findById(input.id)) ??
        (await tx.proposals.findByPublicCode(input.id.trim().toUpperCase()));
      if (!proposal) {
        throw new NotFoundError("Proposta");
      }

      if (!access.admin) {
        await authorizeProposalClient(proposal, access.pin, this.deps);
      }
      const quote = await tx.quoteRequests.findById(proposal.quoteRequestId);
      return { proposal, quote };
    });

    return toGetProposalOutput(proposal, quote, this.deps.now?.() ?? new Date());
  }
}
