"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getProposalOutputSchema, type GetProposalOutput } from "@/application/dtos/proposals";
import { Alert } from "../ui/alert";
import { Badge, type BadgeTone } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { PasswordInput } from "../ui/password-input";
import { Spinner } from "../ui/spinner";
import { formatCurrency, formatDateTime, formatDurationMinutes } from "./proposal-display-format";
import { ProposalResponsePanel } from "./proposal-response-panel";

type LoadState = "loading" | "ready" | "pin" | "not-found" | "error";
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

interface ApiErrorBody {
  error?: string;
  message?: string;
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

export function ProposalView({ proposalId }: { proposalId: string }) {
  const [proposal, setProposal] = useState<GetProposalOutput | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pinInput, setPinInput] = useState("");
  const [pin, setPin] = useState("");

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

  if (state === "loading") {
    return (
      <Card className="flex items-center gap-2 p-6 font-body text-body-sm text-on-surface-muted">
        <Spinner />
        Carregando proposta comercial...
      </Card>
    );
  }

  if (state === "pin") {
    return (
      <Card className="p-6 md:p-8">
        <form className="flex flex-col gap-4" onSubmit={submitPin}>
          <PasswordInput
            label="PIN da proposta"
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

  const statusMeta = STATUS_META[proposal.expired ? "EXPIRED" : proposal.status];
  const remainingCents = Math.max(
    0,
    proposal.totalCents - proposal.depositCents,
  );
  const eventType = proposal.event?.type ?? "Ensaio";
  const details = proposal.serviceDetails;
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
      : details ? [] : includedItems(eventType);
  const duration = formatDurationMinutes(proposal.durationMinutes);
  const serviceRows = [
    ["Categoria / ensaio", proposal.serviceType],
    ["Horário de início", details?.eventTime],
    ["Duração", duration ? `${duration} (${proposal.durationMinutes} min)` : null],
    ["Fotos incluídas", details || proposal.includedPhotos > 0 ? String(proposal.includedPhotos) : null],
    ["Valor por foto extra", proposal.extraPhotoPriceCents > 0 ? formatCurrency(proposal.extraPhotoPriceCents) : null],
    ["Valor da hora extra", proposal.extraHourPriceCents == null ? null : formatCurrency(proposal.extraHourPriceCents)],
    ["Deslocamento e adicionais", !details && proposal.travelFeeCents > 0 ? formatCurrency(proposal.travelFeeCents) : null],
    ["Prazo de entrega", !details && proposal.deadlineDays > 0 ? `${proposal.deadlineDays} dia(s)` : null],
  ].filter(([, value]) => Boolean(value));
  const scopeSections = [
    ["O que está incluído", details?.includedScope],
    ["O que não está incluído / observações", details?.excludedScope],
    ["Escopo e observações", proposal.scopeNotes],
  ].filter(([, text]) => Boolean(text));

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
        {details?.introduction ? (
          <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface-muted">
            {details.introduction}
          </p>
        ) : null}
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
          {items.length > 0 ? <Card className="flex flex-col gap-4 p-6">
            <h3 className="font-headline text-headline-sm text-on-surface">
              {details ? "Valores do pacote" : "Itens inclusos"}
            </h3>
            <ul className="flex flex-col gap-3">
              {items.map((item, index) => (
                <li
                  key={`${index}-${item}`}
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
            {details && proposal.discountCents > 0 ? (
              <p className="font-body text-body-md text-on-surface-muted">
                Desconto: {formatCurrency(proposal.discountCents)}
              </p>
            ) : null}
          </Card> : null}

          {serviceRows.length > 0 || scopeSections.length > 0 ? (
            <Card className="flex flex-col gap-4 p-6">
              <h3 className="font-headline text-headline-sm text-on-surface">
                Detalhes do serviço
              </h3>
              {serviceRows.length > 0 ? <dl className="flex flex-col gap-3 font-body text-body-md">
                {serviceRows.map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-4 border-b border-border pb-3">
                    <dt className="text-on-surface-muted">{label}</dt>
                    <dd className="text-right text-on-surface tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl> : null}
              {scopeSections.map(([label, text]) => (
                <div key={label} className="flex flex-col gap-2">
                  <h4 className="font-title text-title-md text-on-surface">{label}</h4>
                  <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface-muted">
                    {text}
                  </p>
                </div>
              ))}
            </Card>
          ) : null}

          {details ? (
            <Card className="flex flex-col gap-4 p-6">
              <h3 className="font-headline text-headline-sm text-on-surface">Prazos e entrega</h3>
              <dl className="flex flex-col gap-3 font-body text-body-md">
                <div className="flex justify-between gap-4">
                  <dt>Prazo de prévia/seleção</dt>
                  <dd className="text-right text-on-surface-muted">
                    {details.previewBusinessDays === null ? "Não informado" : `${details.previewBusinessDays} dia(s) úteis`}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>Prazo de entrega final</dt>
                  <dd className="text-right text-on-surface-muted">
                    {details.finalDeliveryBusinessDays !== null
                      ? `${details.finalDeliveryBusinessDays} dia(s) úteis`
                      : proposal.deadlineDays > 0 ? `${proposal.deadlineDays} dia(s)` : "Não informado"}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>Arquivos brutos (RAW)</dt>
                  <dd className="text-right text-on-surface-muted">{details.includesRaw ? "Inclusos" : "Não inclusos"}</dd>
                </div>
              </dl>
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
            {proposal.paymentCondition ? (
              <p className="font-body text-body-md text-on-surface-muted">Forma de pagamento: {proposal.paymentCondition}</p>
            ) : null}
            {proposal.paymentTerms && proposal.paymentTerms !== details?.balanceTerms ? (
              <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface-muted">
                {proposal.paymentTerms}
              </p>
            ) : null}
            <ul className="flex flex-col gap-2 border-t border-border pt-4 font-body text-body-sm text-on-surface-muted">
              <li>
                O aceite digital registra data e hora e confirma os termos desta
                proposta.
              </li>
              <li>
                O sinal é deduzido do valor total e reserva a data na agenda do
                estúdio.
              </li>
              {remainingCents > 0 ? (
                <li className="whitespace-pre-line break-words">
                  Condição do saldo: {details?.balanceTerms || "a combinar com o estúdio antes do ensaio ou evento."}
                </li>
              ) : null}
            </ul>
          </Card>

          {details && (details.reschedulingTerms || details.usageTerms) ? (
            <Card className="p-6">
              <details>
                <summary className="cursor-pointer font-headline text-headline-sm text-on-surface">Regras e condições</summary>
                {details.reschedulingTerms ? (
                  <div className="mt-4">
                    <h4 className="font-title text-title-md">Remarcação e chuva em externas</h4>
                    <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface-muted">{details.reschedulingTerms}</p>
                  </div>
                ) : null}
                {details.usageTerms ? (
                  <div className="mt-4">
                    <h4 className="font-title text-title-md">Direitos de uso e autorização de portfólio</h4>
                    <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface-muted">{details.usageTerms}</p>
                  </div>
                ) : null}
              </details>
            </Card>
          ) : null}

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

        <ProposalResponsePanel key={proposal.id} proposal={proposal} pin={pin}
          onUpdate={(changes) => setProposal((current) =>
            current?.id === proposal.id ? { ...current, ...changes } : current,
          )}
        />
      </div>
    </div>
  );
}
