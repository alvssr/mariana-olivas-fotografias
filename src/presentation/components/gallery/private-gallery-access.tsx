"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { CartOrderOutput } from "@/application/dtos/cart";
import { galleryPinSchema, unlockGalleryOutputSchema } from "@/application/dtos/galleries";
import { listPublicGalleriesOutputSchema } from "@/application/dtos/public-store";
import type { CartAlbum } from "@/application/use-cases/billing/estimate-cart-album";
import { shouldBypassImageOptimization } from "../home/home-content";
import { CartCheckout } from "../store/cart-checkout";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { PrivateGallery } from "./private-gallery";

interface ApiErrorBody {
  error?: string;
  message?: string;
}

function toErrorMessage(body: unknown, fallback: string): string {
  const parsed = (body ?? {}) as ApiErrorBody;
  return parsed.message ?? fallback;
}

function AlbumIcon() {
  return (
    <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="8.5" cy="10" r="1.5" />
      <path d="m21 15-5-5L5 19" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function EyeIcon({ hidden }: { hidden: boolean }) {
  return (
    <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.5" />
      {hidden ? <path d="M4 4l16 16" /> : null}
    </svg>
  );
}

interface PrivateGalleryAccessProps {
  coverImageUrl: string;
  coverImageAlt: string;
  studioName: string;
  studioEmail: string;
  studioWhatsApp?: string;
}

type Session = { galleryId: string; pin: string };

/** Tela de acesso por PIN e galeria privada sem o Header global. */
export function PrivateGalleryAccess({
  coverImageUrl,
  coverImageAlt,
  studioName,
  studioEmail,
  studioWhatsApp,
}: PrivateGalleryAccessProps) {
  const [identifier, setIdentifier] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rateLimitSeconds, setRateLimitSeconds] = useState<number | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [cart, setCart] = useState<CartAlbum[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartOrder, setCartOrder] = useState<CartOrderOutput | null>(null);
  const [emailAvailable, setEmailAvailable] = useState(false);

  const whatsappDigits = studioWhatsApp?.replace(/\D/g, "");
  const albumName = identifier.trim();
  const contactMessage = albumName
    ? `Olá! Preciso recuperar o PIN do meu Álbum Exclusivo: ${albumName}.`
    : "Olá! Preciso recuperar o PIN do meu Álbum Exclusivo.";
  const studioContact = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?${new URLSearchParams({ text: contactMessage })}`
    : `mailto:${studioEmail}`;

  useEffect(() => {
    if (!session) return;
    let active = true;
    fetch("/api/store/galleries", { cache: "no-store" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((body: unknown) => {
        const parsed = listPublicGalleriesOutputSchema.safeParse(body);
        if (active && parsed.success) setEmailAvailable(parsed.data.orderEmailAvailable);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (unlocking) return;
    const eventName = identifier.trim();
    if (!eventName) {
      setError("Informe o nome do evento ou o código da galeria.");
      return;
    }
    const parsedPin = galleryPinSchema.safeParse(pin);
    if (!parsedPin.success) {
      setError(parsedPin.error.issues[0]?.message ?? "PIN inválido.");
      return;
    }
    setError(null);
    setRateLimitSeconds(null);
    setUnlocking(true);
    try {
      const response = await fetch("/api/galleries/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventName, pin: parsedPin.data }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.status === 429) {
        const retryHeader = Number(response.headers.get("Retry-After") ?? "60");
        setRateLimitSeconds(
          Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 60,
        );
        return;
      }
      if (!response.ok) {
        setError(
          response.status === 403
            ? toErrorMessage(
                body,
                "Não foi possível abrir a galeria. Confira o nome do evento e o PIN.",
              )
            : toErrorMessage(body, "Não foi possível validar o PIN."),
        );
        return;
      }
      const parsed = unlockGalleryOutputSchema.safeParse(body);
      if (!parsed.success) {
        setError("Resposta inesperada ao validar o PIN.");
        return;
      }
      setSession({ galleryId: parsed.data.galleryId, pin: parsedPin.data });
      setPin("");
    } catch {
      setError(
        "Falha de conexão ao validar o PIN. Verifique sua internet e tente novamente.",
      );
    } finally {
      setUnlocking(false);
    }
  }

  function addPrivateSelection(group: CartAlbum) {
    setCart((current) => [
      ...current.filter(({ albumId }) => albumId !== group.albumId),
      group,
    ]);
    setCartOpen(true);
  }

  if (session) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <PrivateGallery
          galleryId={session.galleryId}
          initialPin={session.pin}
          standalone
          onAddToCart={addPrivateSelection}
          cartOrder={cartOrder}
        />
        <CartCheckout
          groups={cart}
          open={cartOpen}
          onOpen={() => setCartOpen(true)}
          onClose={() => setCartOpen(false)}
          removeAlbum={(albumId) =>
            setCart((current) => current.filter((group) => group.albumId !== albumId))
          }
          onPurchase={(purchased) =>
            setCart((current) =>
              current.filter((group) => !purchased.includes(group)),
            )
          }
          onStatus={setCartOrder}
          emailAvailable={emailAvailable}
        />
      </div>
    );
  }

  return (
    <main className="grid min-h-screen flex-1 grid-cols-1 bg-background lg:grid-cols-12">
      <section className="relative flex min-h-[340px] flex-col justify-end overflow-hidden border-b border-border bg-surface-subtle lg:col-span-7 lg:min-h-screen lg:border-b-0 lg:border-r">
        <Image
          src={coverImageUrl}
          alt={coverImageAlt}
          fill
          priority
          unoptimized={shouldBypassImageOptimization(coverImageUrl)}
          sizes="(min-width: 1024px) 58vw, 100vw"
          className="object-cover"
        />
        <div className="relative z-10 m-gutter-lg max-w-md rounded-sm border border-border bg-surface p-gutter-lg md:m-gutter-xl">
          <span className="font-label text-label-sm uppercase tracking-widest text-on-surface-muted">
            Galeria Privada
          </span>
          <h2 className="mt-1 font-headline text-headline-md text-on-surface">
            {studioName}
          </h2>
          <p className="mt-1 font-body text-body-sm text-on-surface-muted">
            Fotografias autorais para rever, escolher e guardar.
          </p>
        </div>
      </section>

      <section className="flex flex-col justify-between bg-surface px-6 py-gutter-xl md:px-12 lg:col-span-5 lg:px-14">
        <header className="flex items-center justify-between gap-gutter-md border-b border-border pb-gutter-lg">
          <Link
            href="/"
            className="rounded-xs font-headline text-headline-sm tracking-tight text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {studioName}
          </Link>
          <Link
            href="/galeria"
            className="shrink-0 font-label text-label-md text-on-surface-muted transition-colors duration-200 hover:text-primary"
          >
            Eventos Públicos
          </Link>
        </header>

        <div className="mx-auto my-auto flex w-full max-w-md flex-col gap-gutter-xl py-section-sm">
          <div className="flex flex-col gap-gutter-sm">
            <span className="font-label text-label-md uppercase tracking-widest text-primary">
              Área do Cliente
            </span>
            <h1 className="text-balance font-display text-display-md-mobile text-on-surface md:text-display-md">
              Acesse sua Galeria Privada
            </h1>
            <p className="text-pretty font-body text-body-md text-on-surface-muted">
              Informe o nome do evento ou o código do álbum e o PIN enviado pelo
              estúdio para visualizar, selecionar suas fotografias favoritas e
              liberar o download em alta resolução.
            </p>
          </div>

          {rateLimitSeconds ? (
            <Alert tone="error" title="Muitas tentativas de PIN">
              <p>
                Aguarde {Math.ceil(rateLimitSeconds / 60)} minuto(s) e tente
                novamente.
              </p>
            </Alert>
          ) : null}
          {error ? (
            <Alert tone="error">
              <p>{error}</p>
            </Alert>
          ) : null}

          <form className="flex flex-col gap-gutter-lg" onSubmit={handleSubmit} noValidate>
            <Input
              label="Nome do evento ou código da galeria"
              name="eventName"
              value={identifier}
              onChange={(event) => {
                setIdentifier(event.target.value);
                setError(null);
              }}
              maxLength={128}
              placeholder="Ex.: Casamento Camila e Henrique"
              leadingIcon={<AlbumIcon />}
              required
            />
            <Input
              label="PIN ou senha de acesso"
              name="pin"
              type={showPin ? "text" : "password"}
              inputMode="text"
              autoComplete="one-time-code"
              value={pin}
              onChange={(event) => {
                setPin(event.target.value);
                setError(null);
              }}
              placeholder="Digite o PIN enviado pelo estúdio"
              hint="O PIN está disponível no e-mail de entrega da sua prévia."
              leadingIcon={<LockIcon />}
              trailingSlot={
                <button
                  type="button"
                  onClick={() => setShowPin((value) => !value)}
                  aria-label={showPin ? "Ocultar PIN" : "Mostrar PIN"}
                  aria-pressed={showPin}
                  className="inline-flex size-9 items-center justify-center rounded-xs text-on-surface-muted transition-colors hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <EyeIcon hidden={showPin} />
                </button>
              }
              required
            />
            <Button type="submit" size="lg" fullWidth loading={unlocking}>
              Entrar na Galeria
            </Button>
          </form>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-border pt-gutter-lg">
          <div className="flex flex-wrap items-center gap-x-gutter-xs">
            <span className="font-body text-body-sm text-on-surface-muted">
              Precisa recuperar seu PIN?
            </span>
            <a
              href={studioContact}
              target={whatsappDigits ? "_blank" : undefined}
              rel={whatsappDigits ? "noopener noreferrer" : undefined}
              className="inline-flex min-h-11 items-center rounded-xs font-label text-label-md text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Falar com o estúdio
            </a>
          </div>
          <Link
            href="/admin/login"
            className="font-label text-label-sm text-on-surface-muted transition-colors duration-200 hover:text-primary"
          >
            Acesso do estúdio
          </Link>
        </footer>
      </section>
    </main>
  );
}
