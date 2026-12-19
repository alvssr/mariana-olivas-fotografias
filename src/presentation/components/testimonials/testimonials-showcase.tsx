"use client";

import { useEffect, useState } from "react";
import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { Spinner } from "../ui/spinner";
import {
  TestimonialCard,
  type PublicTestimonialCardItem,
} from "./testimonial-card";

type LoadState = "loading" | "ready" | "error";

const DEFAULT_TESTIMONIAL: PublicTestimonialCardItem = {
  id: "fallback-testimonial",
  clientName: "Camila Ferreira & Henrique Duarte",
  content:
    "A Mariana nos deixou completamente à vontade desde o primeiro café. Quando abrimos a galeria, revivemos cada abraço e cada silêncio do nosso casamento exatamente como sentimos.",
  rating: null,
  imageUrl: null,
  featured: false,
  createdAt: "2026-10-01T12:00:00.000Z",
};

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

  const visible =
    state === "ready" && items.length > 0 ? items : [DEFAULT_TESTIMONIAL];

  return (
    <section
      id="depoimentos"
      className="border-b border-border bg-surface py-section-sm lg:py-section-lg"
    >
      <div className="mx-auto max-w-[1320px] px-5 md:px-8 lg:px-12">
        <div className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
          <div className="flex max-w-2xl flex-col gap-1">
            <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
              Relato de clientes
            </p>
            <h2 className="text-balance font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
              Histórias de quem viveu o processo
            </h2>
          </div>
          <ButtonLink
            href="/proposta"
            variant="ghost"
            size="sm"
            className="min-h-11 self-start md:self-auto"
          >
            Ver exemplo de proposta exclusiva
          </ButtonLink>
        </div>

        {state === "loading" ? (
          <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
            <Spinner />
            Carregando depoimentos...
          </div>
        ) : null}

        {state === "error" ? (
          <Alert tone="info" title="Depoimentos temporariamente indisponíveis">
            <p>
              Não foi possível carregar os relatos atualizados. Enquanto isso,
              veja um depoimento do estúdio.
            </p>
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

        {state === "ready" ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((testimonial) => (
              <TestimonialCard key={testimonial.id} testimonial={testimonial} />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
