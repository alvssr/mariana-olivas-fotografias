"use client";

import { useEffect, useState } from "react";
import type { FinancialDashboard } from "@/application/dtos/admin";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { Alert } from "../ui/alert";
import { ORIGIN_LABELS } from "./dashboard-chart-data";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const STATUS_OPTIONS: Array<{ value: TransactionStatus; label: string }> = [
  { value: TransactionStatus.PAID, label: "Liquidado" },
  { value: TransactionStatus.PENDING, label: "Pendente" },
  { value: TransactionStatus.AUTHORIZED, label: "Autorizado" },
  { value: TransactionStatus.REFUNDED, label: "Reembolsado" },
  { value: TransactionStatus.FAILED, label: "Falhou" },
  { value: TransactionStatus.CANCELLED, label: "Cancelado" },
];

const METHOD_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: PaymentMethod.PIX, label: "Pix" },
  { value: PaymentMethod.CREDIT_CARD, label: "Cartão de crédito" },
  { value: PaymentMethod.DEBIT_CARD, label: "Cartão de débito" },
  { value: PaymentMethod.BOLETO, label: "Boleto" },
];

const ORIGIN_OPTIONS: Array<{ value: OrderType; label: string }> = [
  { value: OrderType.PACKAGE, label: ORIGIN_LABELS.PACKAGE! },
  { value: OrderType.EXTRA_PHOTOS, label: ORIGIN_LABELS.EXTRA_PHOTOS! },
  { value: OrderType.ALBUM, label: ORIGIN_LABELS.ALBUM! },
];

const STATUS_LABELS: Record<TransactionStatus, string> = Object.fromEntries(
  STATUS_OPTIONS.map((option) => [option.value, option.label]),
) as Record<TransactionStatus, string>;

const METHOD_LABELS: Record<PaymentMethod, string> = Object.fromEntries(
  METHOD_OPTIONS.map((option) => [option.value, option.label]),
) as Record<PaymentMethod, string>;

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
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [origin, setOrigin] = useState("");
  const [entries, setEntries] = useState(statement);
  const [limit, setLimit] = useState(statementLimit);
  const [truncated, setTruncated] = useState(statementTruncated);
  const [failed, setFailed] = useState(false);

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
  }, [status, method, origin]);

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
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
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
            {METHOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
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
                <tr key={entry.id} className="hover:bg-background">
                  <td className="px-gutter-lg py-3.5 text-on-surface-muted tabular-nums">
                    {dateFormatter.format(new Date(entry.createdAt))}
                  </td>
                  <td className="px-gutter-lg py-3.5 font-medium text-on-surface">
                    {entry.orderId}
                  </td>
                  <td className="px-gutter-lg py-3.5 text-on-surface-muted">
                    {entry.origin
                      ? (ORIGIN_LABELS[entry.origin] ?? entry.origin)
                      : "—"}
                  </td>
                  <td className="px-gutter-lg py-3.5 text-on-surface-muted">
                    {METHOD_LABELS[entry.method] ?? entry.method}
                  </td>
                  <td className="px-gutter-lg py-3.5">
                    <span
                      className={
                        entry.status === TransactionStatus.PAID
                          ? "rounded-xs bg-soft-highlight px-2.5 py-1 font-label text-label-sm text-on-soft-highlight"
                          : "rounded-xs border border-border bg-surface-subtle px-2.5 py-1 font-label text-label-sm text-on-surface-muted"
                      }
                    >
                      {STATUS_LABELS[entry.status] ?? entry.status}
                    </span>
                  </td>
                  <td className="px-gutter-lg py-3.5 text-right font-title text-title-md text-on-surface tabular-nums">
                    {brl.format(entry.amountCents / 100)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
