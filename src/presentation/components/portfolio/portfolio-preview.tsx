"use client";

import { useEffect, useState } from "react";
import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { PortfolioCard } from "./portfolio-card";
import type { PortfolioItemDto, PortfolioListResponse } from "./types";

type LoadState = "loading" | "ready" | "error";

const PREVIEW_LIMIT = 3;

export function PortfolioPreview() {
  const [items, setItems] = useState<PortfolioItemDto[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    fetch(`/api/portfolio?limit=${PREVIEW_LIMIT}`, {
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

  function retry() {
    setState("loading");
    setAttempt((value) => value + 1);
  }

  return (
    <section className="border-y border-border bg-surface py-section-sm lg:py-section-lg">
      <div className="mx-auto max-w-[var(--page-container-width)] px-5 md:px-8 lg:px-12">
        <div className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
          <div className="flex flex-col gap-1">
            <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
              Últimos ensaios
            </p>
            <h2 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
              Histórias recentes do estúdio
            </h2>
          </div>
          <ButtonLink
            href="/portfolio"
            variant="secondary"
            size="sm"
            className="self-start md:self-auto"
          >
            Ver portfólio completo
          </ButtonLink>
        </div>

        {state === "loading" ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
              <Spinner />
              Carregando ensaios recentes...
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: PREVIEW_LIMIT }).map((_, index) => (
                <div
                  key={index}
                  className="overflow-hidden rounded-sm border border-border bg-surface"
                >
                  <div className="aspect-[4/3] animate-pulse bg-surface-subtle" />
                  <div className="flex flex-col gap-2 p-5">
                    <div className="h-4 w-20 animate-pulse rounded-xs bg-surface-subtle" />
                    <div className="h-5 w-3/4 animate-pulse rounded-xs bg-surface-subtle" />
                    <div className="h-3 w-full animate-pulse rounded-xs bg-surface-subtle" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {state === "error" ? (
          <Alert title="Não foi possível carregar o portfólio">
            <p>
              Ocorreu uma instabilidade ao buscar os ensaios recentes. Tente
              novamente em instantes.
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
        ) : null}

        {state === "ready" && items.length === 0 ? (
          <Alert tone="info" title="Novos ensaios em breve">
            <p>
              Estamos preparando a próxima coleção. Enquanto isso, conheça as
              categorias do portfólio.
            </p>
          </Alert>
        ) : null}

        {state === "ready" && items.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <PortfolioCard key={item.id} item={item} />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
