"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { changeAdminPasswordInputSchema } from "@/application/dtos/admin-profile";
import type { SiteContentOutput } from "@/application/dtos/site-content";
import { SITE_CONTENT_LIMITS } from "@/domain/entities/site-content";
import { formatPhoneBr } from "@/domain/value-objects/phone";
import { Alert } from "../../ui/alert";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Input } from "../../ui/input";
import { PasswordInput } from "../../ui/password-input";
import { AdminHttpError, assertAdminResponse, HTTP_UNAUTHORIZED } from "@/presentation/http/admin-client";

/** Formata o WhatsApp sem remover o DDI exigido pelo cadastro. */
function formatStudioWhatsApp(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length > 2 && digits.length <= 13) {
    return `+55 ${formatPhoneBr(digits.slice(2))}`;
  }
  // shortcut: demais DDIs usam apenas o prefixo +; adote máscaras por país se necessário.
  return `+${digits}`;
}

async function saveProfileSection(path: string, values: Record<string, unknown>, fallback: string) {
  const response = await fetch(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
  await assertAdminResponse(response, fallback);
}

/** Salva o contato e, quando solicitada, a nova senha pelo mesmo formulário. */
export function AdminProfileForm({ studio }: { studio: SiteContentOutput["studio"] }) {
  const router = useRouter();
  const [whatsapp, setWhatsApp] = useState(() => formatStudioWhatsApp(studio.whatsapp ?? ""));
  const [savedContact, setSavedContact] = useState(() => ({
    studioName: studio.name,
    studioEmail: studio.email,
    studioWhatsApp: whatsapp,
  }));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const {
      studioName, studioEmail, studioWhatsApp, currentPassword, newPassword, confirmNewPassword,
    } = Object.fromEntries(new FormData(form));
    const contact = {
      studioName: String(studioName ?? "").trim(),
      studioEmail: String(studioEmail ?? "").trim(),
      studioWhatsApp: String(studioWhatsApp ?? ""),
    };
    const password = newPassword || confirmNewPassword
      ? changeAdminPasswordInputSchema.safeParse({ currentPassword, newPassword, confirmNewPassword })
      : null;
    if (password && !password.success) {
      setFeedback({ error: true, message: password.error.issues[0]?.message ?? "Senha inválida." });
      return;
    }

    const contactChanged = contact.studioName !== savedContact.studioName
      || contact.studioEmail !== savedContact.studioEmail
      || contact.studioWhatsApp !== savedContact.studioWhatsApp;
    setSaving(true);
    setFeedback(null);
    let fallback = "Não foi possível salvar o contato.";
    let contactSaved = false;
    try {
      if (contactChanged) {
        await saveProfileSection("/api/admin/site-content", contact, fallback);
        setSavedContact(contact);
        contactSaved = true;
      }
      // shortcut: o contato pode ser salvo antes da senha; use uma transação se o perfil exigir gravação atômica.
      if (password) {
        fallback = "Não foi possível trocar a senha.";
        await saveProfileSection("/api/admin/profile/password", password.data, fallback);
        form.reset();
        router.replace("/admin/login");
        router.refresh();
        return;
      }
      setFeedback({ error: false, message: contactSaved ? "Perfil atualizado." : "Nenhuma alteração para salvar." });
    } catch (cause) {
      if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) {
        router.replace("/admin/login");
        router.refresh();
        return;
      }
      const message = cause instanceof AdminHttpError ? cause.message : fallback;
      setFeedback({ error: true, message: contactSaved ? `Contato atualizado. ${message}` : message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form method="post" onSubmit={save} className="grid max-w-5xl items-start gap-gutter-md p-5 md:p-8 lg:grid-cols-2">
      <Card className="flex flex-col gap-4 p-gutter-lg">
        <h2 className="font-headline text-headline-md">Contato do estúdio</h2>
        <Input label="Nome do estúdio" name="studioName" defaultValue={studio.name} required maxLength={SITE_CONTENT_LIMITS.studioName} />
        <Input label="E-mail público" name="studioEmail" type="email" defaultValue={studio.email} required maxLength={SITE_CONTENT_LIMITS.studioEmail} />
        <Input label="WhatsApp" name="studioWhatsApp" type="tel" autoComplete="tel"
          value={whatsapp} onChange={(event) => setWhatsApp(formatStudioWhatsApp(event.target.value))}
          maxLength={30} hint="Inclua o código do país e o DDD. Ex.: +55 (11) 91234-5678." />
      </Card>
      <Card className="flex flex-col gap-4 p-gutter-lg">
        <h2 className="font-headline text-headline-md">Senha de acesso</h2>
        <p className="font-body text-body-sm text-on-surface-muted">Preencha estes campos apenas se quiser trocar a senha.</p>
        <PasswordInput label="Senha atual" name="currentPassword" autoComplete="current-password" maxLength={1024} />
        <PasswordInput label="Nova senha" name="newPassword" autoComplete="new-password" minLength={8} maxLength={1024}
          hint="Use ao menos 8 caracteres, incluindo um número, uma letra e um símbolo. Após a troca, entre novamente com a nova senha." />
        <PasswordInput label="Confirmação da nova senha" name="confirmNewPassword" autoComplete="new-password" maxLength={1024} />
      </Card>
      <div className="flex flex-col gap-4 lg:col-span-2">
        {feedback && <Alert tone={feedback.error ? "error" : "info"}>{feedback.message}</Alert>}
        <Button type="submit" loading={saving} className="self-start">Salvar</Button>
      </div>
    </form>
  );
}
