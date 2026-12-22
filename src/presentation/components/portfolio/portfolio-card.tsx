import Image from "next/image";
import Link from "next/link";
import { Badge } from "../ui/badge";
import { resolvePortfolioImage } from "./portfolio-image";
import type { PortfolioItemDto } from "./types";

function PortfolioCardContent({
  item,
  sizes,
}: {
  item: PortfolioItemDto;
  sizes: string;
}) {
  const imageCount = item.images.length || 1;
  const image = resolvePortfolioImage(item);
  return (
    <>
      <div className="relative aspect-[4/3] overflow-hidden border-b border-border bg-surface-subtle">
        {image ? (
          <Image
            src={image}
            alt={item.title}
            fill
            sizes={sizes}
            className="object-cover transition-transform duration-300 ease-image-reveal group-hover:scale-[1.02]"
          />
        ) : null}
        {imageCount > 1 ? (
          <Badge tone="muted" className="absolute right-3 top-3">
            {imageCount} fotos
          </Badge>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <Badge className="self-start">{item.category}</Badge>
        <h3 className="font-headline text-headline-sm text-on-surface transition-colors duration-200 group-hover:text-primary">
          {item.title}
        </h3>
        <p className="font-body text-body-sm text-on-surface-muted">
          {item.description || "Ensaio autoral conduzido com luz natural."}
        </p>
      </div>
    </>
  );
}

export function PortfolioCard({
  item,
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
  onOpen,
}: {
  item: PortfolioItemDto;
  sizes?: string;
  onOpen?: (item: PortfolioItemDto) => void;
}) {
  if (onOpen) {
    return (
      <button
        type="button"
        onClick={() => onOpen(item)}
        aria-label={`Abrir galeria do ensaio ${item.title}`}
        className="group flex h-full w-full flex-col overflow-hidden rounded-sm border border-border bg-surface text-left transition-colors duration-200 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <PortfolioCardContent item={item} sizes={sizes} />
      </button>
    );
  }

  return (
    <Link
      href={`/portfolio?categoria=${encodeURIComponent(item.category)}`}
      className="group flex h-full flex-col overflow-hidden rounded-sm border border-border bg-surface transition-colors duration-200 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <PortfolioCardContent item={item} sizes={sizes} />
    </Link>
  );
}
