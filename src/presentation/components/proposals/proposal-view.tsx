"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import {
  acceptProposalOutputSchema,
  counterProposalOutputSchema,
  declineProposalOutputSchema,
  getProposalOutputSchema,
  type AcceptProposalOutput,
  type CounterProposalOutput,
  type GetProposalOutput,
} from "@/application/dtos/proposals";
import { Alert } from "../ui/alert";
import { Badge, type BadgeTone } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";

type LoadState = "loading" | "ready" | "pin" | "not-found" | "error";
type PaymentChoice = "PIX" | "CREDIT_CARD";
type ProposalStatusValue = GetProposalOutput["status"];

const STATUS_META: Record<
  ProposalStatusValue,
  { label: string; tone: BadgeTone }
> = {
  DRAFT: { label: "Em preparação", tone: "muted" },
  SENT: { label: "Aguardando aceite", tone: "soft" },
  VIEWED: { label: "Aguardando aceite", tone: "soft" },
  COUNTER_PROPOSAL: { label: "Contra-proposta enviada", tone: "soft" },
  ACCEPTED: { label: "Aceita", tone: "primary" },
  DECLINED: { label: "Recusada", tone: "error" },
  EXPIRED: { label: "Expirada", tone: "error" },
  CANCELLED: { label: "Cancelada", tone: "muted" },
};

const PAYMENT_OPTIONS: Array<{
  value: PaymentChoice;
  label: string;
  description: string;
}> = [
  {
    value: "PIX",
    label: "Pix",
    description: "Confirmação imediata do sinal.",
  },
  {
    value: "CREDIT_CARD",
    label: "Cartão de crédito",
    description: "Cobrança na fatura do cartão.",
  },
];

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const emailSchema = z.email("Informe um e-mail válido.");

interface ApiErrorBody {
  error?: string;
  message?: string;
}

function formatCurrency(cents: number): string {
  return currencyFormatter.format(cents / 100);
}

function formatEventDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(date);
}

function includedItems(eventType: string): string[] {
  const normalized = eventType.toLowerCase();
  let specific = "Cobertura do evento conforme o escopo da proposta";
  if (normalized.includes("casamento")) {
    specific = "Cobertura da cerimônia e da celebração com direção editorial";
  } else if (normalized.includes("gestante")) {
    specific = "Ensaio de gestação em estúdio ou locação externa";
  } else if (normalized.includes("fam")) {
    specific = "Sessão familiar em casa ou locação externa";
  } else if (normalized.includes("retrato")) {
    specific = "Sessão individual com direção gentil de poses";
  } else if (normalized.includes("editorial")) {
    specific = "Produção editorial com direção de cena e luz";
  } else if (normalized.includes("outro")) {
    specific = "Escopo do evento conforme as preferências enviadas";
  }

  return [
    specific,
    "Direção fotográfica e curadoria editorial das imagens",
    "Tratamento de cor e entrega em alta resolução",
    "Galeria privada online com download seguro",
    "Licença de uso pessoal das imagens",
  ];
}

function createIdempotencyKey(proposalId: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `proposal-${proposalId}-${random}`.slice(0, 200);
}

export function ProposalView({ proposalId }: { proposalId: string }) {
  const [proposal, setProposal] = useState<GetProposalOutput | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pinInput, setPinInput] = useState("");
  const [pin, setPin] = useState("");

  const [paymentMethod, setPaymentMethod] = useState<PaymentChoice>("PIX");
  const [customerEmail, setCustomerEmail] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<AcceptProposalOutput | null>(null);
  const [counterMessage, setCounterMessage] = useState("");
  const [counterSending, setCounterSending] = useState(false);
  const [counterError, setCounterError] = useState<string | null>(null);
  const [counterResult, setCounterResult] =
    useState<CounterProposalOutput | null>(null);
  const [declineConfirmOpen, setDeclineConfirmOpen] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [declineError, setDeclineError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    fetch(`/api/proposals/${encodeURIComponent(proposalId)}`, {
      cache: "no-store",
      headers: pin ? { "x-proposal-pin": pin } : undefined,
      signal: controller.signal,
    })
      .then(async (response) => {
        const body: unknown = await response.json().catch(() => null);
        if (response.status === 404) {
          if (!active) return;
          setState("not-found");
          return;
        }
        if (response.status === 403 || response.status === 429) {
          if (!active) return;
          setLoadError(pin ? (body as ApiErrorBody | null)?.message ?? "Verifique o PIN informado." : null);
          setState("pin");
          return;
        }
        if (!response.ok) {
          const errorBody = (body ?? {}) as ApiErrorBody;
          throw new Error(
            errorBody.message ??
              "Não foi possível carregar a proposta comercial.",
          );
        }
        const parsed = getProposalOutputSchema.safeParse(body);
        if (!parsed.success) {
          throw new Error("Resposta inesperada ao carregar a proposta.");
        }
        if (!active) return;
        setProposal(parsed.data);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof Error && error.name === "AbortError") return;
        setLoadError(
          error instanceof Error
            ? error.message
            : "Não foi possível carregar a proposta comercial.",
        );
        setState("error");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [proposalId, attempt, pin]);

  function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPin(pinInput.trim().toUpperCase());
    retry();
  }

  function retry() {
    setLoadError(null);
    setState("loading");
    setAttempt((value) => value + 1);
  }

  async function handleAccept() {
    if (!proposal || !pin || counterSending) return;

    const email = customerEmail.trim();
    if (email && !emailSchema.safeParse(email).success) {
      setAcceptError("Informe um e-mail válido ou deixe o campo em branco.");
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey(proposal.id);
    }

    setAccepting(true);
    setAcceptError(null);

    try {
      const response = await fetch("/api/proposals/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-proposal-pin": pin },
        body: JSON.stringify({
          proposalId: proposal.id,
          paymentMethod,
          idempotencyKey: idempotencyKeyRef.current,
          ...(email ? { customerEmail: email } : {}),
        }),
      });

      const body: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const errorBody = (body ?? {}) as ApiErrorBody;
        if (response.status === 410) {
          setProposal((current) =>
            current ? { ...current, expired: true } : current,
          );
        }
        setAcceptError(
          errorBody.message ??
            "Não foi possível registrar o aceite agora. Tente novamente.",
        );
        return;
      }

      const parsed = acceptProposalOutputSchema.safeParse(body);
      if (!parsed.success) {
        setAcceptError(
          "Recebemos uma resposta inesperada do servidor. Tente novamente.",
        );
        return;
      }

      setAccepted(parsed.data);
      setProposal((current) =>
        current
          ? {
              ...current,
              status: parsed.data.proposalStatus,
              acceptedAt: new Date().toISOString(),
            }
          : current,
      );
    } catch {
      setAcceptError(
        "Falha de conexão ao registrar o aceite. Verifique sua internet e tente novamente.",
      );
    } finally {
      setAccepting(false);
    }
  }

  if (state === "loading") {
    return (
      <Card className="flex items-center gap-2 p-6 font-body text-body-sm text-on-surface-muted">
        <Spinner />
        Carregando proposta comercial...
      </Card>
    );
  }

  async function handleCounter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proposal || !pin || accepting) return;
    const message = counterMessage.trim();
    if (message.length < 10) {
      setCounterError("Descreva o ajuste desejado com pelo menos 10 caracteres.");
      return;
    }
    setCounterSending(true);
    setCounterError(null);
    try {
      const response = await fetch("/api/proposals/counter", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-proposal-pin": pin },
        body: JSON.stringify({ publicCode: proposal.publicCode, message }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 410) {
          setProposal({ ...proposal, expired: true });
        }
        setCounterError((body as ApiErrorBody | null)?.message ?? "Não foi possível enviar a contraproposta.");
        return;
      }
      const parsed = counterProposalOutputSchema.safeParse(body);
      if (!parsed.success) {
        setCounterError("Resposta inesperada ao enviar a contraproposta.");
        return;
      }
      setCounterResult(parsed.data);
      setCounterMessage("");
      setProposal({
        ...proposal,
        status: parsed.data.status,
        counterProposalMessage: parsed.data.message,
        counterProposedAt: parsed.data.counterProposedAt,
      });
    } catch {
      setCounterError("Falha de conexão ao enviar a contraproposta. Tente novamente.");
    } finally {
      setCounterSending(false);
    }
  }

  async function handleDecline() {
    if (!proposal || !pin || declining || accepting || counterSending) return;
    setDeclining(true);
    setDeclineError(null);
    try {
      const response = await fetch("/api/proposals/decline", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-proposal-pin": pin },
        body: JSON.stringify({ proposalId: proposal.id }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setDeclineError(
          (body as ApiErrorBody | null)?.message ??
            "Não foi possível registrar a recusa agora. Tente novamente.",
        );
        setDeclineConfirmOpen(false);
        return;
      }
      const parsed = declineProposalOutputSchema.safeParse(body);
      if (!parsed.success) {
        setDeclineError("Resposta inesperada ao registrar a recusa.");
        setDeclineConfirmOpen(false);
        return;
      }
      setProposal({ ...proposal, status: parsed.data.status });
      setDeclineConfirmOpen(false);
    } catch {
      setDeclineError(
        "Falha de conexão ao registrar a recusa. Verifique sua internet e tente novamente.",
      );
      setDeclineConfirmOpen(false);
    } finally {
      setDeclining(false);
    }
  }

  if (state === "pin") {
    return (
      <Card className="p-6 md:p-8">
        <form className="flex flex-col gap-4" onSubmit={submitPin}>
          <Input
            label="PIN da proposta"
            type="password"
            name="proposalPin"
            autoComplete="off"
            required
            minLength={6}
            maxLength={6}
            value={pinInput}
            error={loadError ?? undefined}
            onChange={(event) => setPinInput(event.target.value)}
            hint="Use o PIN de seis caracteres enviado pelo estúdio."
          />
          <Button type="submit" className="self-start">Abrir proposta</Button>
        </form>
      </Card>
    );
  }

  if (state === "not-found") {
    return (
      <Card className="flex flex-col items-start gap-4 p-6 md:p-8">
        <Badge tone="error">Não encontrada</Badge>
        <h2 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
          Proposta não encontrada
        </h2>
        <p className="max-w-prose font-body text-body-md text-on-surface-muted">
          O link pode estar incompleto ou a proposta não está mais disponível.
          Confira o endereço recebido por e-mail ou fale com o estúdio.
        </p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/orcamento">Solicitar novo orçamento</ButtonLink>
          <ButtonLink href="/" variant="secondary">
            Voltar ao início
          </ButtonLink>
        </div>
      </Card>
    );
  }

  if (state === "error" || !proposal) {
    return (
      <Alert title="Não foi possível carregar a proposta">
        <p>
          {loadError ??
            "Ocorreu uma instabilidade ao buscar os dados da proposta."}
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-1 self-start"
          onClick={retry}
        >
          Tentar novamente
        </Button>
      </Alert>
    );
  }

  const statusMeta = STATUS_META[proposal.status];
  const remainingCents = Math.max(
    0,
    proposal.totalCents - proposal.depositCents,
  );
  const canCounter = Boolean(pin) && !proposal.expired &&
    (proposal.status === "SENT" || proposal.status === "VIEWED");
  const canAccept = canCounter && proposal.depositCents > 0;
  const awaitingCounterReview = proposal.status === "COUNTER_PROPOSAL";
  const adminPreview = !pin && (proposal.status === "SENT" || proposal.status === "VIEWED");
  const isAccepted = proposal.status === "ACCEPTED";
  const isDeclined = proposal.status === "DECLINED";
  const eventType = proposal.event?.type ?? "Ensaio";
  const serviceType = proposal.serviceType || eventType;
  const items =
    proposal.items.length > 0
      ? proposal.items.map((item) => {
          const quantity = item.quantity > 1 ? ` (${item.quantity}x)` : "";
          const subtotal =
            item.subtotalCents > 0
              ? ` — ${formatCurrency(item.subtotalCents)}`
              : "";
          return `${item.description}${quantity}${subtotal}`;
        })
      : includedItems(eventType);
  const durationLabel =
    proposal.durationMinutes > 0
      ? proposal.durationMinutes >= 60
        ? `${Math.floor(proposal.durationMinutes / 60)}h${
            proposal.durationMinutes % 60 > 0
              ? `${String(proposal.durationMinutes % 60).padStart(2, "0")}min`
              : ""
          }`
        : `${proposal.durationMinutes}min`
      : null;
  const hasServiceDetails = Boolean(
    proposal.serviceType ||
      durationLabel ||
      proposal.includedPhotos > 0 ||
      proposal.extraPhotoPriceCents > 0 ||
      proposal.travelFeeCents > 0 ||
      proposal.deadlineDays > 0 ||
      proposal.scopeNotes ||
      proposal.paymentCondition ||
      proposal.paymentTerms,
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4 border-b border-border pb-6">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
            Proposta #{proposal.id}
          </span>
        </div>
        <h2 className="text-balance font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
          {proposal.title}
        </h2>
        <div className="flex flex-wrap gap-x-6 gap-y-1 font-body text-body-md text-on-surface-muted">
          <span>{eventType}</span>
          {proposal.event ? (
            <>
              <span>{formatEventDate(proposal.event.date)}</span>
              <span>{proposal.event.location}</span>
            </>
          ) : null}
          <span>Válida até {formatDateTime(proposal.expiresAt)}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          <Card className="flex flex-col gap-4 p-6">
            <h3 className="font-headline text-headline-sm text-on-surface">
              Itens inclusos
            </h3>
            <ul className="flex flex-col gap-3">
              {items.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-3 border-t border-border pt-3 font-body text-body-md text-on-surface first:border-t-0 first:pt-0"
                >
                  <span
                    aria-hidden="true"
                    className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>

          {hasServiceDetails ? (
            <Card className="flex flex-col gap-4 p-6">
              <h3 className="font-headline text-headline-sm text-on-surface">
                Detalhes do serviço e pagamento
              </h3>
              <dl className="flex flex-col gap-3 font-body text-body-md">
                {proposal.serviceType ? (
                  <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                    <dt className="text-on-surface-muted">Categoria / ensaio</dt>
                    <dd className="text-right text-on-surface">{serviceType}</dd>
                  </div>
                ) : null}
                {durationLabel ? (
                  <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                    <dt className="text-on-surface-muted">Duração</dt>
                    <dd className="text-on-surface tabular-nums">{durationLabel}</dd>
                  </div>
                ) : null}
                {proposal.includedPhotos > 0 ? (
                  <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                    <dt className="text-on-surface-muted">Fotos incluídas</dt>
                    <dd className="text-on-surface tabular-nums">
                      {proposal.includedPhotos}
                    </dd>
                  </div>
                ) : null}
                {proposal.extraPhotoPriceCents > 0 ? (
                  <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                    <dt className="text-on-surface-muted">Valor por foto extra</dt>
                    <dd className="text-on-surface tabular-nums">
                      {formatCurrency(proposal.extraPhotoPriceCents)}
                    </dd>
                  </div>
                ) : null}
                {proposal.travelFeeCents > 0 ? (
                  <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                    <dt className="text-on-surface-muted">
                      Deslocamento e adicionais
                    </dt>
                    <dd className="text-on-surface tabular-nums">
                      {formatCurrency(proposal.travelFeeCents)}
                    </dd>
                  </div>
                ) : null}
                {proposal.deadlineDays > 0 ? (
                  <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                    <dt className="text-on-surface-muted">Prazo de entrega</dt>
                    <dd className="text-on-surface tabular-nums">
                      {proposal.deadlineDays} dia(s)
                    </dd>
                  </div>
                ) : null}
                {proposal.paymentCondition ? (
                  <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                    <dt className="text-on-surface-muted">
                      Forma de pagamento
                    </dt>
                    <dd className="text-right text-on-surface">
                      {proposal.paymentCondition}
                    </dd>
                  </div>
                ) : null}
              </dl>
              {proposal.scopeNotes ? (
                <div className="flex flex-col gap-2 border-t border-border pt-4">
                  <h4 className="font-title text-title-md text-on-surface">
                    Escopo e observações
                  </h4>
                  <p className="whitespace-pre-line font-body text-body-md text-on-surface-muted">
                    {proposal.scopeNotes}
                  </p>
                </div>
              ) : null}
              {proposal.paymentTerms ? (
                <div className="flex flex-col gap-2 border-t border-border pt-4">
                  <h4 className="font-title text-title-md text-on-surface">
                    Instruções de pagamento
                  </h4>
                  <p className="whitespace-pre-line font-body text-body-md text-on-surface-muted">
                    {proposal.paymentTerms}
                  </p>
                </div>
              ) : null}
            </Card>
          ) : null}

          <Card className="flex flex-col gap-4 p-6">
            <h3 className="font-headline text-headline-sm text-on-surface">
              Resumo do contrato e sinal
            </h3>
            <dl className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                <dt className="font-body text-body-md text-on-surface-muted">
                  Valor total do pacote
                </dt>
                <dd className="font-title text-title-md text-on-surface tabular-nums">
                  {formatCurrency(proposal.totalCents)}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                <dt className="font-body text-body-md text-on-surface-muted">
                  Sinal para reserva da data
                </dt>
                <dd className="font-title text-title-md text-primary tabular-nums">
                  {formatCurrency(proposal.depositCents)}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="font-body text-body-md text-on-surface-muted">
                  Saldo restante
                </dt>
                <dd className="font-title text-title-md text-on-surface tabular-nums">
                  {formatCurrency(remainingCents)}
                </dd>
              </div>
            </dl>
            <ul className="flex flex-col gap-2 border-t border-border pt-4 font-body text-body-sm text-on-surface-muted">
              <li>
                O aceite digital registra data e hora e confirma os termos desta
                proposta.
              </li>
              <li>
                O sinal é deduzido do valor total e reserva a data na agenda do
                estúdio.
              </li>
              <li>
                O saldo restante é combinado diretamente com o estúdio antes do
                ensaio ou evento.
              </li>
            </ul>
          </Card>

          {proposal.event?.notes ? (
            <Card className="flex flex-col gap-3 p-6">
              <h3 className="font-headline text-headline-sm text-on-surface">
                Preferências registradas
              </h3>
              <p className="whitespace-pre-line font-body text-body-md text-on-surface-muted">
                {proposal.event.notes}
              </p>
            </Card>
          ) : null}
        </div>

        <aside className="flex flex-col gap-4 lg:col-span-5 lg:sticky lg:top-28">
          <Card className="flex flex-col gap-5 p-6">
            <div className="flex flex-col gap-1">
              <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
                Investimento
              </p>
              <p className="font-display text-headline-lg text-on-surface tabular-nums">
                {formatCurrency(proposal.totalCents)}
              </p>
              <p className="font-body text-body-sm text-on-surface-muted">
                Sinal de {formatCurrency(proposal.depositCents)} para confirmar
                a reserva.
              </p>
            </div>

            {isAccepted ? (
              <div className="flex flex-col gap-4 border-t border-border pt-5">
                <Alert tone="info" title="Aceite confirmado">
                  <p>
                    {proposal.acceptedAt
                      ? `Sua proposta foi aceita em ${formatDateTime(proposal.acceptedAt)}.`
                      : "Sua proposta já foi aceita."}{" "}
                    O estúdio entrará em contato com os próximos passos da
                    reserva.
                  </p>
                </Alert>

                {accepted ? (
                  <>
                    <dl className="flex flex-col gap-2 font-body text-body-sm text-on-surface-muted">
                      <div className="flex items-center justify-between gap-3">
                        <dt>Pedido</dt>
                        <dd className="break-all text-on-surface tabular-nums">
                          {accepted.orderId}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt>Transação</dt>
                        <dd className="break-all text-on-surface tabular-nums">
                          {accepted.transactionId}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt>Sinal</dt>
                        <dd className="text-on-surface tabular-nums">
                          {formatCurrency(accepted.amountCents)}
                        </dd>
                      </div>
                    </dl>
                    {accepted.duplicate ? (
                      <p className="font-body text-body-sm text-on-surface-muted">
                        Este aceite já havia sido registrado — nenhuma nova
                        cobrança foi gerada.
                      </p>
                    ) : null}
                    {accepted.checkoutUrl ? (
                      <ButtonLink
                        href={accepted.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        size="lg"
                        fullWidth
                      >
                        Ir para o pagamento
                      </ButtonLink>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : canAccept ? (
              <div className="flex flex-col gap-4 border-t border-border pt-5">
                <fieldset className="flex flex-col gap-3">
                  <legend className="font-title text-title-md text-on-surface">
                    Forma de pagamento do sinal
                  </legend>
                  <div className="flex flex-col gap-2">
                    {PAYMENT_OPTIONS.map((option) => {
                      const selected = paymentMethod === option.value;
                      return (
                        <label
                          key={option.value}
                          className={cn(
                            "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-sm border p-3 transition-colors duration-200 focus-within:ring-2 focus-within:ring-primary",
                            selected
                              ? "border-primary bg-soft-highlight"
                              : "border-border bg-surface hover:border-primary",
                          )}
                        >
                          <input
                            type="radio"
                            name="paymentMethod"
                            value={option.value}
                            checked={selected}
                            onChange={() => {
                              setPaymentMethod(option.value);
                              setAcceptError(null);
                            }}
                            className="mt-0.5 size-4 accent-primary"
                          />
                          <span className="flex flex-col">
                            <span className="font-title text-title-md text-on-surface">
                              {option.label}
                            </span>
                            <span className="font-body text-body-sm text-on-surface-muted">
                              {option.description}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <Input
                  label="E-mail para recibo (opcional)"
                  name="customerEmail"
                  type="email"
                  value={customerEmail}
                  onChange={(event) => {
                    setCustomerEmail(event.target.value);
                    setAcceptError(null);
                  }}
                  autoComplete="email"
                  placeholder="voce@email.com"
                  hint="Usado apenas para enviar o comprovante do sinal."
                />

                {acceptError ? (
                  <Alert tone="error">
                    <p>{acceptError}</p>
                  </Alert>
                ) : null}

                <Button
                  size="lg"
                  fullWidth
                  loading={accepting}
                  disabled={counterSending}
                  onClick={handleAccept}
                >
                  {accepting
                    ? "Registrando aceite..."
                    : `Aceitar e pagar ${formatCurrency(proposal.depositCents)}`}
                </Button>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Ao aceitar, você concorda com os termos desta proposta e
                  autoriza a emissão da cobrança do sinal.
                </p>
              </div>
            ) : awaitingCounterReview || adminPreview ? null : (
              <div className="border-t border-border pt-5">
                {proposal.expired || proposal.status === "EXPIRED" ? (
                  <Alert tone="error" title="Proposta expirada">
                    <p>
                      Esta proposta expirou em{" "}
                      {formatDateTime(proposal.expiresAt)}. Fale com o estúdio
                      para emitir uma nova versão.
                    </p>
                  </Alert>
                ) : isDeclined ? (
                  <Alert tone="error" title="Proposta recusada">
                    <p>
                      Sua recusa foi registrada e o estúdio foi informado. Se
                      quiser retomar, fale com a Mariana para emitir uma nova
                      proposta.
                    </p>
                  </Alert>
                ) : proposal.depositCents === 0 ? (
                  <Alert tone="info" title="Proposta sem sinal">
                    <p>
                      Esta proposta não possui sinal configurado. Combine o
                      aceite diretamente com o estúdio.
                    </p>
                  </Alert>
                ) : proposal.status === "DRAFT" ? (
                  <Alert tone="info" title="Proposta em preparação">
                    <p>
                      Esta proposta ainda está em preparação e não pode ser
                      aceita neste momento.
                    </p>
                  </Alert>
                ) : (
                  <Alert tone="info" title="Proposta indisponível">
                    <p>
                      Esta proposta não está mais disponível para aceite. Fale
                      com o estúdio para mais detalhes.
                    </p>
                  </Alert>
                )}
              </div>
            )}
          </Card>
          {awaitingCounterReview ? (
            <Alert tone="info" title="Contraproposta enviada">
              <p>{counterResult?.message ?? proposal.counterProposalMessage}</p>
              <p>O estúdio vai analisar seu pedido.</p>
            </Alert>
          ) : canCounter ? (
            <Card className="p-6">
              <form className="flex flex-col gap-4" onSubmit={handleCounter}>
                <Textarea
                  label="Ajustes solicitados"
                  name="counterProposalMessage"
                  required
                  minLength={10}
                  maxLength={2000}
                  value={counterMessage}
                  onChange={(event) => {
                    setCounterMessage(event.target.value);
                    setCounterError(null);
                  }}
                />
                <Button type="submit" variant="secondary" loading={counterSending} disabled={accepting}>
                  Enviar contraproposta
                </Button>
              </form>
            </Card>
          ) : null}
          {counterError ? <Alert tone="error">{counterError}</Alert> : null}
          {declineError ? <Alert tone="error">{declineError}</Alert> : null}
          {canCounter && !awaitingCounterReview ? (
            <Card className="flex flex-col gap-3 p-6">
              <p className="font-body text-body-sm text-on-surface-muted">
                Não deseja seguir com esta proposta? Registre sua recusa e o
                estúdio será avisado imediatamente.
              </p>
              <Button
                variant="danger"
                className="min-h-11"
                disabled={accepting || counterSending || declining}
                onClick={() => {
                  setDeclineError(null);
                  setDeclineConfirmOpen(true);
                }}
              >
                Recusar proposta
              </Button>
            </Card>
          ) : null}
        </aside>
      </div>

      <ConfirmDialog
        open={declineConfirmOpen}
        title="Recusar proposta?"
        description="Ao recusar, a proposta será marcada como recusada e o lead será movido para Perdido no CRM do estúdio."
        confirmLabel="Confirmar recusa"
        cancelLabel="Cancelar"
        tone="danger"
        loading={declining}
        onConfirm={() => void handleDecline()}
        onCancel={() => {
          if (!declining) setDeclineConfirmOpen(false);
        }}
      />
    </div>
  );
}
