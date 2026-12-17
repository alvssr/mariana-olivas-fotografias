"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        setError(payload?.message ?? "Não foi possível autenticar.");
        return;
      }
      router.replace("/admin");
      router.refresh();
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setLoading(false);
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
