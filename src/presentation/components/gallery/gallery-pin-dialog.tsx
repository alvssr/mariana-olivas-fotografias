import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

/** Diálogo de desbloqueio com identificação opcional do álbum. */
export function GalleryPinDialog({
  galleryId, eventName, pin, pinError, rateLimitSeconds, unlocking, onEventNameChange, onPinChange, onClose, onSubmit,
}: {
  galleryId?: string;
  eventName: string;
  pin: string;
  pinError: string | null;
  rateLimitSeconds: number | null;
  unlocking: boolean;
  onEventNameChange: (value: string) => void;
  onPinChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [showPin, setShowPin] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="gallery-pin-title"
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-sm border border-border bg-surface p-6 text-on-surface backdrop:bg-on-surface/60 md:p-8"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h1 id="gallery-pin-title" className="font-headline text-headline-md">
        Abrir álbum privado
      </h1>
      <form className="mt-4 flex flex-col gap-4" onSubmit={onSubmit}>
        {!galleryId ? (
          <Input
            label="Nome completo do evento ou código da galeria"
            name="eventName"
            value={eventName}
            onChange={(event) => onEventNameChange(event.target.value)}
            maxLength={128}
            required
          />
        ) : null}
        <Input
          label="PIN de acesso"
          name="pin"
          type={showPin ? "text" : "password"}
          inputMode="text"
          autoComplete="one-time-code"
          value={pin}
          onChange={(event) => onPinChange(event.target.value)}
          error={pinError ?? undefined}
          hint="Digite o PIN enviado pelo estúdio."
        />
        {rateLimitSeconds ? (
          <Alert tone="error" title="Muitas tentativas de PIN">
            <p>Aguarde {Math.ceil(rateLimitSeconds / 60)} minuto(s) e tente novamente.</p>
          </Alert>
        ) : null}
        <button
          type="button"
          onClick={() => setShowPin((value) => !value)}
          className="min-h-11 self-start rounded-xs font-label text-label-md text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {showPin ? "Ocultar PIN" : "Mostrar PIN"}
        </button>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={unlocking}>
            Entrar no álbum
          </Button>
        </div>
      </form>
    </dialog>
  );
}
