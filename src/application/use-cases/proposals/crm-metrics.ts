import type { CrmProposalMetrics } from "@/application/dtos/proposals";
import { isProposalDeadlineReached } from "@/domain/entities/proposal";
import { ProposalStatus } from "@/domain/enums/proposal-status";

interface MetricProposal {
  status: ProposalStatus;
  totalCents: number;
  expiresAt: string;
}

const OPEN_STATUSES: readonly ProposalStatus[] = [
  ProposalStatus.SENT,
  ProposalStatus.VIEWED,
  ProposalStatus.COUNTER_PROPOSAL,
];

const DECIDED_STATUSES: readonly ProposalStatus[] = [
  ProposalStatus.ACCEPTED,
  ProposalStatus.DECLINED,
  ProposalStatus.EXPIRED,
];

/**
 * Métricas do CRM derivadas exclusivamente das propostas persistidas.
 * Nenhum valor é fictício: propostas em aberto alimentam o pipeline e as
 * aceitas alimentam receita e ticket médio.
 */
export function computeCrmMetrics(
  proposals: readonly MetricProposal[],
  now = new Date(),
): CrmProposalMetrics {
  const effective = proposals.map((proposal) =>
    OPEN_STATUSES.includes(proposal.status) && isProposalDeadlineReached(new Date(proposal.expiresAt), now)
      ? { ...proposal, status: ProposalStatus.EXPIRED }
      : proposal,
  );
  const open = effective.filter((proposal) => OPEN_STATUSES.includes(proposal.status));
  const accepted = effective.filter(
    (proposal) => proposal.status === ProposalStatus.ACCEPTED,
  );
  const decided = effective.filter((proposal) =>
    DECIDED_STATUSES.includes(proposal.status),
  );
  const openValueCents = open.reduce(
    (total, proposal) => total + proposal.totalCents,
    0,
  );
  const closedRevenueCents = accepted.reduce(
    (total, proposal) => total + proposal.totalCents,
    0,
  );
  const conversionRatePct =
    decided.length === 0
      ? 0
      : Math.round((accepted.length / decided.length) * 100);
  const averageTicketCents =
    accepted.length === 0
      ? 0
      : Math.round(closedRevenueCents / accepted.length);

  return {
    totalProposals: proposals.length,
    openCount: open.length,
    openValueCents,
    acceptedCount: accepted.length,
    closedRevenueCents,
    averageTicketCents,
    conversionRatePct,
    byStatus: Object.values(ProposalStatus).map((status) => {
      const matching = effective.filter(
        (proposal) => proposal.status === status,
      );
      return {
        status,
        count: matching.length,
        totalCents: matching.reduce(
          (total, proposal) => total + proposal.totalCents,
          0,
        ),
      };
    }),
  };
}
