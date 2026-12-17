import type { FinancialDashboard } from "@/application/dtos/admin";
import { AdminLogoutButton } from "./admin-logout-button";
import { Badge } from "../ui/badge";
import { ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const ORIGIN_LABELS: Record<string, string> = {
  PACKAGE: "Pacotes e ensaios",
  EXTRA_PHOTOS: "Fotos extras (upsell)",
  ALBUM: "Álbuns e produtos",
};

function formatCents(cents: number): string {
  return brl.format(cents / 100);
}

function KpiCard({
  label,
  value,
  detail,
  tone = "default",
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "default" | "highlight" | "muted";
}) {
  return (
    <Card
      className={cn(
        "flex flex-col gap-3 p-5",
        tone === "highlight" && "border-primary/30 bg-soft-highlight",
      )}
    >
      <span className="font-label text-label-sm uppercase tracking-widest text-on-surface-muted">
        {label}
      </span>
      <span
        className={cn(
          "font-display text-headline-lg tabular-nums",
          tone === "highlight" ? "text-primary" : "text-on-surface",
        )}
      >
        {value}
      </span>
      <span className="font-body text-body-sm text-on-surface-muted">
        {detail}
      </span>
    </Card>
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

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-4 px-5 py-5 md:flex-row md:items-center md:justify-between md:px-8 lg:px-12">
          <div className="flex flex-col gap-1">
            <p className="font-label text-label-sm uppercase tracking-[0.2em] text-on-surface-muted">
              Mariana Olivas Fotografias · Estúdio
            </p>
            <h1 className="font-headline text-headline-md text-on-surface">
              Dashboard financeiro
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ButtonLink href="/admin/crm" variant="secondary" size="sm">
              CRM
            </ButtonLink>
            <ButtonLink href="/admin/galerias" variant="secondary" size="sm">
              Galerias
            </ButtonLink>
            <Badge tone="soft">Acesso administrativo</Badge>
            <AdminLogoutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col gap-8 px-5 py-section-sm md:px-8 lg:px-12">
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Receita bruta"
            value={dashboard.grossRevenueFormatted}
            detail={`${dashboard.paidOrders} pagamento(s) confirmado(s)`}
            tone="highlight"
          />
          <KpiCard
            label="Saldo disponível"
            value={dashboard.availableBalanceFormatted}
            detail={`Receita líquida de ${dashboard.refundedFormatted} em reembolsos`}
          />
          <KpiCard
            label="A receber (pendentes)"
            value={dashboard.receivableFormatted}
            detail="Pedidos aguardando pagamento"
          />
          <KpiCard
            label="Ticket médio"
            value={dashboard.averageTicketFormatted}
            detail="Média por pedido pago"
          />
        </section>

        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="font-label text-label-sm uppercase tracking-widest text-on-surface-muted">
                Pagamentos confirmados
              </span>
              <Badge tone="soft">Pagos</Badge>
            </div>
            <span className="font-display text-display-md text-on-surface tabular-nums">
              {dashboard.paidOrders}
            </span>
            <span className="font-body text-body-sm text-on-surface-muted">
              Total de {dashboard.grossRevenueFormatted} registrado no período.
            </span>
          </Card>

          <Card className="flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="font-label text-label-sm uppercase tracking-widest text-on-surface-muted">
                Pendentes
              </span>
              <Badge tone="muted">A receber</Badge>
            </div>
            <span className="font-display text-display-md text-on-surface tabular-nums">
              {dashboard.receivableFormatted}
            </span>
            <span className="font-body text-body-sm text-on-surface-muted">
              Valores aguardando confirmação do gateway.
            </span>
          </Card>

          <Card className="flex flex-col gap-3 border-primary/30 bg-soft-highlight p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="font-label text-label-sm uppercase tracking-widest text-on-surface-muted">
                Upsell de fotos extras
              </span>
              <Badge tone="primary">Upsell</Badge>
            </div>
            <span className="font-display text-display-md text-primary tabular-nums">
              {formatCents(upsell?.grossCents ?? 0)}
            </span>
            <span className="font-body text-body-sm text-on-surface-muted">
              {upsell?.orders ?? 0} pedido(s) de fotos adicionais no período.
            </span>
          </Card>
        </section>

        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1 border-b border-border pb-4">
            <h2 className="font-headline text-headline-sm text-on-surface">
              Receita por origem
            </h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              Distribuição dos pedidos pagos entre pacotes, extras e produtos.
            </p>
          </div>

          {dashboard.revenueByOrigin.length === 0 ? (
            <Card className="p-5 font-body text-body-md text-on-surface-muted">
              Nenhum pagamento confirmado no período selecionado.
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {dashboard.revenueByOrigin.map((origin) => (
                <Card
                  key={origin.origin}
                  className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-col gap-1">
                    <span className="font-title text-title-md text-on-surface">
                      {ORIGIN_LABELS[origin.origin] ?? origin.origin}
                    </span>
                    <span className="font-body text-body-sm text-on-surface-muted">
                      {origin.orders} pedido(s) pago(s)
                    </span>
                  </div>
                  <span className="font-display text-headline-sm text-primary tabular-nums">
                    {formatCents(origin.grossCents)}
                  </span>
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
