import Image from "next/image";
import { TESTIMONIAL_IMAGE } from "../home/home-content";
import { Badge } from "../ui/badge";
import { isDisplayableImageUrl } from "../ui/image-url";

export interface PublicTestimonialCardItem {
  id: string;
  clientName: string;
  content: string;
  rating: number | null;
  imageUrl: string | null;
  featured: boolean;
  createdAt: string;
}

export function resolveTestimonialImage(imageUrl: string | null): string {
  return isDisplayableImageUrl(imageUrl)
    ? imageUrl!.trim()
    : TESTIMONIAL_IMAGE.src;
}

export function TestimonialCard({
  testimonial,
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
}: {
  testimonial: PublicTestimonialCardItem;
  sizes?: string;
}) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-sm border border-border bg-surface">
      <div className="relative aspect-[4/3] overflow-hidden border-b border-border bg-surface-subtle">
        <Image
          src={resolveTestimonialImage(testimonial.imageUrl)}
          alt={
            testimonial.imageUrl
              ? `Imagem de referência de ${testimonial.clientName}`
              : TESTIMONIAL_IMAGE.alt
          }
          fill
          sizes={sizes}
          className="object-cover"
        />
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          {testimonial.featured ? <Badge>Destaque</Badge> : null}
          {testimonial.rating !== null ? (
            <Badge tone="soft" aria-label={`Nota ${testimonial.rating} de 5`}>
              {testimonial.rating}/5
            </Badge>
          ) : null}
        </div>
        <blockquote className="flex-1 text-balance font-headline text-headline-sm text-on-surface">
          “{testimonial.content}”
        </blockquote>
        <footer className="border-t border-border pt-3">
          <p className="font-title text-title-md text-on-surface">
            {testimonial.clientName}
          </p>
        </footer>
      </div>
    </article>
  );
}
