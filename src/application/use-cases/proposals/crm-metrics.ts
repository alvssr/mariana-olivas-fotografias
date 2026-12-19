import type { CrmProposalMetrics } from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";

interface MetricProposal {
  status: ProposalStatus;
  totalCents: number;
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
): CrmProposalMetrics {
  const open = proposals.filter((proposal) =>
    OPEN_STATUSES.includes(proposal.status),
  );
  const accepted = proposals.filter(
    (proposal) => proposal.status === ProposalStatus.ACCEPTED,
  );
  const decided = proposals.filter((proposal) =>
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
      const matching = proposals.filter(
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
