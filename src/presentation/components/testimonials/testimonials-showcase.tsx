"use client";

import { useEffect, useState } from "react";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import {
  TestimonialCard,
  type PublicTestimonialCardItem,
} from "./testimonial-card";

type LoadState = "loading" | "ready" | "error";

export function TestimonialsShowcase() {
  const [items, setItems] = useState<PublicTestimonialCardItem[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetch("/api/testimonials?limit=6", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Falha ao carregar depoimentos.");
        return (await response.json()) as {
          items: PublicTestimonialCardItem[];
        };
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
    <section
      id="depoimentos"
      className="scroll-mt-24 border-b border-border bg-surface py-section-sm lg:py-section-lg"
    >
      <div className="mx-auto max-w-[var(--page-container-width)] px-5 md:px-8 lg:px-12">
        <div className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
          <div className="flex max-w-2xl flex-col gap-1">
            <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
              Relato de clientes
            </p>
            <h2 className="text-balance font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
              Histórias de quem viveu o processo
            </h2>
          </div>
        </div>

        {state === "loading" ? (
          <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
            <Spinner />
            Carregando depoimentos...
          </div>
        ) : null}

        {state === "error" ? (
          <Alert tone="info" title="Depoimentos temporariamente indisponíveis">
            <p>Não foi possível carregar os relatos.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-1 min-h-11 self-start"
              onClick={retry}
            >
              Tentar novamente
            </Button>
          </Alert>
        ) : null}

        {state === "ready" && items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-muted">
            Nenhum depoimento publicado.
          </p>
        ) : null}

        {state === "ready" && items.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {items.map((testimonial) => (
              <TestimonialCard key={testimonial.id} testimonial={testimonial} />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
