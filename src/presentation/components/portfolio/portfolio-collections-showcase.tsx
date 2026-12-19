"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ListPortfolioCollectionsOutput } from "@/application/dtos/portfolio";
import { HOME_CATEGORIES, shouldBypassImageOptimization } from "../home/home-content";
import { ButtonLink } from "../ui/button";
import { resolvePortfolioImage } from "./portfolio-image";
import type { PortfolioCollectionDto } from "./types";

interface ShowcaseCard {
  key: string;
  href: string;
  name: string;
  description: string;
  count?: string;
  image: string;
  alt: string;
}

function fallbackCards(): ShowcaseCard[] {
  return HOME_CATEGORIES.map((category) => ({
    key: category.name,
    href: `/portfolio?categoria=${encodeURIComponent(category.filter)}`,
    name: category.name,
    description: category.description,
    image: category.image,
    alt: category.alt,
  }));
}

function collectionCards(
  collections: PortfolioCollectionDto[],
): ShowcaseCard[] {
  return collections.map((collection) => ({
    key: collection.id,
    href: `/portfolio?colecao=${encodeURIComponent(collection.id)}`,
    name: collection.name,
    description:
      collection.description || "Seleção editorial do estúdio.",
    count: `${collection.itemCount} ${
      collection.itemCount === 1 ? "ensaio" : "ensaios"
    }`,
    image: resolvePortfolioImage({
      imageUrl: collection.coverImageUrl ?? "",
      category: collection.name,
    }),
    alt: `Capa da coleção ${collection.name}`,
  }));
}

export function PortfolioCollectionsShowcase() {
  const [cards, setCards] = useState<ShowcaseCard[] | null>(null);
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
        setCards(data.useCategoryFallback ? fallbackCards() : collectionCards(data.items));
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
    <section className="mx-auto max-w-[1320px] px-5 py-section-sm md:px-8 lg:px-12 lg:py-section-lg">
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
      {!failed && !cards ? <p role="status">Carregando coleções…</p> : null}
      {cards?.length === 0 ? <p>Nenhuma coleção publicada.</p> : null}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        {cards?.map((card) => (
          <Link
            key={card.key}
            href={card.href}
            className="group flex h-full flex-col overflow-hidden rounded-sm border border-border bg-surface transition-colors duration-200 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <div className="relative aspect-[4/3] overflow-hidden border-b border-border bg-surface-subtle">
              <Image
                src={card.image}
                unoptimized={shouldBypassImageOptimization(card.image)}
                alt={card.alt}
                fill
                sizes="(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 100vw"
                className="object-cover transition-transform duration-300 ease-image-reveal group-hover:scale-[1.02]"
              />
            </div>
            <div className="flex flex-1 flex-col justify-between gap-3 p-6">
              <div>
                <h3 className="font-headline text-headline-sm text-on-surface transition-colors duration-200 group-hover:text-primary">
                  {card.name}
                </h3>
                <p className="mt-1 font-body text-body-sm text-on-surface-muted">
                  {card.description}
                </p>
              </div>
              {card.count ? (
                <span className="border-t border-border pt-3 font-label text-label-md text-primary">
                  {card.count}
                </span>
              ) : null}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
