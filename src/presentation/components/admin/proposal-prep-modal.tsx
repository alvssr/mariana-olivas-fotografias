"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { AdminQuoteRequest } from "@/application/dtos/admin";
import {
  adminProposalSchema,
  createProposalOutputSchema,
  sendProposalOutputSchema,
  type AdminProposal,
} from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { Alert } from "../ui/alert";
import { Badge, type BadgeTone } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import {
  buildProposalPayload,
  buildProposalPublicPath,
  buildProposalPublicUrl,
  buildProposalShareMessage,
  buildProposalWhatsAppUrl,
  calculateProposalTotals,
  formatCents,
  formatCentsForInput,
  parseCurrencyToCents,
  proposalPrepValuesFrom,
  validateProposalPrep,
  type ProposalPrepValues,
} from "./proposal-prep";

type SubmitAction = "draft" | "send";
type MoneyField = "base" | "extraPhoto" | "discount" | "travelFee" | "deposit";

const PAYMENT_CONDITIONS = [
  "Pix",
  "Cartão de crédito",
  "Cartão de débito",
  "Boleto",
  "Entrada/Sinal + saldo na entrega",
  "Parcelamento",
];

const STATUS_LABEL: Record<string, { label: string; tone: BadgeTone }> = {
  DRAFT: { label: "Rascunho", tone: "muted" },
  SENT: { label: "Enviada", tone: "soft" },
  VIEWED: { label: "Visualizada", tone: "soft" },
  COUNTER_PROPOSAL: { label: "Contraproposta", tone: "soft" },
  ACCEPTED: { label: "Aceita", tone: "primary" },
  DECLINED: { label: "Recusada", tone: "error" },
  EXPIRED: { label: "Expirada", tone: "error" },
  CANCELLED: { label: "Cancelada", tone: "muted" },
};

const eventDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

async function readError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as
    | { message?: string }
    | null;
  return body?.message ?? fallback;
}

export interface ProposalPrepModalProps {
  quote: AdminQuoteRequest;
  proposal: AdminProposal | null;
  onClose: () => void;
  /** Chamado após salvar/vincular um rascunho, sem mover o card no CRM. */
  onSaved: () => Promise<void> | void;
  /** Chamado somente após a resposta de sucesso do envio real da proposta. */
  onProposalSent?: () => Promise<void> | void;
  /**
   * Recebe o código público e o PIN em claro sempre que um PIN é emitido
   * (criação, envio ou regeneração) para persistência na sessão admin.
   */
  onProposalAccess?: (access: {
    proposalId: string;
    publicCode: string;
    pin: string;
  }) => void;
}

interface PreparedResult {
  id: string;
  publicCode: string;
  pin: string | null;
  status: string;
  link: string;
  path: string;
}

export function ProposalPrepModal({
  quote,
  proposal,
  onClose,
  onSaved,
  onProposalSent,
  onProposalAccess,
}: ProposalPrepModalProps) {
  const initialValues = useMemo(
    () => proposalPrepValuesFrom(quote, proposal),
    [proposal, quote],
  );
  const [values, setValues] = useState<ProposalPrepValues>(initialValues);
  const [moneyText, setMoneyText] = useState<Record<MoneyField, string>>({
    base: formatCentsForInput(initialValues.baseValueCents),
    extraPhoto: formatCentsForInput(initialValues.extraPhotoPriceCents),
    discount: formatCentsForInput(initialValues.discountCents),
    travelFee: formatCentsForInput(initialValues.travelFeeCents),
    deposit: formatCentsForInput(initialValues.depositCents),
  });
  const [savedProposalId, setSavedProposalId] = useState<string | null>(
    proposal?.id ?? null,
  );
  const [currentStatus, setCurrentStatus] = useState<string | null>(
    proposal?.status ?? null,
  );
  const [result, setResult] = useState<PreparedResult | null>(null);
  const [confirmAction, setConfirmAction] = useState<SubmitAction | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [issuingPin, setIssuingPin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const totals = calculateProposalTotals(values);
  const validationErrors = useMemo(
    () => validateProposalPrep(values),
    [values],
  );
  const isTerminal =
    currentStatus === ProposalStatus.ACCEPTED ||
    currentStatus === ProposalStatus.DECLINED ||
    currentStatus === ProposalStatus.EXPIRED ||
    currentStatus === ProposalStatus.CANCELLED;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting && confirmAction === null) {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [confirmAction, onClose, submitting]);

  function setMoney(field: MoneyField, raw: string, centsKey: keyof ProposalPrepValues) {
    setMoneyText((current) => ({ ...current, [field]: raw }));
    setValues((current) => ({
      ...current,
      [centsKey]: parseCurrencyToCents(raw),
    }));
  }

  function requestSubmit(action: SubmitAction) {
    setError(null);
    if (validationErrors.length > 0) {
      setError(validationErrors[0]!);
      return;
    }
    setConfirmAction(action);
  }

  async function issuePinForSaved(proposalId: string): Promise<string | null> {
    const response = await fetch("/api/admin/proposals/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposalId, issuePin: true }),
    });
    if (!response.ok) {
      throw new Error(
        await readError(response, "Não foi possível gerar o PIN da proposta."),
      );
    }
    const data = sendProposalOutputSchema.parse(await response.json());
    return data.pin;
  }

  async function performSave(action: SubmitAction) {
    setSubmitting(true);
    setError(null);
    setCopyFeedback(null);
    try {
      const payload = buildProposalPayload(values);
      const response = savedProposalId
        ? await fetch(`/api/admin/proposals/${encodeURIComponent(savedProposalId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/admin/proposals", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...payload,
              quoteRequestId: quote.id,
            }),
          });

      if (!response.ok) {
        setError(
          await readError(
            response,
            "Não foi possível salvar a proposta comercial.",
          ),
        );
        return;
      }

      let proposalId = savedProposalId;
      let publicCode = result?.publicCode ?? "";
      let pin: string | null = null;
      if (savedProposalId) {
        const parsed = adminProposalSchema.parse(await response.json());
        proposalId = parsed.id;
        publicCode = parsed.publicCode;
      } else {
        const parsed = createProposalOutputSchema.parse(await response.json());
        proposalId = parsed.id;
        publicCode = parsed.publicCode;
        pin = parsed.pin;
        setSavedProposalId(parsed.id);
      }

      let status: string =
        action === "draft"
          ? currentStatus ?? ProposalStatus.DRAFT
          : ProposalStatus.SENT;
      let sentConfirmed = false;

      if (proposalId && action === "send") {
        const needsExplicitPin =
          currentStatus === ProposalStatus.SENT ||
          currentStatus === ProposalStatus.VIEWED;
        const sendResponse = await fetch("/api/admin/proposals/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            proposalId,
            issuePin: needsExplicitPin,
          }),
        });
        if (!sendResponse.ok) {
          setError(
            await readError(sendResponse, "Não foi possível enviar a proposta."),
          );
          return;
        }
        const sent = sendProposalOutputSchema.parse(await sendResponse.json());
        pin = sent.pin;
        status = sent.status;
        sentConfirmed = true;
        if (!pin) {
          try {
            pin = await issuePinForSaved(proposalId);
          } catch (pinError) {
            setError(
              pinError instanceof Error
                ? pinError.message
                : "Não foi possível gerar o PIN da proposta.",
            );
          }
        }
      }

      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const path = buildProposalPublicPath(publicCode);
      setCurrentStatus(status);
      setResult({
        id: proposalId ?? "",
        publicCode,
        pin,
        status,
        path,
        link: origin ? buildProposalPublicUrl(publicCode, origin) : path,
      });
      if (proposalId && pin) {
        onProposalAccess?.({ proposalId, publicCode, pin });
      }
      if (sentConfirmed) {
        if (onProposalSent) {
          await onProposalSent();
        } else {
          await onSaved();
        }
      } else {
        await onSaved();
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Falha ao preparar a proposta comercial.",
      );
    } finally {
      setSubmitting(false);
      setConfirmAction(null);
    }
  }

  async function handleIssueNewPin() {
    if (!savedProposalId || issuingPin) return;
    setIssuingPin(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/proposals/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposalId: savedProposalId, issuePin: true }),
      });
      if (!response.ok) {
        setError(await readError(response, "Não foi possível gerar um novo PIN."));
        return;
      }
      const issued = sendProposalOutputSchema.parse(await response.json());
      setResult((current) =>
        current
          ? { ...current, pin: issued.pin, status: issued.status }
          : current,
      );
      if (issued.pin) {
        onProposalAccess?.({
          proposalId: savedProposalId,
          publicCode: result?.publicCode ?? "",
          pin: issued.pin,
        });
      }
    } catch {
      setError("Falha ao gerar um novo PIN da proposta.");
    } finally {
      setIssuingPin(false);
    }
  }

  async function copyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(`${label} copiado.`);
    } catch {
      setCopyFeedback("Não foi possível copiar automaticamente.");
    }
  }

  const shareMessage = result
    ? buildProposalShareMessage({
        clientName: quote.clientName,
        publicCode: result.publicCode,
        link: result.link,
        pin: result.pin ?? "gere um novo PIN no painel",
      })
    : "";
  const whatsAppUrl = result
    ? buildProposalWhatsAppUrl(quote.phone, shareMessage)
    : "";
  const isDraftResult = result?.status === ProposalStatus.DRAFT;

  const draftLabel = currentStatus && currentStatus !== ProposalStatus.DRAFT
    ? "Salvar alterações"
    : "Salvar rascunho";

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-on-surface/45 p-4 md:p-8"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="proposal-prep-title"
        className="my-4 w-full max-w-4xl rounded-sm border border-border bg-surface p-5 shadow-xl md:p-8"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div className="flex flex-col gap-1">
            <p className="font-label text-label-sm uppercase tracking-[0.2em] text-on-surface-muted">
              {quote.clientName} · {quote.eventType}
            </p>
            <h2
              id="proposal-prep-title"
              className="font-headline text-headline-md text-on-surface"
            >
              {proposal || savedProposalId
                ? "Editar / Enviar proposta"
                : "Preparar proposta"}
            </h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              {eventDateFormatter.format(new Date(quote.eventDate))} ·{" "}
              {quote.location}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-11"
            disabled={submitting}
            onClick={onClose}
          >
            Fechar
          </Button>
        </header>

        {error ? (
          <Alert tone="error" className="mt-4">
            {error}
          </Alert>
        ) : null}

        {result ? (
          <section
            aria-label="Proposta pronta para envio"
            className="mt-5 flex flex-col gap-4 rounded-sm border border-primary/40 bg-soft-highlight p-4"
          >
            <div className="flex flex-wrap items-center gap-3">
              <Badge
                tone={STATUS_LABEL[result.status]?.tone ?? "soft"}
              >
                {STATUS_LABEL[result.status]?.label ?? result.status}
              </Badge>
              <p className="font-title text-title-md text-on-surface">
                Proposta {result.publicCode} pronta para compartilhar
              </p>
            </div>

            <dl className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded-sm border border-border bg-surface p-3">
                <dt className="font-body text-body-sm text-on-surface-muted">
                  Código público
                </dt>
                <dd className="break-all font-title text-title-md text-on-surface tabular-nums">
                  {result.publicCode}
                </dd>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="mt-2 min-h-11"
                  onClick={() => void copyText("Código", result.publicCode)}
                >
                  Copiar código
                </Button>
              </div>
              <div className="rounded-sm border border-border bg-surface p-3">
                <dt className="font-body text-body-sm text-on-surface-muted">
                  PIN do cliente
                </dt>
                <dd className="font-title text-title-md text-on-surface tabular-nums">
                  {result.pin ?? "Não emitido"}
                </dd>
                {result.pin ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="mt-2 min-h-11"
                    onClick={() => void copyText("PIN", result.pin!)}
                  >
                    Copiar PIN
                  </Button>
                ) : isDraftResult ? (
                  <p className="mt-2 font-body text-body-sm text-on-surface-muted">
                    O PIN será emitido ao enviar a proposta.
                  </p>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="mt-2 min-h-11"
                    loading={issuingPin}
                    disabled={isTerminal}
                    onClick={() => void handleIssueNewPin()}
                  >
                    Gerar novo PIN
                  </Button>
                )}
              </div>
              <div className="rounded-sm border border-border bg-surface p-3">
                <dt className="font-body text-body-sm text-on-surface-muted">
                  Link de acompanhamento
                </dt>
                <dd className="break-all font-body text-body-sm text-primary">
                  {result.link}
                </dd>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="min-h-11"
                    onClick={() => void copyText("Link", result.link)}
                  >
                    Copiar link
                  </Button>
                  <ButtonLink
                    href={result.path}
                    target="_blank"
                    rel="noreferrer"
                    size="sm"
                    variant="ghost"
                    className="min-h-11"
                  >
                    Abrir proposta
                  </ButtonLink>
                </div>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                className="min-h-11"
                onClick={() =>
                  void copyText("Mensagem completa", shareMessage)
                }
              >
                Copiar link / código / PIN
              </Button>
              <ButtonLink
                href={whatsAppUrl}
                target="_blank"
                rel="noreferrer"
                size="sm"
                variant="secondary"
                className="min-h-11"
              >
                Enviar por WhatsApp
              </ButtonLink>
            </div>
            {copyFeedback ? (
              <p role="status" className="font-body text-body-sm text-on-surface">
                {copyFeedback}
              </p>
            ) : null}
          </section>
        ) : null}

        <form
          className="mt-5 flex flex-col gap-6"
          onSubmit={(event: FormEvent<HTMLFormElement>) => event.preventDefault()}
          noValidate
        >
          <section className="flex flex-col gap-4">
            <h3 className="font-title text-title-md text-on-surface">
              Detalhes do serviço
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <Input
                  label="Título/pacote"
                  name="proposalTitle"
                  value={values.title}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                  required
                  maxLength={200}
                  autoFocus
                />
              </div>
              <Input
                label="Categoria / tipo de ensaio"
                name="serviceType"
                value={values.serviceType}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    serviceType: event.target.value,
                  }))
                }
                maxLength={120}
              />
              <Input
                label="Data do evento"
                name="eventDate"
                value={eventDateFormatter.format(new Date(quote.eventDate))}
                readOnly
                disabled
                hint="Definida no lead recebido pelo formulário."
              />
              <Input
                label="Local"
                name="eventLocation"
                value={quote.location}
                readOnly
                disabled
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Duração (min)"
                  name="durationMinutes"
                  type="number"
                  min={0}
                  max={1440}
                  value={values.durationMinutes}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      durationMinutes: Number(event.target.value) || 0,
                    }))
                  }
                />
                <Input
                  label="Fotos incluídas"
                  name="includedPhotos"
                  type="number"
                  min={0}
                  max={10000}
                  value={values.includedPhotos}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      includedPhotos: Number(event.target.value) || 0,
                    }))
                  }
                />
              </div>
              <Input
                label="Prazo de entrega (dias)"
                name="deadlineDays"
                type="number"
                min={0}
                max={3650}
                value={values.deadlineDays}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    deadlineDays: Number(event.target.value) || 0,
                  }))
                }
              />
              <Input
                label="Validade da proposta"
                name="expiresAt"
                type="date"
                value={values.expiresAt}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    expiresAt: event.target.value,
                  }))
                }
                required
              />
              <div className="md:col-span-2">
                <Textarea
                  label="Escopo / observações detalhadas"
                  name="scopeNotes"
                  value={values.scopeNotes}
                  maxLength={2000}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      scopeNotes: event.target.value,
                    }))
                  }
                />
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-4 border-t border-border pt-5">
            <h3 className="font-title text-title-md text-on-surface">
              Valores
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Input
                label="Valor base (R$)"
                name="baseValue"
                inputMode="decimal"
                value={moneyText.base}
                onChange={(event) =>
                  setMoney("base", event.target.value, "baseValueCents")
                }
                placeholder="0,00"
                required
              />
              <Input
                label="Valor por foto extra (R$)"
                name="extraPhotoPrice"
                inputMode="decimal"
                value={moneyText.extraPhoto}
                onChange={(event) =>
                  setMoney(
                    "extraPhoto",
                    event.target.value,
                    "extraPhotoPriceCents",
                  )
                }
                placeholder="0,00"
              />
              <Input
                label="Taxa de deslocamento/adicionais (R$)"
                name="travelFee"
                inputMode="decimal"
                value={moneyText.travelFee}
                onChange={(event) =>
                  setMoney("travelFee", event.target.value, "travelFeeCents")
                }
                placeholder="0,00"
              />
              <Input
                label="Desconto (R$)"
                name="discount"
                inputMode="decimal"
                value={moneyText.discount}
                onChange={(event) =>
                  setMoney("discount", event.target.value, "discountCents")
                }
                placeholder="0,00"
              />
              <Input
                label="Sinal / entrada (R$)"
                name="deposit"
                inputMode="decimal"
                value={moneyText.deposit}
                onChange={(event) =>
                  setMoney("deposit", event.target.value, "depositCents")
                }
                placeholder="0,00"
              />
              <Input
                label="Sinal (%)"
                name="depositPercent"
                type="number"
                min={0}
                max={100}
                value={
                  totals.totalCents > 0
                    ? Math.round(
                        (Math.min(values.depositCents, totals.totalCents) /
                          totals.totalCents) *
                          100,
                      )
                    : 0
                }
                onChange={(event) => {
                  const percent = Math.min(
                    100,
                    Math.max(0, Number(event.target.value) || 0),
                  );
                  const depositCents = Math.round(
                    (totals.totalCents * percent) / 100,
                  );
                  setMoneyText((current) => ({
                    ...current,
                    deposit: formatCentsForInput(depositCents),
                  }));
                  setValues((current) => ({ ...current, depositCents }));
                }}
              />
              <div className="flex flex-col justify-center gap-1 rounded-sm border border-primary/30 bg-soft-highlight p-3">
                <p className="font-body text-body-sm text-on-surface-muted">
                  Total calculado em tempo real
                </p>
                <p className="font-title text-title-md text-on-surface tabular-nums">
                  {formatCents(totals.totalCents)}
                </p>
                <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                  Subtotal {formatCents(totals.subtotalCents)} · Saldo{" "}
                  {formatCents(totals.remainingCents)}
                </p>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-4 border-t border-border pt-5">
            <h3 className="font-title text-title-md text-on-surface">
              Formas de pagamento
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="paymentCondition"
                  className="font-sans text-label-md text-on-surface"
                >
                  Condição de pagamento
                </label>
                <select
                  id="paymentCondition"
                  name="paymentCondition"
                  value={values.paymentCondition}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      paymentCondition: event.target.value,
                    }))
                  }
                  className="min-h-11 w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {Array.from(
                    new Set([...PAYMENT_CONDITIONS, values.paymentCondition]),
                  )
                    .filter(Boolean)
                    .map((condition) => (
                      <option key={condition} value={condition}>
                        {condition}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex flex-col justify-end">
                <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                  Sinal configurado: {formatCents(values.depositCents)} (
                  {totals.totalCents > 0
                    ? Math.round((values.depositCents / totals.totalCents) * 100)
                    : 0}
                  % do total)
                </p>
              </div>
              <div className="md:col-span-2">
                <Textarea
                  label="Instruções de pagamento"
                  name="paymentTerms"
                  value={values.paymentTerms}
                  maxLength={1000}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      paymentTerms: event.target.value,
                    }))
                  }
                  placeholder="Ex.: Sinal de 30% via Pix para reserva da data; saldo em até 2x na entrega."
                />
              </div>
            </div>
          </section>

          {validationErrors.length > 0 ? (
            <p className="font-body text-body-sm text-on-surface-muted">
              {validationErrors[0]}
            </p>
          ) : null}

          <footer className="flex flex-wrap justify-end gap-3 border-t border-border pt-5">
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={submitting}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              loading={submitting && confirmAction === "draft"}
              disabled={submitting || isTerminal}
              onClick={() => requestSubmit("draft")}
            >
              {draftLabel}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              loading={submitting && confirmAction === "send"}
              disabled={submitting || isTerminal}
              onClick={() => requestSubmit("send")}
            >
              Gerar e enviar proposta
            </Button>
          </footer>
        </form>

        {submitting ? (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 font-body text-body-sm text-on-surface-muted"
          >
            <Spinner /> Salvando proposta...
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction === "send"
            ? "Confirmar envio da proposta?"
            : "Confirmar salvamento da proposta?"
        }
        description={
          confirmAction === "send"
            ? `A proposta de ${quote.clientName} no valor de ${formatCents(totals.totalCents)} será gerada/atualizada, enviada e o lead será movido para "Proposta Enviada".`
            : `A proposta de ${quote.clientName} no valor de ${formatCents(totals.totalCents)} será salva como rascunho/atualização e vinculada ao lead, sem mover o card no CRM.`
        }
        confirmLabel={confirmAction === "send" ? "Confirmar envio" : "Confirmar"}
        cancelLabel="Cancelar"
        loading={submitting}
        onConfirm={() => {
          if (confirmAction) void performSave(confirmAction);
        }}
        onCancel={() => {
          if (!submitting) setConfirmAction(null);
        }}
      />
    </div>
  );
}
