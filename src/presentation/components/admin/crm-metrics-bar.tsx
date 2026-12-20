import type { CrmProposalMetrics } from "@/application/dtos/proposals";
import { formatCents } from "./proposal-format";

interface CrmMetricsBarProps {
  metrics: CrmProposalMetrics | null;
}

interface MetricItem {
  label: string;
  value: string;
}

function buildMetricItems(metrics: CrmProposalMetrics): MetricItem[] {
  return [
    {
      label: "Pipeline aberto",
      value: formatCents(metrics.openValueCents),
    },
    {
      label: "Valor das propostas aceitas",
      value: formatCents(metrics.closedRevenueCents),
    },
    {
      label: "Ticket médio",
      value: formatCents(metrics.averageTicketCents),
    },
    {
      label: "Conversão",
      value: `${metrics.conversionRatePct}%`,
    },
  ];
}

/** KPIs do funil de propostas exibidos acima do Kanban. */
export function CrmMetricsBar({ metrics }: CrmMetricsBarProps) {
  if (!metrics) return null;
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {buildMetricItems(metrics).map((metric) => (
        <div
          key={metric.label}
          className="rounded-sm border border-border bg-surface p-3"
        >
          <dt className="font-body text-body-sm text-on-surface-muted">
            {metric.label}
          </dt>
          <dd className="font-title text-title-md tabular-nums">
            {metric.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
