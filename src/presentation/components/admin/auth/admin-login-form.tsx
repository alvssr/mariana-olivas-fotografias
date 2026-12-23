"use client";

import { useRef, useState, type FormEvent } from "react";
import { Alert } from "../../ui/alert";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Input } from "../../ui/input";
import { PasswordInput } from "../../ui/password-input";
import { redirectToAdmin, requestAdminLogin } from "./admin-login-client";

export function AdminLoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await requestAdminLogin({ email, password });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      redirectToAdmin();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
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
        <PasswordInput
          label="Senha"
          name="password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setError(null);
          }}
          placeholder="••••••••"
          autoComplete="current-password"
          required
        />
        <Button type="submit" fullWidth loading={isSubmitting}>
          Entrar no painel
        </Button>
      </form>
    </Card>
  );
}
