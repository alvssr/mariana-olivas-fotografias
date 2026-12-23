"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { FinancialDashboard, StatementEntry } from "@/application/dtos/admin";
import { OrderType } from "@/domain/enums/order-type";
import { Alert } from "../../ui/alert";
import { AdminIcon } from "../shell/admin-icon";
import { ORIGIN_LABELS } from "./dashboard-chart-data";
import { FinancialBadge } from "./financial-badge";
import { OrderDetailsDialog } from "./order-details-dialog";
import { DISPUTE_STYLE, METHOD_LABELS, ORIGIN_STYLES, STATUS_STYLES, TRANSACTION_STATUS_LABELS, statementCurrency } from "./statement-format";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });

const ORIGIN_OPTIONS: Array<{ value: OrderType; label: string }> = [
  { value: OrderType.PACKAGE, label: ORIGIN_LABELS.PACKAGE },
  { value: OrderType.EXTRA_PHOTOS, label: ORIGIN_LABELS.EXTRA_PHOTOS },
  { value: OrderType.ALBUM, label: ORIGIN_LABELS.ALBUM },
];

function buildCsvHref(status: string, method: string, origin: string): string {
  const params = new URLSearchParams({ format: "csv" });
  if (status) params.set("status", status);
  if (method) params.set("method", method);
  if (origin) params.set("origin", origin);
  return `/api/admin/dashboard?${params.toString()}`;
}

export function FinancialStatement({
  statement,
  statementLimit = 100,
  statementTruncated = false,
}: {
  statement: FinancialDashboard["statement"];
  statementLimit?: number;
  statementTruncated?: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [origin, setOrigin] = useState("");
  const [entries, setEntries] = useState(statement);
  const [limit, setLimit] = useState(statementLimit);
  const [truncated, setTruncated] = useState(statementTruncated);
  const [failed, setFailed] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<StatementEntry | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (method) params.set("method", method);
    if (origin) params.set("origin", origin);
    const query = params.toString();

    fetch(`/api/admin/dashboard${query ? `?${query}` : ""}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`dashboard:${response.status}`);
        }
        return (await response.json()) as FinancialDashboard;
      })
      .then((dashboard) => {
        if (!active) return;
        setEntries(dashboard.statement);
        setLimit(dashboard.statementLimit);
        setTruncated(dashboard.statementTruncated);
        setFailed(false);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [status, method, origin, revision]);

  const csvHref = buildCsvHref(status, method, origin);

  return (
    <section className="overflow-hidden rounded-sm border border-border bg-surface">
      <div className="flex flex-col justify-between gap-gutter-md border-b border-border p-gutter-lg md:flex-row md:items-center">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">
            Extrato Recente
          </h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            Movimentações financeiras detalhadas por transação
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            aria-label="Filtrar por status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="min-h-11 rounded-sm border border-border bg-background px-3 py-2 font-label text-label-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary"
          >
            <option value="">Status: Todos</option>
            {Object.entries(TRANSACTION_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por método"
            value={method}
            onChange={(event) => setMethod(event.target.value)}
            className="min-h-11 rounded-sm border border-border bg-background px-3 py-2 font-label text-label-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary"
          >
            <option value="">Método: Todos</option>
            {Object.entries(METHOD_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por origem"
            value={origin}
            onChange={(event) => setOrigin(event.target.value)}
            className="min-h-11 rounded-sm border border-border bg-background px-3 py-2 font-label text-label-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary"
          >
            <option value="">Origem: Todas</option>
            {ORIGIN_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <a
            href={csvHref}
            className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-border bg-surface px-gutter-md py-2.5 font-label text-label-md text-primary transition-colors duration-state-change hover:border-primary hover:bg-soft-highlight"
          >
            <AdminIcon icon={faDownload} className="shrink-0" />
            <span>Exportar CSV</span>
          </a>
        </div>
      </div>

      {truncated || failed ? (
        <div className="flex flex-col gap-2 border-b border-border px-gutter-lg py-3">
          {truncated ? (
            <Alert tone="info" title="Exibição limitada">
              Exibindo apenas as {limit} movimentações mais recentes para os
              filtros selecionados. Refine os filtros ou exporte o CSV para
              consultar o histórico completo.
            </Alert>
          ) : null}
          {failed ? (
            <Alert tone="error">
              Não foi possível atualizar o extrato com os filtros selecionados.
              Tente novamente.
            </Alert>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-border bg-background font-label text-label-sm uppercase text-on-surface-muted">
              <th className="px-gutter-lg py-3">Data</th>
              <th className="px-gutter-lg py-3">Pedido</th>
              <th className="px-gutter-lg py-3">Origem</th>
              <th className="px-gutter-lg py-3">Método</th>
              <th className="px-gutter-lg py-3">Status</th>
              <th className="px-gutter-lg py-3 text-right">Valor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border font-body text-body-md">
            {entries.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-gutter-lg py-6 text-center text-on-surface-muted"
                >
                  Nenhuma movimentação encontrada para os filtros selecionados.
                </td>
              </tr>
            ) : (
              entries.map((entry) => (
                <tr
                  key={entry.id}
                  className="cursor-pointer hover:bg-background focus-within:bg-background"
                  onClick={(event) => {
                    event.currentTarget.querySelector("button")?.focus();
                    setSelectedEntry(entry);
                  }}
                >
                  <td className="px-gutter-lg py-3.5 text-on-surface-muted tabular-nums">
                    {dateFormatter.format(new Date(entry.createdAt))}
                  </td>
                  <td className="px-gutter-lg font-medium text-on-surface">
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-label={`Ver detalhes do pedido ${entry.orderId}`}
                      className="min-h-11 rounded-xs text-left text-primary underline underline-offset-4 focus-visible:outline-2"
                      onClick={(event) => {
                        event.stopPropagation();
                        event.currentTarget.focus();
                        setSelectedEntry(entry);
                      }}
                    >
                      {entry.orderId}
                    </button>
                  </td>
                  <td className="px-gutter-lg py-3.5 text-on-surface-muted">
                    {entry.origin
                      ? <FinancialBadge label={ORIGIN_LABELS[entry.origin]} style={ORIGIN_STYLES[entry.origin]} />
                      : "—"}
                  </td>
                  <td className="px-gutter-lg py-3.5 text-on-surface-muted">
                    {METHOD_LABELS[entry.method] ?? entry.method}
                  </td>
                  <td className="px-gutter-lg py-3.5">
                    <div className="flex flex-wrap gap-1">
                      <FinancialBadge label={TRANSACTION_STATUS_LABELS[entry.status]} style={STATUS_STYLES[entry.status]} />
                      {entry.disputed && <FinancialBadge label="Em disputa" style={DISPUTE_STYLE} />}
                    </div>
                  </td>
                  <td className="px-gutter-lg py-3.5 text-right font-title text-title-md text-on-surface tabular-nums">
                    {statementCurrency.format(entry.amountCents / 100)}
                    {entry.gatewayNetFormatted && entry.status === "PAID" && !entry.disputed && (
                      <span className="block font-body text-body-sm text-on-surface-muted">
                        Líquido Asaas: {entry.gatewayNetFormatted}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {selectedEntry && (
        <OrderDetailsDialog
          entry={selectedEntry}
          onClose={() => setSelectedEntry(null)}
          onSaved={() => {
            setRevision((current) => current + 1);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
