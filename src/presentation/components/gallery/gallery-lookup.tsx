"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";

export function GalleryLookup() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = code.trim();
    if (!normalized) {
      setError("Informe o código ou o link da galeria recebido.");
      return;
    }
    const segment = normalized.split("/").filter(Boolean).pop() ?? "";
    if (!segment) {
      setError("Código de galeria inválido.");
      return;
    }
    setError(null);
    router.push(`/galeria/${encodeURIComponent(segment)}`);
  }

  return (
    <Card className="flex flex-col gap-4 p-6 md:p-8">
      <div className="flex flex-col gap-1">
        <h2 className="font-headline text-headline-sm text-on-surface">
          Abrir galeria privada
        </h2>
        <p className="font-body text-body-sm text-on-surface-muted">
          Cole o link exclusivo ou o código da galeria recebido do estúdio.
        </p>
      </div>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <Input
          label="Link ou código da galeria"
          name="galleryCode"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
          placeholder="demo-private ou https://.../galeria/demo-private"
          error={error ?? undefined}
          autoComplete="off"
        />
        <Button type="submit" className="self-start">
          Continuar para o PIN
        </Button>
      </form>
    </Card>
  );
}
