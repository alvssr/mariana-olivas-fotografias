"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  listAdminProposalsOutputSchema,
  sendProposalOutputSchema,
  type ListAdminProposalsOutput,
  type AdminProposal,
} from "@/application/dtos/proposals";
import type { AdminQuoteRequest } from "@/application/dtos/admin";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { Alert } from "../ui/alert";
import { Badge, type BadgeTone } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import {
  cardProposalCtaLabel,
  isProposalPrepColumn,
  shouldOpenProposalModalOnMove,
} from "./proposal-prep";
import { ProposalPrepModal } from "./proposal-prep-modal";
import { readProposalPinCache, saveProposalPin } from "./proposal-pin-cache";

interface ColumnDefinition {
  status: QuoteRequestStatus;
  label: string;
  next: Array<{ status: QuoteRequestStatus; label: string }>;
  highlight?: boolean;
}

const COLUMNS: ColumnDefinition[] = [
  {
    status: QuoteRequestStatus.NEW,
    label: "Novo Orçamento",
    next: [
      { status: QuoteRequestStatus.IN_REVIEW, label: "Iniciar análise" },
      { status: QuoteRequestStatus.LOST, label: "Perder" },
    ],
  },
  {
    status: QuoteRequestStatus.IN_REVIEW,
    label: "Em Análise",
    next: [
      { status: QuoteRequestStatus.PROPOSAL_SENT, label: "Proposta enviada" },
      { status: QuoteRequestStatus.LOST, label: "Perder" },
    ],
  },
  {
    status: QuoteRequestStatus.PROPOSAL_SENT,
    label: "Proposta Enviada",
    next: [
      { status: QuoteRequestStatus.WON, label: "Marcar ganho" },
      { status: QuoteRequestStatus.LOST, label: "Perder" },
    ],
    highlight: true,
  },
  {
    status: QuoteRequestStatus.WON,
    label: "Ganho",
    next: [],
  },
  {
    status: QuoteRequestStatus.LOST,
    label: "Perdido",
    next: [],
  },
];

const STATUS_TONE: Record<QuoteRequestStatus, BadgeTone> = {
  [QuoteRequestStatus.NEW]: "soft",
  [QuoteRequestStatus.IN_REVIEW]: "soft",
  [QuoteRequestStatus.PROPOSAL_SENT]: "primary",
  [QuoteRequestStatus.WON]: "primary",
  [QuoteRequestStatus.LOST]: "muted",
};

const currencyFormatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function formatDate(value: string): string {
  return dateFormatter.format(new Date(value));
}

function relativeCreated(value: string): string {
  const created = new Date(value).getTime();
  const diffMs = Date.now() - created;
  if (Number.isNaN(diffMs)) return "";
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 1) return "Agora";
  if (hours < 24) return `Há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Ontem";
  if (days < 30) return `Há ${days} dias`;
  return formatDate(value);
}

async function errorMessage(response: Response, fallback: string) {
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
  } | null;
  return payload?.message ?? fallback;
}

/**
 * Normaliza o termo de busca preservando a grafia para exibição:
 * remove espaços nas pontas e `#` inicial colado com o protocolo.
 */
function normalizeLeadQuery(value: string): string {
  return value.trim().replace(/^#+\s*/, "").trim();
}

function normalizeForMatch(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "");
}

function matchesLeadQuery(quote: AdminQuoteRequest, query: string): boolean {
  const needle = normalizeForMatch(normalizeLeadQuery(query));
  if (!needle) return true;
  const haystacks = [quote.id, quote.clientName, quote.email];
  return haystacks.some((field) =>
    normalizeForMatch(field).includes(needle),
  );
}

export function CrmKanban() {
  const router = useRouter();
  const [quotes, setQuotes] = useState<AdminQuoteRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [proposalData, setProposalData] = useState<ListAdminProposalsOutput | null>(null);
  const [proposalModalQuote, setProposalModalQuote] = useState<AdminQuoteRequest | null>(null);
  const [pendingMoveStatus, setPendingMoveStatus] = useState<QuoteRequestStatus | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [proposalPins, setProposalPins] = useState<Record<string, string>>(
    () => readProposalPinCache(),
  );
  const [hiddenPins, setHiddenPins] = useState<Record<string, boolean>>({});
  const [regeneratingPinId, setRegeneratingPinId] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const loadQuotes = useCallback((signal?: AbortSignal) => Promise.all([
    fetch("/api/admin/quotes", { cache: "no-store", signal }),
    fetch("/api/admin/proposals", { cache: "no-store", signal }),
  ])
    .then(async ([response, proposalsResponse]) => {
      if (signal?.aborted) return;
      if (response.status === 401 || proposalsResponse.status === 401) {
        router.replace("/admin/login");
        router.refresh();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(
            response,
            "Não foi possível carregar as solicitações de orçamento.",
          ),
        );
        return;
      }
      const payload = (await response.json()) as {
        items: AdminQuoteRequest[];
      };
      if (signal?.aborted) return;
      setQuotes(payload.items);
      if (!proposalsResponse.ok) {
        setProposalData(null);
        setError(await errorMessage(proposalsResponse, "Não foi possível carregar as métricas de propostas."));
        return;
      }
      const proposals = listAdminProposalsOutputSchema.parse(await proposalsResponse.json());
      if (!signal?.aborted) setProposalData(proposals);
    })
    .catch(() => {
      if (signal?.aborted) return;
      setProposalData(null);
      setError("Falha ao carregar o CRM.");
    })
    .finally(() => {
      if (!signal?.aborted) setLoading(false);
    }), [router]);

  useEffect(() => {
    const controller = new AbortController();
    void loadQuotes(controller.signal);
    return () => controller.abort();
  }, [loadQuotes]);

  const proposalsById = useMemo(() =>
    new Map(proposalData?.items.map((proposal) => [proposal.id, proposal])), [proposalData]);

  const displayQuery = normalizeLeadQuery(searchQuery);
  const isFiltering = displayQuery.length > 0;

  const filteredQuotes = useMemo(
    () => quotes.filter((quote) => matchesLeadQuery(quote, searchQuery)),
    [quotes, searchQuery],
  );

  const grouped = useMemo(() => {
    const map = new Map<QuoteRequestStatus, AdminQuoteRequest[]>();
    for (const column of COLUMNS) map.set(column.status, []);
    for (const quote of filteredQuotes) {
      map.get(quote.status)?.push(quote);
    }
    for (const column of COLUMNS) {
      map.get(column.status)?.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    }
    return map;
  }, [filteredQuotes]);

  const activeCount = quotes.filter(
    (quote) =>
      quote.status !== QuoteRequestStatus.WON &&
      quote.status !== QuoteRequestStatus.LOST,
  ).length;

  function clearSearch() {
    setSearchQuery("");
  }

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setCopiedKey(null);
    }
  }

  const handleProposalAccess = useCallback(
    (access: { proposalId: string; publicCode: string; pin: string }) => {
      saveProposalPin(access.proposalId, access.pin);
      setProposalPins((current) => ({
        ...current,
        [access.proposalId]: access.pin,
      }));
      setHiddenPins((current) => ({ ...current, [access.proposalId]: false }));
    },
    [],
  );

  async function regeneratePin(proposal: AdminProposal) {
    if (regeneratingPinId) return;
    setRegeneratingPinId(proposal.id);
    setError(null);
    try {
      const response = await fetch("/api/admin/proposals/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposalId: proposal.id, issuePin: true }),
      });
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(
            response,
            "Não foi possível gerar um novo PIN da proposta.",
          ),
        );
        return;
      }
      const issued = sendProposalOutputSchema.parse(await response.json());
      if (!issued.pin) {
        setError("Não foi possível gerar um novo PIN da proposta.");
        return;
      }
      handleProposalAccess({
        proposalId: proposal.id,
        publicCode: proposal.publicCode,
        pin: issued.pin,
      });
    } catch {
      setError("Falha ao gerar um novo PIN da proposta.");
    } finally {
      setRegeneratingPinId(null);
    }
  }

  function openProposalModal(
    quote: AdminQuoteRequest,
    moveTarget: QuoteRequestStatus | null = null,
  ) {
    setPendingMoveStatus(moveTarget);
    setProposalModalQuote(quote);
  }

  function closeProposalModal() {
    // Fechar/cancelar o modal nunca deve alterar a coluna original do lead.
    setProposalModalQuote(null);
    setPendingMoveStatus(null);
  }

  async function handleProposalSaved() {
    await loadQuotes();
  }

  async function handleProposalSent() {
    const sentQuoteId = proposalModalQuote?.id;
    const targetStatus = pendingMoveStatus ?? QuoteRequestStatus.PROPOSAL_SENT;
    setPendingMoveStatus(null);
    if (sentQuoteId) {
      // Transição local somente depois da resposta de sucesso do envio real.
      setQuotes((current) =>
        current.map((quote) =>
          quote.id === sentQuoteId
            ? { ...quote, status: targetStatus }
            : quote,
        ),
      );
    }
    await loadQuotes();
  }

  async function moveQuote(quote: AdminQuoteRequest, status: QuoteRequestStatus) {
    const proposal = proposalsById.get(quote.linkedProposalId ?? "");
    if (
      shouldOpenProposalModalOnMove(
        status,
        proposal ? proposal.status : null,
      )
    ) {
      openProposalModal(quote, status);
      return;
    }
    const id = quote.id;
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch("/api/admin/quotes/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quoteRequestId: id, status }),
      });
      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(
            response,
            "Não foi possível movimentar a solicitação.",
          ),
        );
        return;
      }
      const updated = (await response.json()) as {
        id: string;
        status: QuoteRequestStatus;
      };
      setQuotes((current) =>
        current.map((quote) =>
          quote.id === updated.id ? { ...quote, status: updated.status } : quote,
        ),
      );
    } catch {
      setError("Falha de conexão ao movimentar a solicitação.");
    } finally {
      setBusyId(null);
    }
  }

  const modalProposal: AdminProposal | null = proposalModalQuote
    ? proposalsById.get(proposalModalQuote.linkedProposalId ?? "") ?? null
    : null;

  return (
    <div className="flex flex-col gap-gutter-md p-5 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
          {activeCount} lead(s) ativo(s) · {quotes.length} no total
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id="crm-lead-search"
            name="crm-lead-search"
            type="search"
            aria-label="Buscar lead por protocolo, nome ou e-mail"
            placeholder="Buscar por protocolo, nome ou e-mail..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="w-64 max-w-full"
          />
          {searchQuery.length > 0 || isFiltering ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearSearch}
            >
              Limpar
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={loading}
            onClick={() => {
              setLoading(true);
              setError(null);
              void loadQuotes();
            }}
          >
            Atualizar
          </Button>
        </div>
      </div>

      {isFiltering ? (
        <p
          role="status"
          aria-live="polite"
          className="font-body text-body-sm text-on-surface-muted tabular-nums"
        >
          {filteredQuotes.length === 1
            ? `1 resultado para "${displayQuery}"`
            : `${filteredQuotes.length} resultados para "${displayQuery}"`}
        </p>
      ) : null}

      {error ? <Alert tone="error">{error}</Alert> : null}

      {proposalData ? (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ["Pipeline aberto", currencyFormatter.format(proposalData.metrics.openValueCents / 100)],
            ["Valor das propostas aceitas", currencyFormatter.format(proposalData.metrics.closedRevenueCents / 100)],
            ["Ticket médio", currencyFormatter.format(proposalData.metrics.averageTicketCents / 100)],
            ["Conversão", `${proposalData.metrics.conversionRatePct}%`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-sm border border-border bg-surface p-3">
              <dt className="font-body text-body-sm text-on-surface-muted">{label}</dt>
              <dd className="font-title text-title-md tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {loading && quotes.length === 0 ? (
        <Card className="flex items-center justify-center gap-3 p-8 font-body text-body-md text-on-surface-muted">
          <Spinner />
          Carregando CRM...
        </Card>
      ) : quotes.length === 0 ? (
        <Card className="p-6 font-body text-body-md text-on-surface-muted">
          Nenhuma solicitação de orçamento registrada ainda. Os leads enviados
          pelo formulário público aparecerão aqui.
        </Card>
      ) : (
        <div className="overflow-x-auto pb-2">
          <div className="grid grid-cols-1 items-start gap-gutter-md md:grid-cols-2 xl:min-w-[1120px] xl:grid-cols-5">
            {COLUMNS.map((column) => {
              const items = grouped.get(column.status) ?? [];
              return (
                <section
                  key={column.status}
                  aria-label={column.label}
                  className={cn(
                    "flex flex-col gap-3 rounded-sm border p-3",
                    column.highlight
                      ? "border-primary bg-soft-highlight"
                      : "border-border bg-surface-subtle",
                  )}
                >
                  <header
                    className={cn(
                      "flex items-center justify-between gap-2 border-b px-1 pb-2",
                      column.highlight
                        ? "border-primary/20"
                        : "border-border",
                    )}
                  >
                    <h2
                      className={cn(
                        "font-title text-title-md",
                        column.highlight
                          ? "text-on-soft-highlight"
                          : "text-on-surface",
                      )}
                    >
                      {column.label}
                    </h2>
                    <span
                      className={cn(
                        "rounded-xs border px-2 py-0.5 font-label text-label-sm tabular-nums",
                        column.highlight
                          ? "border-primary bg-primary text-on-primary"
                          : "border-border bg-surface text-on-surface-muted",
                      )}
                    >
                      {items.length}
                    </span>
                  </header>

                  {items.length === 0 ? (
                    <p className="px-1 py-3 font-body text-body-sm text-on-surface-muted">
                      Nenhum lead nesta etapa.
                    </p>
                  ) : (
                    items.map((quote) => {
                      const busy = busyId === quote.id;
                      const proposal = proposalsById.get(quote.linkedProposalId ?? "");
                      const canPrepare = isProposalPrepColumn(column.status);
                      const proposalPin = proposal ? proposalPins[proposal.id] : undefined;
                      const pinHidden = proposal ? hiddenPins[proposal.id] === true : false;
                      const codeCopyKey = `proposal-code:${proposal?.id ?? ""}`;
                      const pinCopyKey = `proposal-pin:${proposal?.id ?? ""}`;
                      return (
                        <article
                          key={quote.id}
                          data-protocol={quote.id}
                          role={canPrepare ? "button" : undefined}
                          tabIndex={canPrepare ? 0 : undefined}
                          aria-label={
                            canPrepare
                              ? `${cardProposalCtaLabel(Boolean(proposal))} — ${quote.clientName}`
                              : undefined
                          }
                          onClick={(event) => {
                            if (!canPrepare) return;
                            if (
                              (event.target as HTMLElement).closest(
                                "a,button,input,select,textarea",
                              )
                            ) {
                              return;
                            }
                            openProposalModal(quote);
                          }}
                          onKeyDown={(event) => {
                            if (!canPrepare) return;
                            if (event.target !== event.currentTarget) return;
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              openProposalModal(quote);
                            }
                          }}
                          className={cn(
                            "flex flex-col gap-2 rounded-sm border bg-surface p-3.5",
                            column.highlight
                              ? "border-primary/40"
                              : "border-border",
                            canPrepare && "cursor-pointer",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-label text-label-sm uppercase tracking-wider text-primary">
                              {quote.eventType}
                            </span>
                            <Badge tone={STATUS_TONE[quote.status]}>
                              {column.label}
                            </Badge>
                          </div>
                          <div className="flex items-center justify-between gap-2 rounded-xs border border-border bg-surface-subtle px-2 py-1">
                            <span
                              className="min-w-0 break-all font-body text-body-sm text-on-surface"
                              title={`Protocolo ${quote.id}`}
                            >
                              <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-muted">
                                Protocolo{" "}
                              </span>
                              <span className="tabular-nums">{quote.id}</span>
                            </span>
                            <button
                              type="button"
                              aria-label={`Copiar protocolo ${quote.id}`}
                              title="Copiar protocolo"
                              onClick={(event) => {
                                event.stopPropagation();
                                void copyText(`protocol:${quote.id}`, quote.id);
                              }}
                              className="shrink-0 rounded-xs border border-border bg-surface px-2 py-1 font-label text-label-sm text-primary transition-colors hover:bg-soft-highlight focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                            >
                              {copiedKey === `protocol:${quote.id}` ? "Copiado" : "Copiar"}
                            </button>
                          </div>
                          {proposal ? (
                            <div
                              data-proposal-block={proposal.id}
                              className="flex flex-col gap-2 rounded-xs border border-border bg-surface-subtle p-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className="min-w-0 break-all font-body text-body-sm text-on-surface"
                                  title={`Código público ${proposal.publicCode}`}
                                >
                                  <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-muted">
                                    Proposta{" "}
                                  </span>
                                  <span
                                    data-proposal-code={proposal.id}
                                    className="font-semibold tabular-nums"
                                  >
                                    {proposal.publicCode}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Copiar código da proposta ${proposal.publicCode}`}
                                  title="Copiar código da proposta"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void copyText(codeCopyKey, proposal.publicCode);
                                  }}
                                  className="shrink-0 rounded-xs border border-border bg-surface px-2 py-1 font-label text-label-sm text-primary transition-colors hover:bg-soft-highlight focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                                >
                                  {copiedKey === codeCopyKey ? "Copiado" : "Copiar"}
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-body text-body-sm text-on-surface tabular-nums">
                                  <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-muted">
                                    PIN de acesso{" "}
                                  </span>
                                  <span
                                    data-proposal-pin={proposal.id}
                                    className="font-semibold"
                                  >
                                    {proposalPin
                                      ? pinHidden
                                        ? "••••••"
                                        : proposalPin
                                      : "—"}
                                  </span>
                                </span>
                                {proposalPin ? (
                                  <span className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      aria-label={`${pinHidden ? "Mostrar" : "Ocultar"} PIN de ${proposal.publicCode}`}
                                      title={pinHidden ? "Mostrar PIN" : "Ocultar PIN"}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        setHiddenPins((current) => ({
                                          ...current,
                                          [proposal.id]: !pinHidden,
                                        }));
                                      }}
                                      className="rounded-xs border border-border bg-surface px-2 py-1 font-label text-label-sm text-primary transition-colors hover:bg-soft-highlight focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                                    >
                                      {pinHidden ? "Mostrar" : "Ocultar"}
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Copiar PIN de ${proposal.publicCode}`}
                                      title="Copiar PIN"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        void copyText(pinCopyKey, proposalPin);
                                      }}
                                      className="rounded-xs border border-border bg-surface px-2 py-1 font-label text-label-sm text-primary transition-colors hover:bg-soft-highlight focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                                    >
                                      {copiedKey === pinCopyKey ? "Copiado" : "Copiar"}
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`${proposal.status === "DRAFT" ? "Gerar" : "Regenerar"} PIN de ${proposal.publicCode}`}
                                    title="Gerar novo PIN para a proposta"
                                    disabled={regeneratingPinId === proposal.id}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void regeneratePin(proposal);
                                    }}
                                    className="shrink-0 rounded-xs border border-border bg-surface px-2 py-1 font-label text-label-sm text-primary transition-colors hover:bg-soft-highlight focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:cursor-wait disabled:opacity-60"
                                  >
                                    {regeneratingPinId === proposal.id
                                      ? "Gerando..."
                                      : proposal.status === "DRAFT"
                                        ? "Gerar PIN"
                                        : "Regenerar PIN"}
                                  </button>
                                )}
                              </div>
                              {!proposalPin ? (
                                <p className="font-body text-body-sm text-on-surface-muted">
                                  PIN protegido nesta sessão. Gere um novo PIN para
                                  exibir e compartilhar.
                                </p>
                              ) : null}
                              <dl className="flex flex-col gap-1 border-t border-border pt-2">
                                <div className="flex items-center justify-between gap-2">
                                  <dt className="font-body text-body-sm text-on-surface-muted">
                                    Valor total
                                  </dt>
                                  <dd
                                    data-proposal-total={proposal.id}
                                    className="font-label text-label-md text-on-surface tabular-nums"
                                  >
                                    {currencyFormatter.format(proposal.totalCents / 100)}
                                  </dd>
                                </div>
                                {proposal.depositCents > 0 ? (
                                  <div className="flex items-center justify-between gap-2">
                                    <dt className="font-body text-body-sm text-on-surface-muted">
                                      Sinal / entrada
                                    </dt>
                                    <dd
                                      data-proposal-deposit={proposal.id}
                                      className="font-body text-body-sm text-on-surface tabular-nums"
                                    >
                                      {currencyFormatter.format(proposal.depositCents / 100)}
                                    </dd>
                                  </div>
                                ) : null}
                              </dl>
                            </div>
                          ) : null}
                          <h3 className="font-title text-title-md text-on-surface">
                            {quote.clientName}
                          </h3>
                          <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                            {formatDate(quote.eventDate)} · {quote.location}
                          </p>
                          {quote.message ? (
                            <p className="line-clamp-2 font-body text-body-sm text-on-surface-muted">
                              {quote.message}
                            </p>
                          ) : null}

                          <div className="flex flex-col gap-1 border-t border-border pt-2 font-body text-body-sm text-on-surface-muted">
                            <a
                              href={`mailto:${quote.email}`}
                              className="truncate hover:text-primary hover:underline"
                            >
                              {quote.email}
                            </a>
                            <span className="tabular-nums">{quote.phone}</span>
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                            <span className="font-body text-body-sm text-on-surface-muted">
                              {relativeCreated(quote.createdAt)}
                            </span>
                            {quote.linkedProposalId ? (
                              <a
                                href={`/proposta/${encodeURIComponent(quote.linkedProposalId)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="font-label text-label-sm text-primary hover:underline"
                              >
                                Ver proposta
                              </a>
                            ) : null}
                          </div>

                          {proposal?.counterProposalMessage ? (
                            <p className="whitespace-pre-wrap break-words font-body text-body-sm text-on-surface">
                              {proposal.counterProposalMessage}
                            </p>
                          ) : null}

                          {proposal && proposal.status !== "CANCELLED" && proposal.status !== "DRAFT" ? (
                            <a
                              className="break-all text-body-sm text-primary underline"
                              href={`/proposta/${encodeURIComponent(proposal.publicCode)}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Link do cliente · {proposal.publicCode}
                            </a>
                          ) : null}

                          {canPrepare ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="min-h-11 w-full"
                              disabled={busyId !== null && !busy}
                              onClick={() => openProposalModal(quote)}
                            >
                              {cardProposalCtaLabel(Boolean(proposal))}
                            </Button>
                          ) : null}

                          {column.next.length > 0 ? (
                            <div className="flex flex-col gap-2 border-t border-border pt-2">
                              {column.next.map((transition) => (
                                <Button
                                  key={transition.status}
                                  type="button"
                                  size="sm"
                                  variant={
                                    transition.status ===
                                    QuoteRequestStatus.LOST
                                      ? "ghost"
                                      : "secondary"
                                  }
                                  className="min-h-11 w-full"
                                  loading={busy}
                                  disabled={busyId !== null && !busy}
                                  onClick={() =>
                                    void moveQuote(quote, transition.status)
                                  }
                                >
                                  {transition.label}
                                </Button>
                              ))}
                            </div>
                          ) : null}
                        </article>
                      );
                    })
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {proposalModalQuote ? (
        <ProposalPrepModal
          key={proposalModalQuote.id}
          quote={proposalModalQuote}
          proposal={modalProposal}
          onClose={closeProposalModal}
          onSaved={handleProposalSaved}
          onProposalSent={handleProposalSent}
          onProposalAccess={handleProposalAccess}
        />
      ) : null}
    </div>
  );
}
