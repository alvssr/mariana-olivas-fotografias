"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";

export function ProposalLookup() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = code.trim();
    if (!normalized) {
      setError("Informe o código alfanumérico recebido do estúdio.");
      return;
    }
    if (!/^[a-z0-9_-]{1,128}$/i.test(normalized)) {
      setError("Código inválido. Use letras, números, hífen ou sublinhado.");
      return;
    }
    setError(null);
    router.push(`/proposta?codigo=${encodeURIComponent(normalized)}`);
  }

  return (
    <Card className="flex flex-col gap-4 p-6 md:p-8">
      <div className="flex flex-col gap-1">
        <h2 className="font-headline text-headline-sm text-on-surface">
          Acompanhar proposta existente
        </h2>
        <p className="font-body text-body-sm text-on-surface-muted">
          Digite o código alfanumérico da proposta recebido do estúdio.
        </p>
      </div>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <Input
          label="Código da proposta"
          name="proposalCode"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
          placeholder="proposal_123abc"
          error={error ?? undefined}
          autoComplete="off"
        />
        <Button type="submit" className="self-start">
          Acompanhar proposta
        </Button>
      </form>
    </Card>
  );
}
