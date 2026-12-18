"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";

export function AdminLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        setError(payload?.message ?? "Não foi possível autenticar.");
        submittingRef.current = false;
        setLoading(false);
        return;
      }
      await response.json().catch(() => null);
      router.replace("/admin");
      router.refresh();
    } catch {
      submittingRef.current = false;
      setLoading(false);
      setError("Falha de conexão. Tente novamente.");
    }
  }

  return (
    <Card className="flex w-full max-w-md flex-col gap-6 p-6 md:p-8">
      <div className="flex flex-col gap-1">
        <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
          Acesso restrito
        </p>
        <h1 className="font-headline text-headline-md text-on-surface">
          Painel do estúdio
        </h1>
        <p className="font-body text-body-sm text-on-surface-muted">
          Entre com as credenciais administrativas para consultar o dashboard
          financeiro.
        </p>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <Input
          label="E-mail"
          name="email"
          type="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
          }}
          placeholder="admin@marianaolivas.com.br"
          autoComplete="username"
          required
        />
        <Input
          label="Senha"
          name="password"
          type="password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setError(null);
          }}
          placeholder="••••••••"
          autoComplete="current-password"
          required
        />
        <Button type="submit" fullWidth loading={loading}>
          Entrar no painel
        </Button>
      </form>
    </Card>
  );
}
