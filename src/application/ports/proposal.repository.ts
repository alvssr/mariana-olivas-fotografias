import type { Proposal } from "@/domain/entities/proposal";

export interface ProposalRepository {
  findById(id: string): Promise<Proposal | null>;
  findByIdForUpdate(id: string): Promise<Proposal | null>;
  findByQuoteRequestId(quoteRequestId: string): Promise<Proposal[]>;
  save(proposal: Proposal): Promise<void>;
}
