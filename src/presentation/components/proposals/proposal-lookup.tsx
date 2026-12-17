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
      setError("Informe o código ou o link recebido.");
      return;
    }
    const segment = normalized.split("/").filter(Boolean).pop() ?? "";
    if (!segment) {
      setError("Código da proposta inválido.");
      return;
    }
    setError(null);
    router.push(`/proposta/${encodeURIComponent(segment)}`);
  }

  return (
    <Card className="flex flex-col gap-4 p-6 md:p-8">
      <div className="flex flex-col gap-1">
        <h2 className="font-headline text-headline-sm text-on-surface">
          Abrir proposta comercial
        </h2>
        <p className="font-body text-body-sm text-on-surface-muted">
          Cole o link exclusivo ou o código recebido do estúdio.
        </p>
      </div>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <Input
          label="Link ou código da proposta"
          name="proposalCode"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
          placeholder="proposal-xxxxxxxx ou https://.../proposta/proposal-xxxxxxxx"
          error={error ?? undefined}
          autoComplete="off"
        />
        <Button type="submit" className="self-start">
          Acessar proposta
        </Button>
      </form>
    </Card>
  );
}
