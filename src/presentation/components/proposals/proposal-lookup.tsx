"use client";

import { useState, type FormEvent } from "react";
import {
  getProposalOutputSchema,
  proposalLookupInputSchema,
  type GetProposalOutput,
} from "@/application/dtos/proposals";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { PasswordInput } from "../ui/password-input";
import { ProposalView } from "./proposal-view";

type LookupFieldErrors = {
  code?: string;
  pin?: string;
};

interface ProposalLookupProps {
  initialCode?: string;
  onUnlocked?: (proposal: GetProposalOutput, pin: string) => void;
}

export function ProposalLookup({
  initialCode = "",
  onUnlocked,
}: ProposalLookupProps = {}) {
  const [code, setCode] = useState(initialCode);
  const [pin, setPin] = useState("");
  const [fieldErrors, setFieldErrors] = useState<LookupFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localAccess, setLocalAccess] = useState<{
    proposal: GetProposalOutput;
    pin: string;
  } | null>(null);

  function clearFeedback() {
    setFieldErrors({});
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const parsed = proposalLookupInputSchema.safeParse({ code, pin });
    if (!parsed.success) {
      const nextErrors: LookupFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "code") nextErrors.code ??= issue.message;
        if (field === "pin") nextErrors.pin ??= issue.message;
      }
      setFieldErrors(nextErrors);
      setFormError(null);
      return;
    }

    clearFeedback();
    setSubmitting(true);
    try {
      const { code: normalizedCode, pin: normalizedPin } = parsed.data;
      const response = await fetch(
        `/api/proposals/${encodeURIComponent(normalizedCode)}`,
        {
          cache: "no-store",
          headers: normalizedPin
            ? { "x-proposal-pin": normalizedPin }
            : undefined,
        },
      );
      const body: unknown = await response.json().catch(() => null);

      if (response.status === 404) {
        setFieldErrors({
          code: "Proposta não encontrada. Confira o código recebido do estúdio.",
        });
        return;
      }
      if (response.status === 403) {
        setFieldErrors({
          pin: normalizedPin
            ? "PIN inválido. Confira os 6 caracteres recebidos do estúdio."
            : "Esta proposta exige PIN de acesso. Informe o PIN recebido do estúdio.",
        });
        return;
      }
      if (response.status === 429) {
        setFormError(
          "Muitas tentativas de PIN. Aguarde alguns minutos e tente novamente.",
        );
        return;
      }
      if (!response.ok) {
        setFormError("Não foi possível abrir a proposta. Tente novamente.");
        return;
      }

      const proposal = getProposalOutputSchema.safeParse(body);
      if (!proposal.success) {
        setFormError("Resposta inesperada ao consultar a proposta.");
        return;
      }

      const unlockedPin = normalizedPin ?? "";
      if (onUnlocked) {
        onUnlocked(proposal.data, unlockedPin);
      } else {
        setLocalAccess({ proposal: proposal.data, pin: unlockedPin });
      }
    } catch {
      setFormError(
        "Não foi possível consultar a proposta. Verifique sua conexão e tente novamente.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (localAccess) {
    return (
      <ProposalView
        proposalId={localAccess.proposal.id}
        initialPin={localAccess.pin}
        initialProposal={localAccess.proposal}
      />
    );
  }

  return (
    <Card className="flex flex-col gap-4 p-6 md:p-8">
      <div className="flex flex-col gap-1">
        <h2 className="font-headline text-headline-sm text-on-surface">
          Acompanhar proposta existente
        </h2>
        <p className="font-body text-body-sm text-on-surface-muted">
          Digite o código e o PIN recebidos do estúdio para abrir a proposta.
        </p>
      </div>
      {formError ? (
        <Alert tone="error">
          <p>{formError}</p>
        </Alert>
      ) : null}
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <Input
          label="Código da proposta"
          name="proposalCode"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            clearFeedback();
          }}
          placeholder="proposal_123abc"
          error={fieldErrors.code}
          autoComplete="off"
        />
        <PasswordInput
          label="PIN de acesso"
          name="proposalPin"
          value={pin}
          onChange={(event) => {
            setPin(event.target.value);
            clearFeedback();
          }}
          placeholder="A2B3C4"
          hint="Opcional para propostas legadas. Enviado separadamente pelo estúdio."
          error={fieldErrors.pin}
          autoComplete="one-time-code"
          maxLength={6}
        />
        <Button type="submit" className="self-start" loading={submitting}>
          Acompanhar proposta
        </Button>
      </form>
    </Card>
  );
}
