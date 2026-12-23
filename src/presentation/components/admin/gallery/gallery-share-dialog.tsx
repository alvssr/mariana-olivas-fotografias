"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { quotePhoneSchema } from "@/application/dtos/quotes";
import { generateGalleryPin } from "@/application/shared/access-pin";
import { Phone } from "@/domain/value-objects/phone";
import { Alert } from "../../ui/alert";
import { Button, ButtonLink } from "../../ui/button";
import { Input } from "../../ui/input";
import { PhoneInput } from "../../ui/phone-input";
import { Textarea } from "../../ui/textarea";
import { buildGalleryShareMessage } from "./gallery-manager-helpers";
import { GalleryPinField } from "./gallery-pin-field";
import { buildProposalWhatsAppUrl } from "../crm/proposal-sharing";

/** Prepara o acesso privado e libera o compartilhamento após salvar o PIN. */
export function GalleryShareDialog({
  clientName: initialClientName, clientEmail, clientPhone, albumTitle, link, onSavePin, onClose,
}: {
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  albumTitle: string;
  link: string;
  onSavePin: (pin: string) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [clientName, setClientName] = useState(initialClientName);
  const [phone, setPhone] = useState(() => {
    try {
      return Phone.create(clientPhone).format();
    } catch {
      return "";
    }
  });
  const [pin, setPin] = useState(() => generateGalleryPin());
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const message = buildGalleryShareMessage(clientName, link);
  const whatsappUrl = buildProposalWhatsAppUrl(phone, message);
  const validContact = !!clientName.trim() && quotePhoneSchema.safeParse(phone).success;

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validContact || saved || saving) return;
    // Reserve the tab during the submit gesture; navigate only after saving.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    setSaving(true);
    setError("");
    try {
      await onSavePin(pin);
    } catch (cause) {
      tab?.close();
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o PIN.");
      return;
    } finally {
      setSaving(false);
    }
    setSaved(true);
    setNotice("PIN salvo. Envie o PIN em uma mensagem separada.");
    if (tab && !tab.closed) {
      try {
        tab.location.replace(whatsappUrl);
      } catch {
        tab.close();
      }
    }
  }

  async function copy(text: string, feedback: string) {
    setError("");
    setNotice("");
    try {
      await navigator.clipboard.writeText(text);
      setNotice(feedback);
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione e copie o texto manualmente.");
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => { if (saving) event.preventDefault(); }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-sm border border-border bg-surface p-gutter-lg text-on-surface backdrop:bg-on-surface/45"
    >
      <form method="dialog" onSubmit={save} className="flex flex-col gap-gutter-md">
        <h2 id={titleId} className="font-headline text-headline-md">Compartilhar álbum privado</h2>
        <Input name="gallery-client-name" label="Nome do cliente" required maxLength={120}
          value={clientName} onChange={(event) => setClientName(event.target.value)} disabled={saving} />
        <Input name="gallery-client-email" label="E-mail do cliente" type="email" value={clientEmail} readOnly />
        <PhoneInput name="gallery-client-phone" label="Telefone com DDD" required
          value={phone} onValueChange={setPhone} disabled={saving} />
        <Input name="gallery-share-album" label="Nome do álbum" value={albumTitle} readOnly />
        <Input name="gallery-share-link" label="Link de acesso" value={link} readOnly />
        <GalleryPinField
          name="gallery-share-pin"
          value={pin}
          disabled={saving}
          onChange={(nextPin) => {
            setPin(nextPin);
            setSaved(false);
            setNotice("");
            setError("");
          }}
        />
        {saved && (
          <>
            <Textarea name="gallery-share-message" label="Mensagem para WhatsApp" readOnly value={message} />
            <div className="flex flex-wrap gap-2">
              {validContact && (
                <ButtonLink href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  Abrir WhatsApp
                </ButtonLink>
              )}
              <Button variant="secondary" disabled={!clientName.trim()} onClick={() => void copy(message, "Mensagem copiada.")}>
                Copiar mensagem
              </Button>
              <Button variant="secondary" onClick={() => void copy(pin, "PIN copiado.")}>Copiar PIN</Button>
            </div>
          </>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <p role="status" className="font-body text-body-sm text-on-surface-muted">{notice}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={saving} onClick={() => dialog.current?.close()}>Fechar</Button>
          {!saved && <Button type="submit" loading={saving} disabled={!validContact}>Salvar PIN</Button>}
        </div>
      </form>
    </dialog>
  );
}
