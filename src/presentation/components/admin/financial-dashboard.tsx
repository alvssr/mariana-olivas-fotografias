import type { FinancialDashboard } from "@/application/dtos/admin";
import { AdminShell } from "./admin-shell";
import { Badge } from "../ui/badge";
import { ButtonLink } from "../ui/button";
import { Card } from "../ui/card";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const ORIGIN_LABELS: Record<string, string> = {
  PACKAGE: "Pacotes e ensaios",
  EXTRA_PHOTOS: "Fotos extras (upsell)",
  ALBUM: "Álbuns e produtos",
};

const ORIGIN_COLORS: Record<string, string> = {
  PACKAGE: "#1B3B2B",
  EXTRA_PHOTOS: "#5C6661",
  ALBUM: "#9EA7AD",
};

const DONUT_RADIUS = 56;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

function formatCents(cents: number): string {
  return brl.format(cents / 100);
}

function DownloadIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className="h-4 w-4 text-primary"
    >
      <path
        d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 14.5v1.25A1.25 1.25 0 0 0 5.25 17h9.5A1.25 1.25 0 0 0 16 15.75V14.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function KpiCard({
  label,
  value,
  detail,
  highlight = false,
}: {
  label: string;
  value: string;
  detail: string;
  highlight?: boolean;
}) {
  return (
    <article
      className={
        highlight
          ? "flex flex-col gap-gutter-xs rounded-sm border border-primary bg-soft-highlight p-gutter-lg"
          : "flex flex-col gap-gutter-xs rounded-sm border border-border bg-surface p-gutter-lg"
      }
    >
      <span
        className={
          highlight
            ? "font-label text-label-md text-on-soft-highlight"
            : "font-label text-label-md text-on-surface-muted"
        }
      >
        {label}
      </span>
      <p
        className={
          highlight
            ? "font-title text-headline-md text-on-soft-highlight tabular-nums"
            : "font-title text-headline-md text-on-surface tabular-nums"
        }
      >
        {value}
      </p>
      <span
        className={
          highlight
            ? "font-body text-body-sm text-on-soft-highlight tabular-nums"
            : "font-body text-body-sm text-on-surface-muted tabular-nums"
        }
      >
        {detail}
      </span>
    </article>
  );
}

function buildDonutSegments(
  revenueByOrigin: FinancialDashboard["revenueByOrigin"],
  totalOriginCents: number,
) {
  let cumulativeLength = 0;
  return revenueByOrigin.map((item) => {
    const ratio = totalOriginCents > 0 ? item.grossCents / totalOriginCents : 0;
    const segmentLength = ratio * DONUT_CIRCUMFERENCE;
    const dashOffset = -cumulativeLength;
    cumulativeLength += segmentLength;
    return {
      ...item,
      percentage: Math.round(ratio * 100),
      color: ORIGIN_COLORS[item.origin] ?? "#9EA7AD",
      segmentLength,
      dashOffset,
    };
  });
}

export function FinancialDashboardView({
  dashboard,
}: {
  dashboard: FinancialDashboard;
}) {
  const totalOriginCents = dashboard.revenueByOrigin.reduce(
    (sum, item) => sum + item.grossCents,
    0,
  );
  const upsell = dashboard.revenueByOrigin.find(
    (origin) => origin.origin === "EXTRA_PHOTOS",
  );
  const donutSegments = buildDonutSegments(
    dashboard.revenueByOrigin,
    totalOriginCents,
  );

  return (
    <AdminShell
      title="Dashboard Financeiro"
      subtitle="Receita consolidada, repasses e origem dos pedidos"
      actions={
        <>
          <a
            href="/api/admin/dashboard?format=csv"
            className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-border bg-surface px-gutter-md py-2.5 font-label text-label-md text-primary transition-colors duration-state-change hover:border-primary hover:bg-soft-highlight"
          >
            <DownloadIcon />
            <span>Exportar CSV</span>
          </a>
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
          />
          <KpiCard
            label="Saldo Disponível"
            value={dashboard.availableBalanceFormatted}
            detail={`Descontando ${dashboard.refundedFormatted} em reembolsos`}
            highlight
          />
          <KpiCard
            label="A Receber (Pendentes)"
            value={dashboard.receivableFormatted}
            detail="Pedidos aguardando confirmação"
          />
          <KpiCard
            label="Ticket Médio"
            value={dashboard.averageTicketFormatted}
            detail={`${dashboard.paidOrders} pedido(s) confirmado(s)`}
          />
        </section>

        <section className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12">
          <Card className="flex flex-col justify-between gap-gutter-md p-gutter-lg lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Distribuição por Frente de Negócio
                </h2>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Comparativo entre pacotes, upsell de fotos extras e álbuns
                </p>
              </div>
              <Badge tone="primary">
                Upsell: {formatCents(upsell?.grossCents ?? 0)}
              </Badge>
            </div>

            {dashboard.revenueByOrigin.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-sm border border-dashed border-border bg-background p-8 text-center font-body text-body-md text-on-surface-muted">
                Os gráficos comparativos serão preenchidos assim que os primeiros
                pagamentos forem confirmados.
              </div>
            ) : (
              <div className="flex flex-col gap-5 py-2">
                {donutSegments.map((item) => (
                  <div key={item.origin} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-3 font-body text-body-sm">
                      <span className="font-label text-label-md text-on-surface">
                        {ORIGIN_LABELS[item.origin] ?? item.origin}
                      </span>
                      <span className="text-on-surface-muted tabular-nums">
                        {formatCents(item.grossCents)} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-xs bg-soft-highlight">
                      <div
                        className="h-full rounded-xs transition-all duration-300"
                        style={{
                          width: `${Math.max(item.percentage, item.grossCents > 0 ? 4 : 0)}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="flex flex-col justify-between gap-gutter-md p-gutter-lg lg:col-span-5">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                Origem da Receita
              </h2>
              <p className="font-body text-body-sm text-on-surface-muted">
                Participação dos pedidos pagos no período
              </p>
            </div>

            <div className="my-auto flex flex-col items-center gap-gutter-lg sm:flex-row">
              <svg
                viewBox="0 0 160 160"
                className="h-40 w-40 shrink-0"
                role="img"
                aria-label="Gráfico de rosca de origem da receita"
              >
                <circle
                  cx="80"
                  cy="80"
                  r={DONUT_RADIUS}
                  fill="none"
                  stroke="#E8EFEA"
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

              <ul className="flex w-full flex-1 flex-col gap-2.5">
                {(donutSegments.length > 0
                  ? donutSegments
                  : [
                      {
                        origin: "PACKAGE",
                        percentage: 0,
                        color: "#1B3B2B",
                      },
                      {
                        origin: "EXTRA_PHOTOS",
                        percentage: 0,
                        color: "#5C6661",
                      },
                      {
                        origin: "ALBUM",
                        percentage: 0,
                        color: "#9EA7AD",
                      },
                    ]
                ).map((item) => (
                  <li
                    key={item.origin}
                    className="flex items-center justify-between font-body text-body-sm"
                  >
                    <span className="flex items-center gap-2 text-on-surface">
                      <span
                        className="h-2.5 w-2.5 rounded-xs"
                        style={{ backgroundColor: item.color }}
                      />
                      {ORIGIN_LABELS[item.origin] ?? item.origin}
                    </span>
                    <span className="font-label text-label-md text-on-surface tabular-nums">
                      {item.percentage}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </section>

        <section className="overflow-hidden rounded-sm border border-border bg-surface">
          <div className="flex flex-col justify-between gap-gutter-md border-b border-border p-gutter-lg md:flex-row md:items-center">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                Resumo por Origem
              </h2>
              <p className="font-body text-body-sm text-on-surface-muted">
                Pedidos confirmados agrupados por tipo de contratação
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
                        {ORIGIN_LABELS[origin.origin] ?? origin.origin}
                      </td>
                      <td className="px-gutter-lg py-3.5 text-on-surface-muted tabular-nums">
                        {origin.orders}
                      </td>
                      <td className="px-gutter-lg py-3.5 text-on-surface-muted tabular-nums">
                        {origin.percentage}%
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
