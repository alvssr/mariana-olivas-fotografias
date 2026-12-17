"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Spinner } from "../ui/spinner";
import { PortfolioCard } from "./portfolio-card";
import type { PortfolioItemDto, PortfolioListResponse } from "./types";

type LoadState = "loading" | "ready" | "error";

const ALL_CATEGORIES = "Todos";

export function PortfolioGallery() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selected = searchParams.get("categoria") || ALL_CATEGORIES;

  const [items, setItems] = useState<PortfolioItemDto[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);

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
    if (selected !== ALL_CATEGORIES) names.add(selected);
    return [
      ALL_CATEGORIES,
      ...Array.from(names).sort((a, b) => a.localeCompare(b, "pt-BR")),
    ];
  }, [items, selected]);

  const visibleItems = useMemo(
    () =>
      selected === ALL_CATEGORIES
        ? items
        : items.filter((item) => item.category === selected),
    [items, selected],
  );

  function selectCategory(category: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (category === ALL_CATEGORIES) {
      params.delete("categoria");
    } else {
      params.set("categoria", category);
    }
    const query = params.toString();
    router.replace(query ? `/portfolio?${query}` : "/portfolio", {
      scroll: false,
    });
  }

  function retry() {
    setState("loading");
    setAttempt((value) => value + 1);
  }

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
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 border-b border-border pb-5">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filtrar categorias do portfólio"
        >
          {categories.map((category) => {
            const active = selected === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={active}
                onClick={() => selectCategory(category)}
                className={cn(
                  "rounded-sm border px-4 py-2 font-label text-label-md transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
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
        <p
          className="font-body text-body-sm text-on-surface-muted tabular-nums"
          aria-live="polite"
        >
          {visibleItems.length}{" "}
          {visibleItems.length === 1
            ? "ensaio selecionado"
            : "ensaios selecionados"}
        </p>
      </div>

      {visibleItems.length === 0 ? (
        <Alert tone="info" title="Nenhum ensaio nesta categoria">
          <p>
            Ainda não há ensaios publicados para esta seleção. Explore as demais
            categorias enquanto preparamos novidades.
          </p>
          {selected !== ALL_CATEGORIES ? (
            <Button
              variant="secondary"
              size="sm"
              className="mt-1 self-start"
              onClick={() => selectCategory(ALL_CATEGORIES)}
            >
              Ver todas as categorias
            </Button>
          ) : null}
        </Alert>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => (
            <PortfolioCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
