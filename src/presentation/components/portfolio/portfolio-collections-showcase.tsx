"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ListPortfolioCollectionsOutput } from "@/application/dtos/portfolio";
import { shouldBypassImageOptimization } from "../home/home-content";
import { ButtonLink } from "../ui/button";
import { isDisplayableImageUrl } from "../ui/image-url";
import type { PortfolioCollectionDto } from "./types";

export function PortfolioCollectionsShowcase() {
  const [collections, setCollections] = useState<PortfolioCollectionDto[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetch("/api/portfolio/collections", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Falha ao carregar coleções.");
        return (await response.json()) as ListPortfolioCollectionsOutput;
      })
      .then((data) => {
        if (!active) return;
        setCollections(data.items);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  return (
    <section className="mx-auto max-w-[var(--page-container-width)] px-5 py-section-sm md:px-8 lg:px-12 lg:py-section-lg">
      <div className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
        <div className="flex flex-col gap-1">
          <h2 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
            Coleções de portfólio
          </h2>
          <p className="font-body text-body-md text-on-surface-muted">
            Explore ensaios completos e
            detalhes de cada narrativa.
          </p>
        </div>
        <ButtonLink
          href="/portfolio"
          variant="ghost"
          size="sm"
          className="self-start md:self-auto"
        >
          Ver todas as galerias
        </ButtonLink>
      </div>

      {failed ? <p role="status">Coleções temporariamente indisponíveis.</p> : null}
      {!failed && !collections ? <p role="status">Carregando coleções…</p> : null}
      {collections?.length === 0 ? <p>Nenhuma coleção publicada.</p> : null}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        {collections?.map(({ id, name, description, itemCount, coverImageUrl }) => (
          <Link
            key={id}
            href={`/portfolio?colecao=${encodeURIComponent(id)}`}
            className="group flex h-full flex-col overflow-hidden rounded-sm border border-border bg-surface transition-colors duration-200 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <div className="relative aspect-[4/3] overflow-hidden border-b border-border bg-surface-subtle">
              {coverImageUrl && isDisplayableImageUrl(coverImageUrl) ? (
                <Image
                  src={coverImageUrl}
                  unoptimized={shouldBypassImageOptimization(coverImageUrl)}
                  alt={`Capa da coleção ${name}`}
                  fill
                  sizes="(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 100vw"
                  className="object-cover transition-transform duration-300 ease-image-reveal group-hover:scale-[1.02]"
                />
              ) : null}
            </div>
            <div className="flex flex-1 flex-col justify-between gap-3 p-6">
              <div>
                <h3 className="font-headline text-headline-sm text-on-surface transition-colors duration-200 group-hover:text-primary">
                  {name}
                </h3>
                <p className="mt-1 font-body text-body-sm text-on-surface-muted">
                  {description || "Seleção editorial do estúdio."}
                </p>
              </div>
              <span className="border-t border-border pt-3 font-label text-label-md text-primary">
                {itemCount} {itemCount === 1 ? "ensaio" : "ensaios"}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
