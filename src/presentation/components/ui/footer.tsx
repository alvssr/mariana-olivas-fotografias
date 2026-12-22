import Link from "next/link";
import { Suspense } from "react";
import type { SiteContentOutput } from "@/application/dtos/site-content";
import { DEFAULT_SITE_CONTENT } from "@/application/use-cases/site-content/site-content-defaults";
import { loadPublicSiteContent } from "@/presentation/http/load-public-site-content";

const FOOTER_LINKS = [
  { label: "Portfólio", href: "/portfolio" },
  { label: "Orçamento", href: "/orcamento" },
  { label: "Galeria", href: "/galeria" },
  { label: "Proposta comercial", href: "/proposta" },
  { label: "Acesso do estúdio", href: "/admin" },
] as const;

export function Footer() {
  return (
    <Suspense fallback={<FooterContent studio={DEFAULT_SITE_CONTENT.studio} />}>
      <PublicFooterContent />
    </Suspense>
  );
}

async function PublicFooterContent() {
  const { studio } = await loadPublicSiteContent();
  return <FooterContent studio={studio} />;
}

function FooterContent({ studio }: { studio: SiteContentOutput["studio"] }) {
  return (
    <footer className="border-t border-border bg-surface py-8">
      <div className="mx-auto flex max-w-[var(--page-container-width,1320px)] flex-col items-start justify-between gap-6 px-5 md:flex-row md:items-center md:px-8 lg:px-12">
        <div className="flex min-w-0 flex-col gap-1 wrap-anywhere">
          <span className="font-headline text-headline-sm text-on-surface">
            {studio.name}
          </span>
          <span className="font-body text-body-sm text-on-surface-muted">
            {studio.location} ·{" "}
            <a href={`mailto:${studio.email}`} className="break-all hover:text-primary">
              {studio.email}
            </a>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4 md:gap-6">
          {FOOTER_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="font-label text-label-md text-on-surface-muted transition-colors duration-200 hover:text-primary"
            >
              {link.label}
            </Link>
          ))}
          <a
            href={`https://instagram.com/${studio.instagramHandle}`}
            className="font-body text-body-sm text-on-surface-muted hover:text-primary"
          >
            {`@${studio.instagramHandle}`}
          </a>
        </div>
      </div>
    </footer>
  );
}
