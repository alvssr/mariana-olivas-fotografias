"use client";

import { PhoneInput } from "../ui/phone-input";
import { quotePhoneSchema } from "@/application/dtos/quotes";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import {
  finalizeSelectionCheckoutOutputSchema,
  galleryPinSchema,
  getGalleryDetailsOutputSchema,
  requestOriginalDownloadOutputSchema,
  unlockGalleryOutputSchema,
  type FinalizeSelectionCheckoutOutput,
  type GalleryDetailsPhoto,
  type GetGalleryDetailsOutput,
} from "@/application/dtos/galleries";
import { Alert } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";
import { Input } from "../ui/input";
import { PaginationControls } from "../ui/pagination-controls";
import {
  DEFAULT_PAGE_SIZE,
  paginateItems,
  selectionRangeOnPage,
  type PageSize,
} from "../ui/pagination";
import { Spinner } from "../ui/spinner";

type Phase =
  | "locked"
  | "unlocking"
  | "loading"
  | "ready"
  | "not-found"
  | "error";
type FilterMode = "all" | "selected";
type PaymentChoice = "PIX" | "CREDIT_CARD";

const emailSchema = z.email("Informe um e-mail válido.");
const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const PAYMENT_OPTIONS: Array<{
  value: PaymentChoice;
  label: string;
  description: string;
}> = [
  { value: "PIX", label: "Pix", description: "Confirmação rápida do pagamento." },
  {
    value: "CREDIT_CARD",
    label: "Cartão de crédito",
    description: "Cobrança na fatura do cartão.",
  },
];

interface ApiErrorBody {
  error?: string;
  message?: string;
}

function toErrorMessage(body: unknown, fallback: string): string {
  const parsed = (body ?? {}) as ApiErrorBody;
  return parsed.message ?? fallback;
}

function formatCurrency(cents: number): string {
  return currencyFormatter.format(cents / 100);
}

function createKey(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`.slice(0, 200);
}

function isSelectable(item: GalleryDetailsPhoto) {
  return !item.reserved;
}

const DOWNLOADED_STORAGE_PREFIX = "mo-gallery-downloaded:";

/** IDs de mídias efetivamente baixadas pelo cliente, persistidos por álbum. */
function readDownloadedMediaIds(galleryId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(
      `${DOWNLOADED_STORAGE_PREFIX}${galleryId}`,
    );
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(
      Array.isArray(parsed)
        ? parsed.filter((value): value is string => typeof value === "string")
        : [],
    );
  } catch {
    return new Set();
  }
}

function persistDownloadedMediaIds(galleryId: string, ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${DOWNLOADED_STORAGE_PREFIX}${galleryId}`,
      JSON.stringify([...ids]),
    );
  } catch {
    // Navegador sem armazenamento disponível: mantém apenas em memória.
  }
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      className="size-4"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 21s-7.4-4.35-9.5-8.28C.8 9.1 2.66 5.5 6.2 5.5c2 0 3.56 1.02 4.4 2.5.84-1.48 2.4-2.5 4.4-2.5 3.54 0 5.4 3.6 3.7 7.22C19.4 16.65 12 21 12 21Z" />
    </svg>
  );
}

export function PrivateGallery({
  galleryId: initialGalleryId,
  initialEventName,
  onClose,
  onOpened,
}: {
  galleryId?: string;
  initialEventName?: string;
  onClose?: () => void;
  onOpened?: () => void;
}) {
  const router = useRouter();
  const [galleryId, setGalleryId] = useState(initialGalleryId ?? "");
  const [eventName, setEventName] = useState(initialEventName ?? "");
  const [phase, setPhase] = useState<Phase>("locked");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [rateLimitSeconds, setRateLimitSeconds] = useState<number | null>(null);
  const [unlockedPin, setUnlockedPin] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GetGalleryDetailsOutput | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentChoice>("PIX");
  const [phone, setPhone] = useState("");
  const [cpfCnpj, setCpfCnpj] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [confirmedIds, setConfirmedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutResult, setCheckoutResult] =
    useState<FinalizeSelectionCheckoutOutput | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const selectionAnchor = useRef<string | null>(null);
  const [batchDownloading, setBatchDownloading] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  const showAccessDialog = phase === "locked" || phase === "unlocking";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (showAccessDialog && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [showAccessDialog]);

  function closeAccessDialog() {
    if (onClose) onClose();
    else router.replace("/galeria");
  }

  const loadGallery = useCallback(
    async (
      pinToUse: string,
      options: { keepSelection: boolean; silent?: boolean; openedGalleryId?: string },
    ) => {
      if (!options.silent) {
        setPhase("loading");
        setLoadError(null);
      }
      try {
        const url = new URL("/api/galleries/details", window.location.origin);
        url.searchParams.set("galleryId", options.openedGalleryId ?? galleryId);
        url.searchParams.set("limit", "100");
        const response = await fetch(url.toString(), {
          cache: "no-store",
          headers: { "x-gallery-pin": pinToUse },
        });
        const body: unknown = await response.json().catch(() => null);

        if (response.status === 404) {
          if (!options.silent) setPhase("not-found");
          return;
        }
        if (!response.ok) {
          if (response.status === 403 && !options.silent) {
            setUnlockedPin(null);
            setPinError(toErrorMessage(body, "PIN inválido."));
            setPhase("locked");
            return;
          }
          throw new Error(
            toErrorMessage(body, "Não foi possível carregar a galeria."),
          );
        }

        const parsed = getGalleryDetailsOutputSchema.safeParse(body);
        if (!parsed.success) {
          throw new Error("Resposta inesperada ao carregar a galeria.");
        }
        const data = parsed.data;
        while (data.nextCursor) {
          url.searchParams.set("cursor", data.nextCursor);
          const next = await fetch(url, { cache: "no-store", headers: { "x-gallery-pin": pinToUse } });
          if (!next.ok) throw new Error("Não foi possível carregar as demais fotos do álbum.");
          const page = getGalleryDetailsOutputSchema.parse(await next.json());
          if (page.galleryId !== data.galleryId || page.nextCursor === data.nextCursor) {
            throw new Error("Resposta de paginação inválida.");
          }
          data.items.push(...page.items);
          data.nextCursor = page.nextCursor;
        }
        setGallery(data);
        setUnlockedPin(pinToUse);
        setPinError(null);
        setRateLimitSeconds(null);
        selectionAnchor.current = null;
        if (!options.keepSelection) setPage(1);
        const downloaded = readDownloadedMediaIds(data.galleryId);
        setDownloadedIds(downloaded);
        if (!options.keepSelection) setConfirmedIds(new Set());
        // Estado inicial limpo: nada é pré-marcado por cota. Só permanecem
        // marcadas as mídias já baixadas (persistidas) ou a seleção da sessão.
        setSelectedIds(current => {
          const next = new Set<string>();
          for (const item of data.items) {
            if (!isSelectable(item)) continue;
            if (
              downloaded.has(item.photoId) ||
              (options.keepSelection && current.has(item.photoId))
            ) {
              next.add(item.photoId);
            }
          }
          return next;
        });
        if (!options.silent) setPhase("ready");
      } catch (error) {
        if (options.silent) return;
        setLoadError(
          error instanceof Error
            ? error.message
            : "Não foi possível carregar a galeria.",
        );
        setPhase("error");
      }
    },
    [galleryId],
  );

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedPin = galleryPinSchema.safeParse(pin);
    if (!parsedPin.success) {
      setPinError(parsedPin.error.issues[0]?.message ?? "PIN inválido.");
      return;
    }
    setPinError(null);
    setRateLimitSeconds(null);
    const target = initialGalleryId ? { galleryId: initialGalleryId } : { eventName };
    setPhase("unlocking");
    try {
      const response = await fetch("/api/galleries/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...target,
          pin: parsedPin.data,
        }),
      });
      const body: unknown = await response.json().catch(() => null);

      if (response.status === 429) {
        const retryHeader = Number(response.headers.get("Retry-After") ?? "60");
        setRateLimitSeconds(
          Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 60,
        );
        setPhase("locked");
        return;
      }
      if (!response.ok) {
        setPinError(
          response.status === 403
            ? toErrorMessage(
                body,
                "PIN inválido. Confira o código enviado pelo estúdio.",
              )
            : toErrorMessage(body, "Não foi possível validar o PIN."),
        );
        setPhase("locked");
        return;
      }
      const parsed = unlockGalleryOutputSchema.safeParse(body);
      if (!parsed.success) {
        setPinError("Resposta inesperada ao validar o PIN.");
        setPhase("locked");
        return;
      }
      const openedGalleryId = parsed.data.galleryId;
      setGalleryId(openedGalleryId);
      setUnlockedPin(parsedPin.data);
      setPin("");
      onOpened?.();
      await loadGallery(parsedPin.data, { keepSelection: false, openedGalleryId });
    } catch {
      setPinError(
        "Falha de conexão ao validar o PIN. Verifique sua internet e tente novamente.",
      );
      setPhase("locked");
    }
  }

  function retryLoad() {
    if (unlockedPin) {
      void loadGallery(unlockedPin, { keepSelection: selectedIds.size > 0 });
    }
  }

  async function refreshStatus() {
    if (!unlockedPin) return;
    setRefreshing(true);
    await loadGallery(unlockedPin, { keepSelection: true, silent: true });
    setRefreshing(false);
  }

  function changeSelection(targets: GalleryDetailsPhoto[], select: boolean) {
    idempotencyKeyRef.current = null;
    setCheckoutResult(null);
    setCheckoutError(null);
    setSelectedIds(current => {
      const next = new Set(current);
      for (const item of targets.filter(isSelectable)) {
        if (select) next.add(item.photoId);
        else next.delete(item.photoId);
      }
      return next;
    });
  }

  function toggleSelection(photoId: string, shift: boolean) {
    const target = filteredItems.find(item => item.photoId === photoId);
    if (!target) return;
    const visibleIds = visibleItems.map(item => item.photoId);
    if (!shift || !visibleIds.includes(photoId)) {
      changeSelection([target], !selectedIds.has(photoId));
      selectionAnchor.current = photoId;
      return;
    }
    const rangeIds = new Set(
      selectionRangeOnPage(visibleIds, selectionAnchor.current, photoId),
    );
    const targets = visibleItems.filter(item => rangeIds.has(item.photoId));
    changeSelection(targets, !selectedIds.has(photoId));
    selectionAnchor.current = photoId;
  }

  function changeFilter(mode: FilterMode) {
    selectionAnchor.current = null;
    setLightboxIndex(null);
    setPage(1);
    setFilterMode(mode);
  }

  function changePage(next: number) {
    selectionAnchor.current = null;
    setLightboxIndex(null);
    setPage(next);
  }

  function changePageSize(size: PageSize) {
    selectionAnchor.current = null;
    setLightboxIndex(null);
    setPageSize(size);
    setPage(1);
  }

  async function handleCheckout() {
    if (!gallery || !unlockedPin) return;
    if (selectedIds.size === 0) {
      setCheckoutError("Selecione ao menos uma mídia para finalizar.");
      return;
    }
    const paidCheckout = extraCount > 0;
    if (paidCheckout && !quotePhoneSchema.safeParse(phone).success) {
      setCheckoutError("Informe um telefone válido com DDD.");
      return;
    }
    if (paidCheckout && !/^(?:\d{11}|\d{14})$/.test(cpfCnpj)) {
      setCheckoutError("Informe o CPF ou CNPJ do pagador para a cobrança.");
      return;
    }
    const email = clientEmail.trim();
    if (email && !emailSchema.safeParse(email).success) {
      setCheckoutError("Informe um e-mail válido ou deixe o campo em branco.");
      return;
    }
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createKey(`gallery-checkout-${galleryId}`);
    }
    setCheckingOut(true);
    setCheckoutError(null);
    try {
      const response = await fetch("/api/galleries/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          galleryId,
          pin: unlockedPin,
          photoIds: Array.from(selectedIds),
          idempotencyKey: idempotencyKeyRef.current,
          paymentMethod,
          ...(paidCheckout ? { phone, cpfCnpj } : {}),
          ...(email ? { clientEmail: email } : {}),
        }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setCheckoutError(
          toErrorMessage(body, "Não foi possível finalizar a seleção agora."),
        );
        return;
      }
      const parsed = finalizeSelectionCheckoutOutputSchema.safeParse(body);
      if (!parsed.success) {
        setCheckoutError("Resposta inesperada ao finalizar a seleção.");
        return;
      }
      setCheckoutResult(parsed.data);
      idempotencyKeyRef.current = null;
      setCheckoutOpen(false);
      // As mídias confirmadas nesta sessão ficam aptas a download; a
      // persistência definitiva ocorre somente após o download real.
      setConfirmedIds(current => new Set([...current, ...selectedIds]));
      await refreshStatus();
    } catch {
      setCheckoutError(
        "Falha de conexão ao finalizar a seleção. Verifique sua internet e tente novamente.",
      );
    } finally {
      setCheckingOut(false);
    }
  }

  async function downloadMedia(photo: GalleryDetailsPhoto, batch: boolean) {
    if (!unlockedPin) return;
    const response = await fetch("/api/galleries/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ galleryId, photoId: photo.photoId, pin: unlockedPin }),
    });
    const body: unknown = await response.json();
    if (!response.ok) throw new Error(toErrorMessage(body, "Download indisponível."));
    const { url } = requestOriginalDownloadOutputSchema.parse(body);
    const link = document.createElement("a");
    if (batch) {
      const file = await fetch(url, { cache: "no-store", credentials: "omit" });
      if (!file.ok) throw new Error("Falha ao baixar o original.");
      const objectUrl = URL.createObjectURL(await file.blob());
      link.href = objectUrl;
      link.download = photo.fileName;
      try {
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      }
    } else {
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.click();
    }
  }

  /** Mantém marcada e habilitada apenas a mídia efetivamente baixada. */
  function markDownloaded(photoIds: string[]) {
    if (photoIds.length === 0) return;
    setDownloadedIds(current => {
      const next = new Set(current);
      for (const id of photoIds) next.add(id);
      persistDownloadedMediaIds(galleryId, next);
      return next;
    });
    setSelectedIds(current => {
      const next = new Set(current);
      for (const id of photoIds) next.add(id);
      return next;
    });
  }

  async function handleDownload(photos: GalleryDetailsPhoto[], batch = false) {
    setBatchDownloading(batch);
    setDownloadError(null);
    const failed: string[] = [];
    const completed: string[] = [];
    try {
      for (const photo of photos) {
        setDownloadingId(photo.photoId);
        try {
          await downloadMedia(photo, batch);
          completed.push(photo.photoId);
        } catch {
          failed.push(photo.fileName);
        }
      }
      markDownloaded(completed);
      if (failed.length) setDownloadError(`Falha no download: ${failed.join(", ")}. Tente novamente.`);
    } finally {
      setDownloadingId(null);
      setBatchDownloading(false);
    }
  }

  const items = gallery?.items ?? [];
  const filteredItems = filterMode === "selected"
    ? items.filter(item => selectedIds.has(item.photoId))
    : items;
  const paginatedItems = paginateItems(filteredItems, page, pageSize);
  const visibleItems = paginatedItems.items;
  const lightboxPhoto = lightboxIndex === null ? null : filteredItems[lightboxIndex];
  const visibleCount = filteredItems.length;

  function stepLightbox(delta: number) {
    if (visibleCount === 0) return;
    setLightboxIndex((current) =>
      current === null ? null : (current + delta + visibleCount) % visibleCount,
    );
  }

  useEffect(() => {
    if (lightboxIndex === null) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setLightboxIndex(null);
      if (event.key === "ArrowLeft") {
        setLightboxIndex((current) =>
          current === null
            ? null
            : (current - 1 + visibleCount) % visibleCount,
        );
      }
      if (event.key === "ArrowRight") {
        setLightboxIndex((current) =>
          current === null ? null : (current + 1) % visibleCount,
        );
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIndex, visibleCount]);

  if (showAccessDialog) {
    return (
      <dialog
        ref={dialogRef}
        aria-labelledby="gallery-pin-title"
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-sm border border-border bg-surface p-6 text-on-surface backdrop:bg-on-surface/60 md:p-8"
        onCancel={(event) => {
          event.preventDefault();
          closeAccessDialog();
        }}
      >
        <h1 id="gallery-pin-title" className="font-headline text-headline-md">
          Abrir álbum privado
        </h1>
        <form className="mt-4 flex flex-col gap-4" onSubmit={handleUnlock}>
          {!initialGalleryId ? (
            <Input
              label="Nome completo do evento ou código da galeria"
              name="eventName"
              value={eventName}
              onChange={(event) => setEventName(event.target.value)}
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
            onChange={(event) => {
              setPin(event.target.value);
              setPinError(null);
            }}
            error={pinError ?? undefined}
            hint="Digite o PIN enviados pelo estúdio."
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
            <Button type="button" variant="secondary" onClick={closeAccessDialog}>
              Cancelar
            </Button>
            <Button type="submit" loading={phase === "unlocking"}>
              Entrar no álbum
            </Button>
          </div>
        </form>
      </dialog>
    );
  }

  if (phase === "loading") {
    return (
      <section className="mx-auto max-w-[1320px] px-5 py-16 md:px-8 lg:px-12">
        <Card className="flex items-center gap-2 p-6 font-body text-body-sm text-on-surface-muted">
          <Spinner />
          Carregando galeria privada...
        </Card>
      </section>
    );
  }

  if (phase === "not-found") {
    return (
      <section className="mx-auto max-w-[1320px] px-5 py-16 md:px-8 lg:px-12">
        <Card className="flex max-w-2xl flex-col items-start gap-4 p-6 md:p-8">
          <Badge tone="error">Não encontrada</Badge>
          <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
            Galeria não encontrada
          </h1>
          <p className="font-body text-body-md text-on-surface-muted">
            O link pode estar incompleto ou a galeria não está mais disponível.
            Confira o endereço recebido por e-mail ou fale com o estúdio.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/galeria">Tentar outro código</ButtonLink>
          </div>
        </Card>
      </section>
    );
  }

  if (phase === "error" || !gallery) {
    return (
      <section className="mx-auto max-w-[1320px] px-5 py-16 md:px-8 lg:px-12">
        <Alert title="Não foi possível carregar a galeria">
          <p>
            {loadError ??
              "Ocorreu uma instabilidade ao buscar as prévias da galeria."}
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-1 self-start"
            onClick={retryLoad}
          >
            Tentar novamente
          </Button>
        </Alert>
      </section>
    );
  }

  const selectedCount = selectedIds.size;
  const selectedVideos = items.filter(item => selectedIds.has(item.photoId) && item.mediaType === "VIDEO").length;
  const selectedPhotos = selectedCount - selectedVideos;
  const includedPhotos = gallery.remainingIncludedPhotos;
  const includedVideos = gallery.remainingIncludedVideos;
  const extraPhotos = Math.max(0, selectedPhotos - includedPhotos);
  const extraVideos = Math.max(0, selectedVideos - includedVideos);
  const extraCount = extraPhotos + extraVideos;
  const extraAmountCents = extraPhotos * gallery.photoPriceCents + extraVideos * gallery.videoPriceCents;
  const quota = includedPhotos + includedVideos;
  const progressPct = quota
    ? Math.min(100, Math.round(((selectedCount - extraCount) / quota) * 100))
    : 0;
  const progressLabel = `Fotos: ${selectedPhotos} · Vídeos: ${selectedVideos}`;
  const extrasLabel = extraCount ? `Extras: ${extraPhotos} foto(s) e ${extraVideos} vídeo(s)` : "Sem extras";
  // Download só é habilitado para mídias baixadas (persistidas) ou
  // confirmadas nesta sessão; nunca por cota do servidor.
  const downloadableIds = new Set([...downloadedIds, ...confirmedIds]);
  const downloadableItems = items.filter(item =>
    downloadableIds.has(item.photoId),
  );
  const selectableItems = filteredItems.filter(isSelectable);

  function openLightbox(photoId: string) {
    const index = filteredItems.findIndex((item) => item.photoId === photoId);
    if (index >= 0) setLightboxIndex(index);
  }

  return (
    <>
      <header className="sticky top-20 z-20 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 py-3.5 md:px-8 lg:flex-row lg:items-center lg:justify-between lg:px-12">
          <div className="flex flex-col">
            <span className="font-headline text-headline-sm text-on-surface">
              Mariana Olivas Fotografias
            </span>
            <span className="font-body text-body-sm text-on-surface-muted">
              {gallery.title}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex min-w-[200px] flex-1 flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-on-surface tabular-nums">
                  {progressLabel}
                </span>
                <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                  {progressPct}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full border border-border bg-surface-subtle">
                <div
                  className="h-full bg-primary transition-colors duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div
              className={cn(
                "flex items-center gap-1.5 rounded-sm border px-3 py-2 font-label text-label-md tabular-nums",
                extraCount > 0
                  ? "border-primary bg-soft-highlight text-on-soft-highlight"
                  : "border-border bg-surface-subtle text-on-surface-muted",
              )}
            >
              {extraCount > 0
                ? `${extrasLabel} = ${formatCurrency(extraAmountCents)}`
                : "Sem extras"}
            </div>

            <Button
              onClick={() => setCheckoutOpen(true)}
              disabled={selectedCount === 0}
              className="max-lg:w-full"
            >
              Finalizar seleção
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] px-5 py-8 md:px-8 lg:px-12">
        <div className="mb-6 flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
              Curadoria da galeria
            </h1>
            <p className="mt-1 font-body text-body-md text-on-surface-muted">
              Escolha suas mídias livremente. Cota disponível: {includedPhotos} foto(s) e {includedVideos} vídeo(s).
              {" "}Foto extra: {formatCurrency(gallery.photoPriceCents)}. Vídeo extra: {formatCurrency(gallery.videoPriceCents)}.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => changeFilter("all")}
              className={cn(
                "min-h-[44px] rounded-sm border px-3 py-2 font-label text-label-md transition-colors duration-200",
                filterMode === "all"
                  ? "border-primary bg-soft-highlight text-on-soft-highlight"
                  : "border-border bg-surface text-on-surface-muted hover:border-primary",
              )}
            >
              Todas ({items.length})
            </button>
            <button
              type="button"
              onClick={() => changeFilter("selected")}
              className={cn(
                "min-h-[44px] rounded-sm border px-3 py-2 font-label text-label-md transition-colors duration-200",
                filterMode === "selected"
                  ? "border-primary bg-soft-highlight text-on-soft-highlight"
                  : "border-border bg-surface text-on-surface-muted hover:border-primary",
              )}
            >
              Selecionadas ({selectedCount})
            </button>
          </div>
        </div>

        <div className="mb-6 flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={!selectableItems.some(item => !selectedIds.has(item.photoId))}
            onClick={() => { selectionAnchor.current = null; changeSelection(selectableItems, true); }}>Selecionar todas</Button>
          <Button variant="secondary" disabled={!selectableItems.some(item => selectedIds.has(item.photoId))}
            onClick={() => { selectionAnchor.current = null; changeSelection(selectableItems, false); }}>Desmarcar todas</Button>
          <Button disabled={!downloadableItems.length || downloadingId !== null} loading={batchDownloading}
            onClick={() => void handleDownload(downloadableItems, true)}>Download em lote ({downloadableItems.length})</Button>
          <span className="font-body text-body-sm text-on-surface-muted">Use Shift + clique para selecionar um intervalo.</span>
        </div>

        {filteredItems.length > 0 ? (
          <PaginationControls
            page={paginatedItems.page}
            totalPages={paginatedItems.totalPages}
            totalItems={paginatedItems.totalItems}
            pageSize={pageSize}
            onPageChange={changePage}
            onPageSizeChange={changePageSize}
            itemLabel="mídia(s)"
            className="mb-6 rounded-sm border border-border bg-surface px-4 py-3"
          />
        ) : null}

        {checkoutResult ? (
          checkoutResult.requiresPayment ? (
            <Card className="mb-6 flex flex-col gap-3 border-primary/30 bg-soft-highlight p-5">
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone="muted">Pedido registrado</Badge>
                <span className="font-body text-body-sm text-on-surface-muted">
                  Pedido {checkoutResult.orderId}
                </span>
                <span className="font-title text-title-md text-on-surface tabular-nums">
                  {formatCurrency(checkoutResult.amountCents)}
                </span>
              </div>
              <p className="font-body text-body-sm text-on-surface-muted">
                Atualize o status para consultar as mídias liberadas após o pagamento.
              </p>
              <div className="flex flex-wrap gap-3">
                {checkoutResult.checkoutUrl ? (
                  <ButtonLink
                    href={checkoutResult.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    size="sm"
                  >
                    Ir para o pagamento
                  </ButtonLink>
                ) : null}
                <Button
                  variant="secondary"
                  size="sm"
                  loading={refreshing}
                  onClick={() => void refreshStatus()}
                >
                  Atualizar status
                </Button>
              </div>
            </Card>
          ) : (
            <Alert tone="info" title="Seleção registrada" className="mb-6">
              <p>
                Sua seleção de {checkoutResult.selectedPhotos + checkoutResult.selectedVideos} mídia(s) está
                dentro do pacote contratado. Nenhuma cobrança adicional foi
                gerada.
              </p>
            </Alert>
          )
        ) : null}

        {downloadError ? (
          <Alert tone="error" className="mb-6">
            <p>{downloadError}</p>
          </Alert>
        ) : null}

        {filteredItems.length === 0 ? (
          <Card className="flex flex-col items-start gap-3 p-6">
            <p className="font-body text-body-md text-on-surface-muted">
              {filterMode === "selected"
                ? "Você ainda não selecionou nenhuma foto."
                : "Esta galeria ainda não possui prévias disponíveis."}
            </p>
            {filterMode === "selected" ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => changeFilter("all")}
              >
                Ver todas as fotos
              </Button>
            ) : null}
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {visibleItems.map((photo) => {
              const selected = selectedIds.has(photo.photoId);
              const downloaded = downloadedIds.has(photo.photoId);
              const downloadable = downloadableIds.has(photo.photoId);
              return (
                <article
                  key={photo.photoId}
                  className={cn(
                    "flex flex-col overflow-hidden rounded-sm border bg-surface",
                    selected
                      ? "border-2 border-primary ring-2 ring-soft-highlight"
                      : "border-border",
                  )}
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-surface-subtle">
                    {photo.previewUrl ? (
                      <button
                        type="button"
                        onClick={() => openLightbox(photo.photoId)}
                        aria-label={`Ampliar foto ${photo.fileName}`}
                        className="block size-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                      >
                        <Image
                          src={photo.previewUrl}
                          alt={`Prévia de ${photo.fileName}`}
                          width={photo.width}
                          height={photo.height}
                          unoptimized
                          className="size-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex size-full items-center justify-center px-4 text-center font-body text-body-sm text-on-surface-muted">
                        Prévia indisponível
                      </div>
                    )}
                    <span className="pointer-events-none absolute bottom-2 right-2 select-none rounded-xs bg-on-surface/65 px-2 py-0.5 font-label text-label-sm text-white">
                      © Mariana Olivas
                    </span>
                    {photo.paid || photo.includedInPackage ? (
                      <Badge tone="primary" className="absolute left-2 top-2">
                        {photo.includedInPackage ? "Inclusa no pacote" : "Pago"}
                      </Badge>
                    ) : null}
                    {downloaded ? (
                      <Badge tone="primary" className="absolute right-2 top-2">
                        Baixada
                      </Badge>
                    ) : null}
                  </div>
                  <div
                    className={cn(
                      "flex items-center justify-between gap-2 border-t border-border px-4 py-2.5",
                      selected ? "bg-soft-highlight" : "bg-surface",
                    )}
                  >
                    <span
                      className={cn(
                        "truncate font-label text-label-md tabular-nums",
                        selected
                          ? "text-on-soft-highlight"
                          : "text-on-surface-muted",
                      )}
                    >
                      {photo.fileName}
                    </span>
                    {downloadable ? (
                      <button
                        type="button"
                        onClick={() => void handleDownload([photo])}
                        disabled={downloadingId !== null}
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-sm bg-primary px-2.5 py-1 font-label text-label-sm text-on-primary transition-colors duration-200 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {downloadingId === photo.photoId
                          ? "Baixando..."
                          : "Baixar"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={event => toggleSelection(photo.photoId, event.shiftKey)}
                        aria-pressed={selected}
                        disabled={photo.reserved}
                        className={cn(
                          "inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-sm px-2.5 py-1 font-label text-label-sm transition-colors duration-200",
                          selected
                            ? "bg-primary text-on-primary hover:bg-primary-hover"
                            : "border border-border bg-surface text-on-surface hover:border-primary",
                        )}
                      >
                        <HeartIcon filled={selected} />
                        {selected ? "Selecionada" : "Selecionar"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {checkoutOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Finalizar seleção"
        >
          <Card className="flex max-h-[90vh] w-full max-w-lg flex-col gap-5 overflow-y-auto p-6 md:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Finalizar seleção
                </h2>
                <p className="mt-1 font-body text-body-sm text-on-surface-muted">
                  Confirme as fotos escolhidas e libere o download em alta
                  resolução.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="Fechar janela de finalização"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm border border-border text-on-surface transition-colors duration-200 hover:bg-soft-highlight"
              >
                ×
              </button>
            </div>

            <div className="flex flex-col gap-2 rounded-sm border border-border bg-soft-highlight p-4">
              <div className="flex items-center justify-between gap-3 font-body text-body-sm text-on-soft-highlight">
                <span>Cota disponível: {includedPhotos} foto(s) e {includedVideos} vídeo(s)</span>
                <span className="font-label text-label-md">Incluso</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-border pt-2 font-title text-title-md text-on-soft-highlight">
                <span>
                  {extrasLabel}
                </span>
                <span className="tabular-nums">
                  {formatCurrency(extraAmountCents)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-border pt-2 font-body text-body-sm text-on-soft-highlight">
                <span>Total selecionado</span>
                <span className="tabular-nums">{selectedCount} mídia(s)</span>
              </div>
            </div>

            {extraCount > 0 ? (
              <>
                <fieldset className="flex flex-col gap-3">
                  <legend className="font-title text-title-md text-on-surface">
                    Forma de pagamento
                  </legend>
                  <div className="flex flex-col gap-2">
                    {PAYMENT_OPTIONS.map((option) => {
                      const selected = paymentMethod === option.value;
                      return (
                        <label
                          key={option.value}
                          className={cn(
                            "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-sm border p-3 transition-colors duration-200 focus-within:ring-2 focus-within:ring-primary",
                            selected
                              ? "border-primary bg-soft-highlight"
                              : "border-border bg-surface hover:border-primary",
                          )}
                        >
                          <input
                            type="radio"
                            name="galleryPaymentMethod"
                            value={option.value}
                            checked={selected}
                            onChange={() => {
                              setPaymentMethod(option.value);
                              setCheckoutError(null);
                            }}
                            className="mt-0.5 size-4 accent-primary"
                          />
                          <span className="flex flex-col">
                            <span className="font-title text-title-md text-on-surface">
                              {option.label}
                            </span>
                            <span className="font-body text-body-sm text-on-surface-muted">
                              {option.description}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <PhoneInput name="payerPhone" label="Telefone com DDD" value={phone} onValueChange={setPhone} />
                  <Input name="payerDocument" label="CPF ou CNPJ do pagador" inputMode="numeric" maxLength={14}
                    value={cpfCnpj} onChange={(event) => setCpfCnpj(event.target.value.replace(/\D/g, ""))} />
                  <Input
                  label="E-mail para recibo (opcional)"
                  name="galleryClientEmail"
                  type="email"
                  value={clientEmail}
                  onChange={(event) => {
                    setClientEmail(event.target.value);
                    setCheckoutError(null);
                  }}
                  autoComplete="email"
                  placeholder="voce@email.com"
                  hint="Usado apenas para enviar o comprovante do pedido."
                />
              </>
            ) : null}

            {checkoutError ? (
              <Alert tone="error">
                <p>{checkoutError}</p>
              </Alert>
            ) : null}

            <Button
              size="lg"
              fullWidth
              loading={checkingOut}
              onClick={() => void handleCheckout()}
            >
              {checkingOut
                ? "Processando..."
                : extraCount > 0
                  ? `Pagar ${formatCurrency(extraAmountCents)} e liberar download`
                  : "Confirmar seleção"}
            </Button>
            <p className="font-body text-body-sm text-on-surface-muted">
              {extraCount > 0
                ? "O download em alta resolução é liberado somente após a confirmação do pagamento."
                : "Sua seleção está dentro do pacote contratado. Nenhuma cobrança adicional será gerada."}
            </p>
          </Card>
        </div>
      ) : null}

      {lightboxPhoto ? (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-between bg-on-surface/95 p-4 md:p-8"
          role="dialog"
          aria-modal="true"
          aria-label="Visualização ampliada da fotografia"
        >
          <div className="flex items-center justify-between gap-4 text-white">
            <span className="font-label text-label-lg tabular-nums">
              {lightboxPhoto.fileName}
            </span>
            <div className="flex items-center gap-2">
              {!lightboxPhoto.reserved && !downloadableIds.has(lightboxPhoto.photoId) ? (
                <button
                  type="button"
                  onClick={event => toggleSelection(lightboxPhoto.photoId, event.shiftKey)}
                  className={cn(
                    "inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-3 py-1.5 font-label text-label-md transition-colors duration-200",
                    selectedIds.has(lightboxPhoto.photoId)
                      ? "bg-primary text-on-primary hover:bg-primary-hover"
                      : "border border-white/30 bg-surface text-on-surface hover:bg-soft-highlight",
                  )}
                >
                  <HeartIcon filled={selectedIds.has(lightboxPhoto.photoId)} />
                  {selectedIds.has(lightboxPhoto.photoId)
                    ? "Selecionada"
                    : "Selecionar"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Fechar visualização"
                className="inline-flex size-11 items-center justify-center rounded-sm bg-surface text-on-surface transition-colors duration-200 hover:bg-soft-highlight"
              >
                ×
              </button>
            </div>
          </div>

          <div className="my-4 flex min-h-0 flex-1 items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => stepLightbox(-1)}
              aria-label="Foto anterior"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm bg-surface text-on-surface transition-colors duration-200 hover:bg-soft-highlight"
            >
              ‹
            </button>
            {lightboxPhoto.previewUrl ? (
              <div className="relative flex max-h-[75vh] max-w-full items-center justify-center">
                <Image
                  src={lightboxPhoto.previewUrl}
                  alt={`Visualização ampliada de ${lightboxPhoto.fileName}`}
                  width={lightboxPhoto.width}
                  height={lightboxPhoto.height}
                  unoptimized
                  className="max-h-[75vh] w-auto max-w-full rounded-xs object-contain"
                />
                <span className="pointer-events-none absolute bottom-3 right-3 select-none rounded-xs bg-on-surface/65 px-2.5 py-1 font-label text-label-sm text-white">
                  © Mariana Olivas
                </span>
              </div>
            ) : (
              <p className="font-body text-body-md text-white">
                Prévia indisponível.
              </p>
            )}
            <button
              type="button"
              onClick={() => stepLightbox(1)}
              aria-label="Próxima foto"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm bg-surface text-on-surface transition-colors duration-200 hover:bg-soft-highlight"
            >
              ›
            </button>
          </div>

          <p className="text-center font-body text-body-sm text-white/80">
            Use as setas do teclado para navegar ou Esc para fechar.
          </p>
        </div>
      ) : null}
    </>
  );
}
