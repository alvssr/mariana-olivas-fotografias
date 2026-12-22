"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Spinner } from "../ui/spinner";
import { PortfolioCard } from "./portfolio-card";
import { resolvePortfolioImage } from "./portfolio-image";
import { PortfolioLightbox } from "./portfolio-lightbox";
import type {
  PortfolioCollectionDto,
  PortfolioItemDto,
  PortfolioListResponse,
} from "./types";

type LoadState = "loading" | "ready" | "error";

const ALL_CATEGORIES = "Todos";

export function PortfolioGallery() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedCategory = searchParams.get("categoria") || ALL_CATEGORIES;
  const selectedCollectionId = searchParams.get("colecao") || null;

  const [items, setItems] = useState<PortfolioItemDto[]>([]);
  const [collections, setCollections] = useState<PortfolioCollectionDto[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [activeItem, setActiveItem] = useState<PortfolioItemDto | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    fetch("/api/portfolio?limit=100", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Falha ao carregar o portfólio.");
        return (await response.json()) as PortfolioListResponse;
      })
      .then((data) => {
        if (!active) return;
        setItems(data.items);
        setCollections(data.collections ?? []);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof Error && error.name === "AbortError") return;
        setState("error");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  const categories = useMemo(() => {
    const names = new Set(items.map((item) => item.category));
    if (selectedCategory !== ALL_CATEGORIES) names.add(selectedCategory);
    return [
      ALL_CATEGORIES,
      ...Array.from(names).sort((a, b) => a.localeCompare(b, "pt-BR")),
    ];
  }, [items, selectedCategory]);

  const visibleItems = useMemo(
    () =>
      items.filter(
        (item) =>
          (selectedCategory === ALL_CATEGORIES ||
            item.category === selectedCategory) &&
          (!selectedCollectionId ||
            item.collectionId === selectedCollectionId),
      ),
    [items, selectedCategory, selectedCollectionId],
  );

  const activeCollection = collections.find(
    (collection) => collection.id === selectedCollectionId,
  );

  function updateQuery(next: {
    category?: string | null;
    collectionId?: string | null;
  }) {
    const params = new URLSearchParams(searchParams.toString());
    if (next.category !== undefined) {
      if (!next.category) params.delete("categoria");
      else params.set("categoria", next.category);
    }
    if (next.collectionId !== undefined) {
      if (!next.collectionId) params.delete("colecao");
      else params.set("colecao", next.collectionId);
    }
    const query = params.toString();
    router.replace(query ? `/portfolio?${query}` : "/portfolio", {
      scroll: false,
    });
  }

  function selectCategory(category: string) {
    updateQuery({
      category: category === ALL_CATEGORIES ? null : category,
    });
  }

  function selectCollection(collectionId: string | null) {
    updateQuery({
      collectionId:
        collectionId === selectedCollectionId ? null : collectionId,
    });
  }

  function clearFilters() {
    updateQuery({ category: null, collectionId: null });
  }

  function retry() {
    setState("loading");
    setAttempt((value) => value + 1);
  }

  const closeLightbox = useCallback(() => setActiveItem(null), []);

  if (state === "loading") {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
          <Spinner />
          Carregando portfólio...
        </div>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="overflow-hidden rounded-sm border border-border bg-surface"
            >
              <div className="aspect-[4/3] animate-pulse bg-surface-subtle" />
              <div className="flex flex-col gap-2 p-5">
                <div className="h-4 w-24 animate-pulse rounded-xs bg-surface-subtle" />
                <div className="h-5 w-3/4 animate-pulse rounded-xs bg-surface-subtle" />
                <div className="h-3 w-full animate-pulse rounded-xs bg-surface-subtle" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (state === "error") {
    return (
      <Alert title="Não foi possível carregar o portfólio">
        <p>
          Ocorreu uma instabilidade ao buscar os ensaios. Tente novamente em
          instantes.
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-1 self-start"
          onClick={retry}
        >
          Tentar novamente
        </Button>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {collections.length > 0 ? (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
            <div>
              <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
                Coleções editoriais
              </p>
              <h2 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
                Explore por coleção
              </h2>
            </div>
            {selectedCollectionId ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11"
                onClick={() => updateQuery({ collectionId: null })}
              >
                Ver todas as coleções
              </Button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {collections.map((collection) => {
              const active = collection.id === selectedCollectionId;
              const coverImage = resolvePortfolioImage({
                imageUrl: collection.coverImageUrl ?? "",
              });
              return (
                <button
                  key={collection.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectCollection(collection.id)}
                  className={cn(
                    "group flex h-full flex-col overflow-hidden rounded-sm border bg-surface text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    active
                      ? "border-primary ring-2 ring-primary"
                      : "border-border hover:border-primary",
                  )}
                >
                  <div className="relative aspect-[4/3] overflow-hidden border-b border-border bg-surface-subtle">
                    {coverImage ? (
                      <Image
                        src={coverImage}
                        alt={collection.name}
                        fill
                        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                        className="object-cover transition-transform duration-300 ease-image-reveal group-hover:scale-[1.02]"
                      />
                    ) : null}
                    <Badge tone="muted" className="absolute right-3 top-3">
                      {collection.itemCount}{" "}
                      {collection.itemCount === 1 ? "ensaio" : "ensaios"}
                    </Badge>
                  </div>
                  <div className="flex flex-1 flex-col gap-1 p-4">
                    <span className="font-headline text-headline-sm text-on-surface transition-colors duration-200 group-hover:text-primary">
                      {collection.name}
                    </span>
                    {collection.description ? (
                      <span className="font-body text-body-sm text-on-surface-muted">
                        {collection.description}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="flex flex-col gap-4 border-b border-border pb-5">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filtrar categorias do portfólio"
        >
          {categories.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={active}
                onClick={() => selectCategory(category)}
                className={cn(
                  "min-h-11 rounded-sm border px-4 py-2 font-label text-label-md transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  active
                    ? "border-primary bg-soft-highlight text-on-soft-highlight"
                    : "border-border bg-surface text-on-surface-muted hover:border-primary hover:text-primary",
                )}
              >
                {category}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            className="font-body text-body-sm text-on-surface-muted tabular-nums"
            aria-live="polite"
          >
            {visibleItems.length}{" "}
            {visibleItems.length === 1
              ? "ensaio selecionado"
              : "ensaios selecionados"}
            {activeCollection ? ` · coleção ${activeCollection.name}` : ""}
          </p>
          {selectedCategory !== ALL_CATEGORIES || selectedCollectionId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11"
              onClick={clearFilters}
            >
              Limpar filtros
            </Button>
          ) : null}
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <Alert tone="info" title="Nenhum ensaio nesta seleção">
          <p>
            Ainda não há ensaios publicados para esta seleção. Explore as demais
            categorias enquanto preparamos novidades.
          </p>
          {selectedCategory !== ALL_CATEGORIES || selectedCollectionId ? (
            <Button
              variant="secondary"
              size="sm"
              className="mt-1 min-h-11 self-start"
              onClick={clearFilters}
            >
              Ver todas as categorias
            </Button>
          ) : null}
        </Alert>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => (
            <PortfolioCard key={item.id} item={item} onOpen={setActiveItem} />
          ))}
        </div>
      )}

      <PortfolioLightbox
        key={activeItem?.id ?? "closed"}
        item={activeItem}
        onClose={closeLightbox}
      />
    </div>
  );
}
