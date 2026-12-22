"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { changeAdminPasswordInputSchema } from "@/application/dtos/admin-profile";
import type { SiteContentOutput } from "@/application/dtos/site-content";
import { SITE_CONTENT_LIMITS } from "@/domain/entities/site-content";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { AdminHttpError, assertAdminResponse, HTTP_UNAUTHORIZED } from "./admin-http";

type FormKind = "contact" | "password";

const ENDPOINTS: Record<FormKind, string> = {
  contact: "/api/admin/site-content",
  password: "/api/admin/profile/password",
};

/** Mantém as edições de contato e a troca de senha em ações independentes. */
export function AdminProfileForm({ studio }: { studio: SiteContentOutput["studio"] }) {
  const router = useRouter();
  const [saving, setSaving] = useState<FormKind | null>(null);
  const [feedback, setFeedback] = useState<{ form: FormKind; error: boolean; message: string } | null>(null);

  async function save(event: FormEvent<HTMLFormElement>, form: FormKind) {
    event.preventDefault();
    const element = event.currentTarget;
    const values = Object.fromEntries(new FormData(element));
    if (form === "password") {
      const parsed = changeAdminPasswordInputSchema.safeParse(values);
      if (!parsed.success) {
        setFeedback({ form, error: true, message: parsed.error.issues[0]?.message ?? "Senha inválida." });
        return;
      }
    }
    setSaving(form);
    setFeedback(null);
    const fallback = form === "password" ? "Não foi possível trocar a senha." : "Não foi possível salvar o contato.";
    try {
      const response = await fetch(ENDPOINTS[form], {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      await assertAdminResponse(response, fallback);
      if (form === "password") {
        element.reset();
        router.replace("/admin/login");
        router.refresh();
        return;
      }
      setFeedback({ form, error: false, message: "Contato atualizado." });
    } catch (cause) {
      if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) {
        router.replace("/admin/login");
        router.refresh();
        return;
      }
      setFeedback({ form, error: true, message: cause instanceof AdminHttpError ? cause.message : fallback });
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="grid max-w-5xl items-start gap-gutter-md p-5 md:p-8 lg:grid-cols-2">
      <Card className="p-gutter-lg">
        <form method="post" onSubmit={(event) => void save(event, "contact")} className="flex flex-col gap-4">
          <h2 className="font-headline text-headline-md">Contato do estúdio</h2>
          <Input label="Nome do estúdio" name="studioName" defaultValue={studio.name} required maxLength={SITE_CONTENT_LIMITS.studioName} />
          <Input label="E-mail público" name="studioEmail" type="email" defaultValue={studio.email} required maxLength={SITE_CONTENT_LIMITS.studioEmail} />
          <Input label="WhatsApp" name="studioWhatsApp" type="tel" defaultValue={studio.whatsapp ? `+${studio.whatsapp}` : ""}
            maxLength={30} hint="Inclua o código do país e o DDD, por exemplo +55 11 …" />
          {feedback?.form === "contact" && <Alert tone={feedback.error ? "error" : "info"}>{feedback.message}</Alert>}
          <Button type="submit" disabled={saving !== null} loading={saving === "contact"} className="self-start">Salvar contato</Button>
        </form>
      </Card>
      <Card className="p-gutter-lg">
        <form method="post" onSubmit={(event) => void save(event, "password")} className="flex flex-col gap-4">
          <h2 className="font-headline text-headline-md">Senha de acesso</h2>
          <Input label="Senha atual" name="currentPassword" type="password" autoComplete="current-password" required maxLength={1024} />
          <Input label="Nova senha" name="newPassword" type="password" autoComplete="new-password" required minLength={15} maxLength={1024}
            hint="Use ao menos 15 caracteres. Após a troca, entre novamente com a nova senha." />
          {feedback?.form === "password" && <Alert tone="error">{feedback.message}</Alert>}
          <Button type="submit" disabled={saving !== null} loading={saving === "password"} className="self-start">Trocar senha</Button>
        </form>
      </Card>
    </div>
  );
}
