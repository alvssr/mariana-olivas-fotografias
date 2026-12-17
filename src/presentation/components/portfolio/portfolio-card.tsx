import Image from "next/image";
import Link from "next/link";
import { Badge } from "../ui/badge";
import { resolvePortfolioImage } from "./portfolio-image";
import type { PortfolioItemDto } from "./types";

export function PortfolioCard({
  item,
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
}: {
  item: PortfolioItemDto;
  sizes?: string;
}) {
  return (
    <Link
      href={`/portfolio?categoria=${encodeURIComponent(item.category)}`}
      className="group flex h-full flex-col overflow-hidden rounded-sm border border-border bg-surface transition-colors duration-200 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="relative aspect-[4/3] overflow-hidden border-b border-border bg-surface-subtle">
        <Image
          src={resolvePortfolioImage(item)}
          alt={item.title}
          fill
          sizes={sizes}
          className="object-cover transition-transform duration-300 ease-image-reveal group-hover:scale-[1.02]"
        />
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
    </Link>
  );
}
