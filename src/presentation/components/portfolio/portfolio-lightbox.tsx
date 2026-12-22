"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { resolvePortfolioItemImages } from "./portfolio-image";
import type { PortfolioItemDto } from "./types";

export function PortfolioLightbox({
  item,
  onClose,
}: {
  item: PortfolioItemDto | null;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!item) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [item, onClose]);

  if (!item) return null;
  const images = resolvePortfolioItemImages(item);
  if (images.length === 0) return null;
  const total = images.length;
  const safeIndex = Math.min(Math.max(index, 0), total - 1);
  const current = images[safeIndex]!;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Galeria do ensaio ${item.title}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-text-primary/70 p-4 sm:p-8"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-sm border border-border bg-surface">
        <header className="flex items-start justify-between gap-4 border-b border-border p-4 sm:p-5">
          <div className="flex min-w-0 flex-col gap-1">
            <Badge className="self-start">{item.category}</Badge>
            <h2 className="truncate font-headline text-headline-md text-on-surface">
              {item.title}
            </h2>
            {item.description ? (
              <p className="font-body text-body-sm text-on-surface-muted">
                {item.description}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-11 min-w-11 shrink-0 px-3"
            aria-label="Fechar galeria"
            onClick={onClose}
          >
            Fechar
          </Button>
        </header>

        <div className="relative flex min-h-[240px] flex-1 items-center justify-center bg-surface-subtle">
          <div className="relative aspect-[4/3] w-full max-h-[70vh]">
            <Image
              src={current}
              alt={`${item.title} — foto ${safeIndex + 1} de ${total}`}
              fill
              sizes="(min-width: 1024px) 80vw, 100vw"
              className="object-contain"
            />
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4 sm:p-5">
          <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
            Foto {safeIndex + 1} de {total}
          </span>
          {total > 1 ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11"
                disabled={safeIndex === 0}
                onClick={() => setIndex((safeIndex - 1 + total) % total)}
              >
                Anterior
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11"
                disabled={safeIndex === total - 1}
                onClick={() => setIndex((safeIndex + 1) % total)}
              >
                Próxima
              </Button>
            </div>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
