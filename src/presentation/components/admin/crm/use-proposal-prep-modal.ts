"use client";

/**
 * Estado e ações do modal de preparação/envio de proposta.
 *
 * Fluxo: edita valores em centavos, valida, abre `ConfirmDialog` e só então
 * persiste via API. O envio real ocorre em `/api/admin/proposals/send`; apenas
 * sua resposta de sucesso confirma `onProposalSent` e a transição para
 * `Proposta Enviada`. Não existe envio por e-mail (apenas link/PIN/WhatsApp).
 */

import { useEffect, useMemo, useState } from "react";
import type { AdminQuoteRequest } from "@/application/dtos/admin";
import type { AdminProposal } from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { readApiErrorMessage } from "@/presentation/http/admin-client";
import {
  buildProposalPayload,
  calculateProposalTotals,
  proposalPrepValuesFrom,
  validateProposalPrep,
  type ProposalPrepValues,
} from "./proposal-prep";
import { formatCentsForInput, parseCurrencyToCents } from "./proposal-format";
import {
  createProposalRequest,
  parseCreatedProposal,
  parseSentProposal,
  parseUpdatedProposal,
  sendProposalRequest,
  updateProposalRequest,
} from "./proposals-admin-api";
import {
  buildProposalPublicPath,
  buildProposalPublicUrl,
  buildProposalShareMessage,
  buildProposalWhatsAppUrl,
} from "./proposal-sharing";

export type SubmitAction = "draft" | "send";
export type MoneyField =
  | "base"
  | "extraPhoto"
  | "discount"
  | "travelFee"
  | "additionalFee"
  | "extraHour"
  | "deposit";

type MoneyCentsKey =
  | "baseValueCents"
  | "extraPhotoPriceCents"
  | "discountCents"
  | "travelFeeCents"
  | "additionalFeeCents"
  | "depositCents";

const MONEY_FIELD_TO_CENTS_KEY: Record<Exclude<MoneyField, "extraHour">, MoneyCentsKey> = {
  base: "baseValueCents",
  extraPhoto: "extraPhotoPriceCents",
  discount: "discountCents",
  travelFee: "travelFeeCents",
  additionalFee: "additionalFeeCents",
  deposit: "depositCents",
};

const SHARE_PIN_FALLBACK = "gere um novo PIN no painel";
const ERR_SAVE_PROPOSAL = "Não foi possível salvar a proposta comercial.";
const ERR_SEND_PROPOSAL = "Não foi possível enviar a proposta.";
const ERR_ISSUE_PIN = "Não foi possível gerar o PIN da proposta.";
const ERR_ISSUE_NEW_PIN = "Não foi possível gerar um novo PIN.";
const ERR_PREPARE_FAILED = "Falha ao preparar a proposta comercial.";
const ERR_ISSUE_PIN_FAILED = "Falha ao gerar um novo PIN da proposta.";
const COPY_FAILED_FEEDBACK = "Não foi possível copiar automaticamente.";

export interface ProposalAccess {
  proposalId: string;
  publicCode: string;
  pin: string;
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
   * (criação, envio ou regeneração) para exibição em memória no CRM.
   */
  onProposalAccess?: (access: ProposalAccess) => void;
}

export interface PreparedResult {
  publicCode: string;
  pin: string | null;
  status: ProposalStatus;
  link: string;
  path: string;
}

export type ProposalPrepFieldChange = <
  K extends keyof ProposalPrepValues,
>(
  field: K,
  value: ProposalPrepValues[K],
) => void;

/** Coordena o formulário, a confirmação e o retorno de envio da proposta. */
export function useProposalPrepModal({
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
  const [moneyText, setMoneyText] = useState<Record<MoneyField, string>>(
    () => ({
      base: formatCentsForInput(initialValues.baseValueCents),
      extraPhoto: formatCentsForInput(initialValues.extraPhotoPriceCents),
      discount: formatCentsForInput(initialValues.discountCents),
      travelFee: formatCentsForInput(initialValues.travelFeeCents),
      additionalFee: formatCentsForInput(initialValues.additionalFeeCents),
      extraHour: initialValues.extraHourPriceCents === null ? "" : formatCentsForInput(initialValues.extraHourPriceCents),
      deposit: formatCentsForInput(initialValues.depositCents),
    }),
  );
  const [savedProposalId, setSavedProposalId] = useState<string | null>(
    proposal?.id ?? null,
  );
  const [currentStatus, setCurrentStatus] = useState<ProposalStatus | null>(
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

  function setField<K extends keyof ProposalPrepValues>(
    field: K,
    value: ProposalPrepValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function setMoney(field: MoneyField, raw: string) {
    setMoneyText((current) => ({ ...current, [field]: raw }));
    const cents = parseCurrencyToCents(raw);
    if (field === "extraHour") {
      setField("extraHourPriceCents", raw.trim() ? cents : null);
    } else {
      setField(MONEY_FIELD_TO_CENTS_KEY[field], cents);
    }
  }

  function setDepositPercent(percentInput: number) {
    const percent = Math.min(100, Math.max(0, percentInput));
    const depositCents = Math.round((totals.totalCents * percent) / 100);
    setMoneyText((current) => ({
      ...current,
      deposit: formatCentsForInput(depositCents),
    }));
    setValues((current) => ({ ...current, depositCents }));
  }

  function requestSubmit(action: SubmitAction) {
    setError(null);
    const [firstError] = validationErrors;
    if (firstError) {
      setError(firstError);
      return;
    }
    setConfirmAction(action);
  }

  async function issuePinForSaved(proposalId: string): Promise<string | null> {
    const response = await sendProposalRequest(proposalId, true);
    if (!response.ok) {
      throw new Error(await readApiErrorMessage(response, ERR_ISSUE_PIN));
    }
    const data = await parseSentProposal(response);
    return data.pin;
  }

  async function performSave(action: SubmitAction) {
    setSubmitting(true);
    setError(null);
    setCopyFeedback(null);
    try {
      const payload = buildProposalPayload(values);
      const response = savedProposalId
        ? await updateProposalRequest(savedProposalId, payload)
        : await createProposalRequest(quote.id, payload);

      if (!response.ok) {
        setError(await readApiErrorMessage(response, ERR_SAVE_PROPOSAL));
        return;
      }

      let proposalId = savedProposalId;
      let publicCode = result?.publicCode ?? "";
      let pin: string | null = null;
      if (savedProposalId) {
        const parsed = await parseUpdatedProposal(response);
        proposalId = parsed.id;
        publicCode = parsed.publicCode;
      } else {
        const parsed = await parseCreatedProposal(response);
        proposalId = parsed.id;
        publicCode = parsed.publicCode;
        pin = parsed.pin;
        setSavedProposalId(parsed.id);
      }

      let status: ProposalStatus =
        action === "draft"
          ? (currentStatus ?? ProposalStatus.DRAFT)
          : ProposalStatus.SENT;
      let sentConfirmed = false;

      if (proposalId && action === "send") {
        const needsExplicitPin =
          currentStatus === ProposalStatus.SENT ||
          currentStatus === ProposalStatus.VIEWED;
        const sendResponse = await sendProposalRequest(
          proposalId,
          needsExplicitPin,
        );
        if (!sendResponse.ok) {
          setError(await readApiErrorMessage(sendResponse, ERR_SEND_PROPOSAL));
          return;
        }
        const sent = await parseSentProposal(sendResponse);
        pin = sent.pin;
        status = sent.status;
        sentConfirmed = true;
        if (!pin) {
          try {
            pin = await issuePinForSaved(proposalId);
          } catch (pinError) {
            setError(
              pinError instanceof Error ? pinError.message : ERR_ISSUE_PIN,
            );
          }
        }
      }

      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const path = buildProposalPublicPath(publicCode);
      setCurrentStatus(status);
      setResult({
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
      setError(caught instanceof Error ? caught.message : ERR_PREPARE_FAILED);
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
      const response = await sendProposalRequest(savedProposalId, true);
      if (!response.ok) {
        setError(await readApiErrorMessage(response, ERR_ISSUE_NEW_PIN));
        return;
      }
      const issued = await parseSentProposal(response);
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
      setError(ERR_ISSUE_PIN_FAILED);
    } finally {
      setIssuingPin(false);
    }
  }

  async function copyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(`${label} copiado.`);
    } catch {
      setCopyFeedback(COPY_FAILED_FEEDBACK);
    }
  }

  const shareMessage = result
    ? buildProposalShareMessage({
        clientName: quote.clientName,
        publicCode: result.publicCode,
        link: result.link,
        pin: result.pin ?? SHARE_PIN_FALLBACK,
      })
    : "";
  const whatsAppUrl = result
    ? buildProposalWhatsAppUrl(quote.phone, shareMessage)
    : "";
  const isDraftResult = result?.status === ProposalStatus.DRAFT;
  const draftLabel =
    currentStatus && currentStatus !== ProposalStatus.DRAFT
      ? "Salvar alterações"
      : "Salvar rascunho";

  function confirmSubmit() {
    if (confirmAction) void performSave(confirmAction);
  }

  function cancelConfirm() {
    if (!submitting) setConfirmAction(null);
  }

  return {
    values,
    moneyText,
    totals,
    validationErrors,
    savedProposalId,
    result,
    confirmAction,
    submitting,
    issuingPin,
    error,
    copyFeedback,
    isTerminal,
    isDraftResult,
    draftLabel,
    shareMessage,
    whatsAppUrl,
    setField,
    setMoney,
    setDepositPercent,
    requestSubmit,
    handleIssueNewPin,
    copyText,
    confirmSubmit,
    cancelConfirm,
  };
}
