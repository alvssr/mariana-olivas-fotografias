"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CartOrderOutput } from "@/application/dtos/cart";
import { downloadTokenSchema } from "@/application/dtos/common";
import { requestOriginalDownloadOutputSchema } from "@/application/dtos/galleries";
import {
  listPublicGalleriesOutputSchema,
  listPublicGalleryPhotosOutputSchema,
  type ListPublicGalleriesOutput,
  type PublicGalleryPhoto,
  type PublicGallerySummary,
} from "@/application/dtos/public-store";
import { searchAlbumsByEventName } from "@/application/use-cases/galleries/search-albums";
import type { CartAlbum } from "@/application/use-cases/billing/estimate-cart-album";
import { GalleryLookup } from "../gallery/gallery-lookup";
import { PrivateGallery } from "../gallery/private-gallery";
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
  type PageSize,
} from "../ui/pagination";
import { Spinner } from "../ui/spinner";
import { CartCheckout } from "./cart-checkout";
import { CartSummary, CartTrust } from "./cart-summary";

type AlbumsPhase = "loading" | "ready" | "error";

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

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

export function PublicStore({ initialAlbumId, initialPrivateAlbumId }: {
  initialAlbumId?: string; initialPrivateAlbumId?: string;
} = {}) {
  const [phase, setPhase] = useState<AlbumsPhase>("loading");
  const [albums, setAlbums] = useState<ListPublicGalleriesOutput["items"]>([]);
  const [hasPublishedPrivateAlbums, setHasPublishedPrivateAlbums] = useState(false);
  const [emailAvailable, setEmailAvailable] = useState(false);
  const [albumsError, setAlbumsError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [privateAlbumPhase, setPrivateAlbumPhase] = useState<
    "locked" | "open" | null
  >(initialPrivateAlbumId ? "locked" : null);
  const [privateAlbumId, setPrivateAlbumId] = useState(initialPrivateAlbumId);

  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PublicGalleryPhoto[]>([]);
  const [photosTitle, setPhotosTitle] = useState<string | null>(null);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [photosError, setPhotosError] = useState<string | null>(null);
  const [photosPage, setPhotosPage] = useState(1);
  const [photosPageSize, setPhotosPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);
  const [cart, setCart] = useState<CartAlbum[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartOrder, setCartOrder] = useState<CartOrderOutput | null>(null);
  const [downloadTokens, setDownloadTokens] = useState<Record<string, string>>({});
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadLink, setDownloadLink] = useState<{ photoId: string; url: string } | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const photosRequestRef = useRef(0);

  const openAlbum = useCallback(async (album: PublicGallerySummary) => {
    const requestId = photosRequestRef.current + 1;
    photosRequestRef.current = requestId;
    setSelectedAlbumId(album.galleryId);
    setPhotosPage(1);
    setPhotos([]);
    setPhotosTitle(album.title);
    setPhotosError(null);
    setPhotosLoading(true);
    setLightboxIndex(null);
    setDownloadLink(null);
    setDownloadError(null);

    try {
      const params = new URLSearchParams({
        galleryId: album.galleryId,
        limit: "100",
      });
      const response = await fetch(`/api/store/photos?${params.toString()}`, {
        cache: "no-store",
      });
      const body: unknown = await response.json().catch(() => null);
      if (photosRequestRef.current !== requestId) return;
      if (!response.ok) {
        throw new Error(
          toErrorMessage(body, "Não foi possível carregar as fotos do álbum."),
        );
      }
      const parsed = listPublicGalleryPhotosOutputSchema.safeParse(body);
      if (!parsed.success) {
        throw new Error("Resposta inesperada ao carregar as fotos do álbum.");
      }
      const tokens: Record<string, string> = {};
      for (const photo of parsed.data.items) {
        const key = "album-download:" + album.galleryId + ":" + photo.photoId;
        let saved: string | null = null;
        try { saved = sessionStorage.getItem(key); } catch { /* Armazenamento desativado no navegador. */ }
        const token = downloadTokenSchema.safeParse(saved);
        if (token.success) tokens[photo.photoId] = token.data;
      }
      setDownloadTokens(tokens);
      setPhotos(parsed.data.items);
      setPhotosTitle(parsed.data.galleryTitle);
    } catch (error) {
      if (photosRequestRef.current !== requestId) return;
      setPhotosError(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar as fotos do álbum.",
      );
    } finally {
      if (photosRequestRef.current === requestId) setPhotosLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    fetch("/api/store/galleries", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            toErrorMessage(body, "Não foi possível carregar os álbuns."),
          );
        }
        const parsed = listPublicGalleriesOutputSchema.safeParse(body);
        if (!parsed.success) {
          throw new Error("Resposta inesperada ao carregar os álbuns.");
        }
        if (!active) return;
        setAlbums(parsed.data.items);
        setHasPublishedPrivateAlbums(parsed.data.hasPublishedPrivateAlbums);
        setEmailAvailable(parsed.data.orderEmailAvailable);
        setPhase("ready");
        const initialAlbum = parsed.data.items.find(({ galleryId }) => galleryId === initialAlbumId);
        if (initialAlbum) void openAlbum(initialAlbum);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof Error && error.name === "AbortError") return;
        setAlbumsError(
          error instanceof Error
            ? error.message
            : "Não foi possível carregar os álbuns.",
        );
        setPhase("error");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, initialAlbumId, openAlbum]);

  function backToAlbums() {
    photosRequestRef.current += 1;
    setSelectedAlbumId(null);
    setPhotosPage(1);
    setPhotos([]);
    setPhotosTitle(null);
    setPhotosError(null);
    setPhotosLoading(false);
    setLightboxIndex(null);
    setDownloadLink(null);
    setDownloadError(null);
  }

  function toggleCart(photo: PublicGalleryPhoto) {
    if (!selectedAlbum) return;
    setCart((current) => {
      const albumId = selectedAlbum.galleryId;
      const items = current.find((group) => group.albumId === albumId)?.items ?? [];
      const next = items.some(({ photoId }) => photoId === photo.photoId)
        ? items.filter(({ photoId }) => photoId !== photo.photoId)
        : [...items, photo];
      const otherGroups = current.filter((group) => group.albumId !== albumId);
      return next.length ? [...otherGroups, {
        albumId, title: selectedAlbum.title, kind: "PUBLIC_ALBUM", items: next,
        photoPriceCents: selectedAlbum.extraPhotoUnitPriceCents,
        discountMinQuantity: selectedAlbum.discountMinQuantity, discountPercent: selectedAlbum.discountPercent,
      }] : otherGroups;
    });
  }

  function removeAlbum(albumId: string) {
    setCart((current) => current.filter((group) => group.albumId !== albumId));
  }

  function addPrivateSelection(group: CartAlbum) {
    setCart((current) => [...current.filter(({ albumId }) => albumId !== group.albumId), group]);
    setCartOpen(true);
  }

  const lightboxPhoto =
    lightboxIndex !== null ? (photos[lightboxIndex] ?? null) : null;

  function openLightbox(photoId: string) {
    const index = photos.findIndex((photo) => photo.photoId === photoId);
    if (index >= 0) setLightboxIndex(index);
  }

  function stepLightbox(delta: number) {
    if (photos.length === 0) return;
    setLightboxIndex((current) =>
      current === null
        ? null
        : (current + delta + photos.length) % photos.length,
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
            : (current - 1 + photos.length) % photos.length,
        );
      }
      if (event.key === "ArrowRight") {
        setLightboxIndex((current) =>
          current === null ? null : (current + 1) % photos.length,
        );
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIndex, photos.length]);

  function changePhotosPageSize(size: PageSize) {
    setPhotosPageSize(size);
    setPhotosPage(1);
  }

  const selectedAlbum =
    albums.find((album) => album.galleryId === selectedAlbumId) ?? null;
  const paginatedPhotos = paginateItems(photos, photosPage, photosPageSize);
  const visiblePhotos = paginatedPhotos.items;
  const unitPriceCents = selectedAlbum?.extraPhotoUnitPriceCents ?? 0;
  const cartSize = cart.reduce((size, group) => size + group.items.length, 0);
  const albumCartIds = new Set(cart.find((group) => group.albumId === selectedAlbumId)?.items.map(({ photoId }) => photoId));
  const filteredAlbums = searchAlbumsByEventName(albums, query);

  async function prepareDownload(photoId: string) {
    if (!selectedAlbum) return;
    const token = downloadTokenSchema.safeParse(downloadTokens[photoId]);
    if (!token.success) return;
    setDownloading(true);
    setDownloadError(null);
    setDownloadLink(null);
    try {
      const response = await fetch("/api/galleries/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ galleryId: selectedAlbum.galleryId, photoId, downloadToken: token.data }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setDownloadError(toErrorMessage(body, "Não foi possível baixar o original."));
        return;
      }
      const result = requestOriginalDownloadOutputSchema.safeParse(body);
      if (!result.success) {
        setDownloadError("Resposta inesperada ao solicitar o original.");
        return;
      }
      setDownloadLink({ photoId, url: result.data.url });
    } catch {
      setDownloadError("Falha de conexão ao solicitar o original.");
    } finally {
      setDownloading(false);
    }
  }

  const discovery = (
    <section className="bg-surface" hidden={privateAlbumPhase === "open"}>
      <div className="border-b border-border py-6">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-5 px-5 md:px-8 lg:px-12">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <h1 className="font-display text-display-md-mobile text-on-surface md:text-display-md">
                Álbuns de eventos
              </h1>
            </div>
            <div className="w-full md:w-80">
              <Input
                aria-label="Buscar pelo nome do evento"
                type="search"
                name="albumSearch"
                value={query}
                maxLength={128}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar pelo nome do evento"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="font-body text-body-sm text-on-surface-muted">
              Veja as prévias dos eventos públicos{hasPublishedPrivateAlbums ? " ou abra seu álbum privado com PIN" : ""}.
            </p>
            <Button variant="secondary" onClick={() => setCartOpen(true)}>Carrinho e pedidos ({cartSize})</Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1320px] px-5 py-8 md:px-8 lg:px-12">
        {phase === "loading" ? (
          <Card className="flex items-center gap-2 p-6 font-body text-body-sm text-on-surface-muted">
            <Spinner />
            Carregando álbuns públicos...
          </Card>
        ) : null}

        {phase === "error" ? (
          <Alert title="Não foi possível carregar os álbuns">
            <p>
              {albumsError ??
                "Ocorreu uma instabilidade ao buscar os álbuns disponíveis."}
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-1 self-start"
              onClick={() => {
                setPhase("loading");
                setAlbumsError(null);
                setAttempt((value) => value + 1);
              }}
            >
              Tentar novamente
            </Button>
          </Alert>
        ) : null}

        {!selectedAlbumId ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {hasPublishedPrivateAlbums ? <GalleryLookup onOpen={() => {
              setPrivateAlbumId(undefined);
              setPrivateAlbumPhase("locked");
            }} /> : null}
            {phase === "ready" && filteredAlbums.length === 0 ? (
              <Card className="flex flex-col items-start gap-3 p-6">
                <p className="font-body text-body-md text-on-surface-muted">
                  {albums.length === 0
                    ? "Nenhum álbum público está disponível no momento."
                    : "Nenhum álbum público encontrado para essa busca."}
                </p>
                {albums.length > 0 ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setQuery("")}
                  >
                    Limpar busca
                  </Button>
                ) : null}
              </Card>
            ) : null}
            {filteredAlbums.map((album) => (
                <article
                  key={album.galleryId}
                  className="flex flex-col overflow-hidden rounded-sm border border-border bg-surface transition-colors duration-200 hover:border-primary"
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-surface-subtle">
                    {album.coverPreviewUrl ? (
                      <Image
                        src={album.coverPreviewUrl}
                        alt={`Capa do álbum ${album.title}`}
                        width={1200}
                        height={900}
                        unoptimized
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center px-4 text-center font-body text-body-sm text-on-surface-muted">
                        Capa em preparação
                      </div>
                    )}
                    <span className="pointer-events-none absolute bottom-2 right-2 select-none rounded-xs bg-on-surface/65 px-2 py-0.5 font-label text-label-sm text-white">
                      © Mariana Olivas
                    </span>
                    <Badge tone="soft" className="absolute left-2 top-2">
                      Álbum público
                    </Badge>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <div className="flex flex-col gap-1">
                      <h2 className="font-headline text-headline-sm text-on-surface">
                        {album.title}
                      </h2>
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3">
                      <span className="font-title text-title-md text-on-surface tabular-nums">
                        {formatCurrency(album.extraPhotoUnitPriceCents)}
                        <span className="font-body text-body-sm text-on-surface-muted">
                          {" "}
                          / foto
                        </span>
                      </span>
                      <Button
                        size="sm"
                        onClick={() => void openAlbum(album)}
                      >
                        Abrir álbum
                      </Button>
                    </div>
                  </div>
                </article>
            ))}
          </div>
        ) : null}

        {selectedAlbum ? (
          <>
            <div className="mb-6 flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
              <div className="flex flex-col gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="-ml-2 self-start"
                  onClick={backToAlbums}
                >
                  ← Todos os álbuns
                </Button>
                <h2 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
                  {photosTitle ?? selectedAlbum.title}
                </h2>
                <p className="font-body text-body-md text-on-surface-muted">
                  Selecione as fotos que deseja comprar. Cada foto custa{" "}
                  <span className="font-title text-title-md text-on-surface tabular-nums">
                    {formatCurrency(unitPriceCents)}
                  </span>
                  .
                </p>
              </div>
              <Badge tone="soft" className="self-start">
                {photos.length} foto(s) no álbum
              </Badge>
            </div>

            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
              <div className="lg:col-span-8">
                {photosLoading ? (
                  <Card className="flex items-center gap-2 p-6 font-body text-body-sm text-on-surface-muted">
                    <Spinner />
                    Carregando prévias do álbum...
                  </Card>
                ) : null}

                {photosError ? (
                  <Alert title="Não foi possível carregar o álbum">
                    <p>{photosError}</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-1 self-start"
                      onClick={() => void openAlbum(selectedAlbum)}
                    >
                      Tentar novamente
                    </Button>
                  </Alert>
                ) : null}

                {!photosLoading && !photosError && photos.length === 0 ? (
                  <Card className="p-6 font-body text-body-md text-on-surface-muted">
                    Este álbum ainda não possui fotos publicadas.
                  </Card>
                ) : null}

                {!photosLoading && !photosError && photos.length > 0 ? (
                  <div className="mb-4">
                    {downloadError ? <Alert tone="error">{downloadError}</Alert> : null}
                  </div>
                ) : null}
                {!photosLoading && !photosError && photos.length > 0 ? (
                  <PaginationControls
                    page={paginatedPhotos.page}
                    totalPages={paginatedPhotos.totalPages}
                    totalItems={paginatedPhotos.totalItems}
                    pageSize={photosPageSize}
                    onPageChange={setPhotosPage}
                    onPageSizeChange={changePhotosPageSize}
                    itemLabel="foto(s)"
                    className="mb-4 rounded-sm border border-border bg-surface px-4 py-3"
                  />
                ) : null}
                {!photosLoading && !photosError && photos.length > 0 ? (
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {visiblePhotos.map((photo) => {
                      const inCart = albumCartIds.has(photo.photoId);
                      return (
                        <article
                          key={photo.photoId}
                          className={cn(
                            "flex flex-col overflow-hidden rounded-sm border bg-surface",
                            inCart
                              ? "border-2 border-primary ring-2 ring-soft-highlight"
                              : "border-border",
                          )}
                        >
                          <div className="relative aspect-[4/3] overflow-hidden bg-surface-subtle">
                            {photo.previewUrl ? (
                              <button
                                type="button"
                                onClick={() => openLightbox(photo.photoId)}
                                aria-label={`Ampliar prévia de ${photo.fileName}`}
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
                          </div>
                          <div
                            className={cn(
                              "flex items-center justify-between gap-2 border-t border-border px-4 py-2.5",
                              inCart ? "bg-soft-highlight" : "bg-surface",
                            )}
                          >
                            <span
                              className={cn(
                                "truncate font-label text-label-md tabular-nums",
                                inCart
                                  ? "text-on-soft-highlight"
                                  : "text-on-surface-muted",
                              )}
                            >
                              {photo.fileName}
                            </span>
                            <button
                              type="button"
                               onClick={() => toggleCart(photo)}
                              aria-pressed={inCart}
                              className={cn(
                                "inline-flex min-h-[44px] shrink-0 items-center rounded-sm px-2.5 py-1 font-label text-label-sm transition-colors duration-200",
                                inCart
                                  ? "bg-primary text-on-primary hover:bg-primary-hover"
                                  : "border border-border bg-surface text-on-surface hover:border-primary",
                              )}
                            >
                              {inCart ? "No carrinho" : "Adicionar"}
                            </button>
                          </div>
                          {downloadLink?.photoId === photo.photoId ? (
                            <ButtonLink href={downloadLink.url} target="_blank" rel="noopener noreferrer" size="sm">
                              Baixar original
                            </ButtonLink>
                          ) : downloadTokens[photo.photoId] ? (
                            <Button size="sm" variant="secondary" disabled={downloading} onClick={() => void prepareDownload(photo.photoId)}>
                              Solicitar original
                            </Button>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              <aside className="lg:col-span-4 lg:sticky lg:top-28">
                <Card className="flex flex-col gap-5 p-5 md:p-6">
                  <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
                    <div>
                      <h2 className="font-headline text-headline-md text-on-surface">
                        Seu carrinho
                      </h2>
                      <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                        {cartSize === 0
                          ? "Nenhuma foto selecionada"
                          : cartSize === 1
                            ? "1 foto selecionada"
                            : `${cartSize} fotos selecionadas`}
                      </p>
                    </div>
                    <Badge tone={cartSize > 0 ? "primary" : "muted"}>
                      {cartSize}
                    </Badge>
                  </div>

                  {cartSize === 0 ? (
                    <p className="font-body text-body-sm text-on-surface-muted">
                      Toque em &quot;Adicionar&quot; nas fotos ao lado para
                      montar seu pedido.
                    </p>
                  ) : (
                    <CartSummary groups={cart} removeAlbum={removeAlbum} />
                  )}
                  <Button size="lg" fullWidth disabled={cartSize === 0} onClick={() => setCartOpen(true)}>
                    Continuar para checkout
                  </Button>
                  <CartTrust emailAvailable={emailAvailable} />
                </Card>
              </aside>
            </div>
          </>
        ) : null}
      </div>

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
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              aria-label="Fechar visualização"
              className="inline-flex size-11 items-center justify-center rounded-sm bg-surface text-on-surface transition-colors duration-200 hover:bg-soft-highlight"
            >
              ×
            </button>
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
            Prévia protegida com marca d&apos;água. Use as setas para navegar ou Esc para fechar.
          </p>
        </div>
      ) : null}
    </section>
  );

  return (
    <>
      {discovery}
      {privateAlbumPhase ? (
        <>
          {privateAlbumPhase === "open" ? (
            <div className="mx-auto max-w-[1440px] px-5 py-4 md:px-8 lg:px-12">
              <Button variant="secondary" onClick={() => setPrivateAlbumPhase(null)}>
                Voltar aos álbuns
              </Button>
              <Button variant="secondary" className="ml-2" onClick={() => setCartOpen(true)}>
                Carrinho e pedidos ({cartSize})
              </Button>
            </div>
          ) : null}
          <PrivateGallery
            galleryId={privateAlbumId}
            initialEventName={query}
            onClose={() => setPrivateAlbumPhase(null)}
            onOpened={() => setPrivateAlbumPhase("open")}
            onAddToCart={addPrivateSelection}
            cartOrder={cartOrder}
          />
        </>
      ) : null}
      <CartCheckout
        groups={cart}
        open={cartOpen}
        onOpen={() => setCartOpen(true)}
        onClose={() => setCartOpen(false)}
        removeAlbum={removeAlbum}
        onPurchase={(purchased) => setCart((current) => current.filter((group) => !purchased.includes(group)))}
        onStatus={setCartOrder}
        emailAvailable={emailAvailable}
      />
    </>
  );
}
