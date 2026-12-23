import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
  faChartLine,
  faHourglassHalf,
  faReceipt,
  faWallet,
} from "@fortawesome/free-solid-svg-icons";
import type { FinancialDashboard } from "@/application/dtos/admin";
import { OrderType } from "@/domain/enums/order-type";
import { AdminIcon } from "../shell/admin-icon";
import { AdminShell } from "../shell/admin-shell";
import { Badge } from "../../ui/badge";
import { ButtonLink } from "../../ui/button";
import { Card } from "../../ui/card";
import {
  DONUT_CIRCUMFERENCE,
  DONUT_RADIUS,
  EVOLUTION_CHART,
  ORIGIN_COLORS,
  ORIGIN_LABELS,
  buildMonthlyRevenueBars,
  buildOriginSegments,
} from "./dashboard-chart-data";
import { FinancialBadge } from "./financial-badge";
import { FinancialStatement } from "./financial-statement";
import { DashboardRefreshButton } from "./dashboard-refresh-button";
import { ORIGIN_STYLES } from "./statement-format";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const DONUT_LABELS = {
  [OrderType.PACKAGE]: "Pacotes",
  [OrderType.EXTRA_PHOTOS]: "Fotos Extras",
  [OrderType.ALBUM]: "Álbuns Públicos",
};

function formatCents(cents: number): string {
  return brl.format(cents / 100);
}

function KpiCard({
  label,
  value,
  detail,
  icon,
  highlight = false,
}: {
  label: string;
  value: string;
  detail: string;
  icon: IconDefinition;
  highlight?: boolean;
}) {
  return (
    <article
      className={
        highlight
          ? "flex flex-col gap-gutter-xs rounded-sm border border-finance-pine-border bg-finance-pine-soft p-gutter-lg text-finance-pine"
          : "flex flex-col gap-gutter-xs rounded-sm border border-border bg-surface p-gutter-lg"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`font-label text-label-md ${highlight ? "" : "text-on-surface-muted"}`}>
          {label}
        </span>
        <span
          className={
            highlight
              ? "flex size-9 shrink-0 items-center justify-center rounded-full border border-finance-pine-border/30 bg-surface text-finance-pine"
              : "flex size-9 shrink-0 items-center justify-center rounded-full bg-soft-highlight text-primary"
          }
        >
          <AdminIcon icon={icon} />
        </span>
      </div>
      <p
        className={
          highlight
            ? "font-title text-headline-md tabular-nums"
            : "font-title text-headline-md text-on-surface tabular-nums"
        }
      >
        {value}
      </p>
      <span
        className={
          highlight
            ? "font-body text-body-sm tabular-nums"
            : "font-body text-body-sm text-on-surface-muted tabular-nums"
        }
      >
        {detail}
      </span>
    </article>
  );
}

export function FinancialDashboardView({
  dashboard,
}: {
  dashboard: FinancialDashboard;
}) {
  const upsell = dashboard.revenueByOrigin.find(
    (origin) => origin.origin === "EXTRA_PHOTOS",
  );
  const asaas = dashboard.asaasRevenue;
  const asaasDetail = asaas.reportedPayments
    ? `Bruto ${asaas.grossFormatted} · Tarifas ${asaas.feesFormatted}`
    : "Sem valores líquidos informados no período";
  const donutSegments = buildOriginSegments(dashboard.revenueByOrigin);
  const { bars, peakMagnitude } = buildMonthlyRevenueBars(
    dashboard.monthlyNetRevenue,
  );
  const evolutionTopY = EVOLUTION_CHART.baselineY - EVOLUTION_CHART.height;
  const evolutionBottomY = EVOLUTION_CHART.baselineY + EVOLUTION_CHART.height;
  const gridLines = [
    evolutionTopY,
    evolutionTopY + EVOLUTION_CHART.height / 2,
    EVOLUTION_CHART.baselineY,
    EVOLUTION_CHART.baselineY + EVOLUTION_CHART.height / 2,
    evolutionBottomY,
  ];

  return (
    <AdminShell
      title="Dashboard Financeiro"
      subtitle="Receita consolidada, repasses e origem dos pedidos"
      actions={
        <>
          <DashboardRefreshButton />
          <ButtonLink href="/admin/galerias" size="sm" className="min-h-11">
            Gerenciar Galerias
          </ButtonLink>
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-gutter-xl p-5 md:p-8">
        <section
          aria-label="Indicadores financeiros"
          className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 xl:grid-cols-4"
        >
          <KpiCard
            label="Receita Líquida"
            value={dashboard.netRevenueFormatted}
            detail={`Bruta ${dashboard.grossRevenueFormatted} · ${dashboard.paidOrders} pago(s)`}
            icon={faChartLine}
          />
          <KpiCard
            label="Saldo Disponível"
            value={dashboard.availableBalanceFormatted}
            detail={`Descontando ${dashboard.refundedFormatted} em reembolsos`}
            icon={faWallet}
            highlight
          />
          <KpiCard
            label="A Receber (Pendentes)"
            value={dashboard.receivableFormatted}
            detail="Pedidos aguardando confirmação"
            icon={faHourglassHalf}
          />
          <KpiCard
            label="Ticket Médio"
            value={dashboard.averageTicketFormatted}
            detail={`${dashboard.paidOrders} pedido(s) confirmado(s)`}
            icon={faReceipt}
          />
        </section>

        <section aria-label="Receita após tarifas do Asaas">
          <KpiCard
            label="Receita após tarifas do Asaas"
            value={asaas.reportedPayments ? asaas.netFormatted : "—"}
            detail={`${asaasDetail}${asaas.missingPayments ? ` · ${asaas.missingPayments} pagamento(s) sem valor líquido` : ""}`}
            icon={faReceipt}
          />
        </section>

        <section className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12">
          <Card className="flex flex-col justify-between gap-gutter-md p-gutter-lg lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Evolução de Receita
                </h2>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Últimos 6 meses · Receita líquida · Estornos contabilizados
                  no mês de criação da cobrança
                </p>
              </div>
              <Badge tone="soft">
                Líquida: {dashboard.netRevenueFormatted}
              </Badge>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 600 ${EVOLUTION_CHART.viewBoxHeight}`}
                className="h-56 w-full"
                role="img"
                aria-label="Gráfico de barras da evolução da receita líquida mensal"
              >
                {gridLines.map((y) => (
                  <line
                    key={y}
                    x1="40"
                    y1={y}
                    x2="585"
                    y2={y}
                    stroke="#D8DEE2"
                    strokeWidth="1"
                  />
                ))}
                <text
                  x="0"
                  y={evolutionTopY - 8}
                  fill="#5C6661"
                  fontSize="9"
                >
                  {peakMagnitude > 0
                    ? `+${formatCents(peakMagnitude)}`
                    : "R$ 0,00"}
                </text>
                <text
                  x="0"
                  y={EVOLUTION_CHART.baselineY + 3}
                  fill="#5C6661"
                  fontSize="9"
                >
                  R$ 0,00
                </text>
                <text
                  x="0"
                  y={evolutionBottomY + 14}
                  fill="#5C6661"
                  fontSize="9"
                >
                  {peakMagnitude > 0
                    ? formatCents(-peakMagnitude)
                    : "R$ 0,00"}
                </text>
                {bars.map((bar) => (
                  <g key={bar.month}>
                    {bar.barHeight > 0 ? (
                      <rect
                        x={bar.x}
                        y={bar.y}
                        width={EVOLUTION_CHART.barWidth}
                        height={bar.barHeight}
                        rx="2"
                        className={bar.netCents < 0 ? "fill-finance-compare stroke-on-surface-muted" : "fill-finance-pine"}
                      >
                        <title>{`${bar.label}: ${bar.netFormatted}${
                          bar.netCents < 0
                            ? " · estorno contabilizado no mês de criação da cobrança"
                            : ""
                        }`}</title>
                      </rect>
                    ) : null}
                    <text
                      x={bar.x + 12}
                      y={EVOLUTION_CHART.labelY}
                      textAnchor="middle"
                      fill="#5C6661"
                      fontSize="11"
                    >
                      {bar.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
            <p className="font-body text-body-sm text-on-surface-muted">
              Estornos são contabilizados no mês de criação da cobrança
              (created_at), conforme ADR-0005.
            </p>
          </Card>

          <Card className="flex flex-col justify-between gap-gutter-md p-gutter-lg lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Origem da Receita
                </h2>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Participação do valor bruto por origem no período
                </p>
              </div>
              <Badge tone="primary">
                Upsell: {formatCents(upsell?.grossCents ?? 0)}
              </Badge>
            </div>

            <div className="my-auto flex flex-col items-center gap-gutter-lg sm:max-lg:flex-row xl:flex-row">
              <svg
                viewBox="0 0 160 160"
                className="h-40 w-40 shrink-0"
                role="img"
                aria-label={`Gráfico de rosca de origem da receita. Total bruto: ${dashboard.grossRevenueFormatted}`}
              >
                <circle
                  cx="80"
                  cy="80"
                  r={DONUT_RADIUS}
                  fill="none"
                  stroke="var(--color-finance-pine-soft)"
                  strokeWidth="22"
                />
                {donutSegments.map((segment) =>
                  segment.segmentLength > 0 ? (
                    <circle
                      key={segment.origin}
                      cx="80"
                      cy="80"
                      r={DONUT_RADIUS}
                      fill="none"
                      stroke={segment.color}
                      strokeWidth="22"
                      strokeDasharray={`${segment.segmentLength} ${DONUT_CIRCUMFERENCE}`}
                      strokeDashoffset={segment.dashOffset}
                      transform="rotate(-90 80 80)"
                    />
                  ) : null,
                )}
                <text
                  x="80"
                  y="76"
                  textAnchor="middle"
                  fill="#181C1A"
                  fontSize="13"
                  fontWeight="600"
                >
                  {dashboard.grossRevenueFormatted}
                </text>
                <text
                  x="80"
                  y="94"
                  textAnchor="middle"
                  fill="#5C6661"
                  fontSize="10"
                >
                  Total bruto
                </text>
              </svg>

              <ul aria-label="Participação por origem" className="flex w-full flex-1 flex-col gap-2.5">
                {Object.values(OrderType).map((origin) => (
                  <li
                    key={origin}
                    className="flex items-center justify-between gap-2 font-body text-body-sm"
                  >
                    <span className="flex items-center gap-2 text-on-surface">
                      <span
                        aria-hidden="true"
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: ORIGIN_COLORS[origin] }}
                      />
                      {DONUT_LABELS[origin]}
                    </span>
                    <span className="font-label text-label-md text-on-surface tabular-nums">
                      {donutSegments.find((segment) => segment.origin === origin)?.percentage ?? 0}%
                    </span>
                  </li>
                ))}
                {/* shortcut: the API groups deposits into PACKAGE; add a slice when the API provides a breakdown. */}
                <li className="flex flex-wrap items-center justify-between gap-x-2 font-body text-body-sm">
                  <span className="flex items-center gap-2 text-on-surface">
                    <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-on-surface-muted" />
                    Sinais
                  </span>
                  <span className="text-on-surface-muted">Incluídos em Pacotes</span>
                </li>
              </ul>
            </div>
          </Card>
        </section>

        <FinancialStatement
          statement={dashboard.statement}
          statementLimit={dashboard.statementLimit}
          statementTruncated={dashboard.statementTruncated}
        />

        <section className="overflow-hidden rounded-sm border border-border bg-surface">
          <div className="flex flex-col justify-between gap-gutter-md border-b border-border p-gutter-lg md:flex-row md:items-center">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                Resumo por Origem
              </h2>
              <p className="font-body text-body-sm text-on-surface-muted">
                Pedidos confirmados agrupados por tipo de contratação ·
                participação sobre o valor bruto
              </p>
            </div>
            <Badge tone="soft">{dashboard.paidOrders} pedido(s) pago(s)</Badge>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-background font-label text-label-sm uppercase text-on-surface-muted">
                  <th className="px-gutter-lg py-3">Origem</th>
                  <th className="px-gutter-lg py-3">Pedidos</th>
                  <th className="px-gutter-lg py-3">Participação</th>
                  <th className="px-gutter-lg py-3 text-right">Valor Bruto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-body text-body-md">
                {donutSegments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-gutter-lg py-6 text-center text-on-surface-muted"
                    >
                      Nenhum pagamento confirmado no período selecionado.
                    </td>
                  </tr>
                ) : (
                  donutSegments.map((origin) => (
                    <tr key={origin.origin} className="hover:bg-background">
                      <td className="px-gutter-lg py-3.5 font-medium text-on-surface">
                        <FinancialBadge label={ORIGIN_LABELS[origin.origin]} style={ORIGIN_STYLES[origin.origin]} />
                      </td>
                      <td className="px-gutter-lg py-3.5 text-on-surface-muted tabular-nums">
                        {origin.orders}
                      </td>
                      <td className="px-gutter-lg py-3.5 text-on-surface-muted tabular-nums">
                        <div className="flex items-center gap-2">
                          <div aria-hidden="true" className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-soft-highlight sm:w-24">
                            <div className="h-full rounded-full" style={{ width: `${origin.percentage}%`, backgroundColor: origin.color }} />
                          </div>
                          <span>{origin.percentage}%</span>
                        </div>
                      </td>
                      <td className="px-gutter-lg py-3.5 text-right font-title text-title-md text-primary tabular-nums">
                        {formatCents(origin.grossCents)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
