import {
  listAdminProposalsOutputSchema,
  type ListAdminProposalsOutput,
} from "@/application/dtos/proposals";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { computeCrmMetrics } from "./crm-metrics";
import { toAdminProposal } from "./proposal-mappers";

export interface ListAdminProposalsDeps {
  unitOfWork: UnitOfWorkPort;
  now?: () => Date;
}

export class ListAdminProposalsUseCase {
  constructor(private readonly deps: ListAdminProposalsDeps) {}

  async execute(): Promise<ListAdminProposalsOutput> {
    const proposals = await this.deps.unitOfWork.run((tx) =>
      tx.proposals.listAll(),
    );
    const items = proposals.map(toAdminProposal);
    return listAdminProposalsOutputSchema.parse({
      items,
      metrics: computeCrmMetrics(items, this.deps.now?.()),
    });
  }
}
