import type { Proposal } from "@/domain/entities/proposal";

export interface ProposalRepository {
  findById(id: string): Promise<Proposal | null>;
  findByIdForUpdate(id: string): Promise<Proposal | null>;
  findByPublicCode(publicCode: string): Promise<Proposal | null>;
  findByQuoteRequestId(quoteRequestId: string): Promise<Proposal[]>;
  /** Lista completa para métricas do CRM, incluindo rascunhos. */
  listAll(): Promise<Proposal[]>;
  save(proposal: Proposal): Promise<void>;
  findContractClauses(proposalId: string): Promise<string | null>;
  saveContractClauses(proposalId: string, clauses: string): Promise<void>;
  deleteContractsByQuoteRequestId(quoteRequestId: string): Promise<void>;
}
