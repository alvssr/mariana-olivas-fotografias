"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ButtonLink } from "./button";
import { cn } from "./cn";

const NAV_ITEMS = [
  { label: "Portfólio", href: "/portfolio" },
  { label: "Como funciona", href: "/#como-funciona" },
  { label: "Agenda", href: "/#agenda" },
  { label: "Depoimentos", href: "/#depoimentos" },
  { label: "Sobre", href: "/#sobre" },
  { label: "Galeria", href: "/galeria" },
  { label: "Galeria privada", href: "/galeria-privada" },
] as const;

function MenuIcon() {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function HeaderNavigation({ studioName }: { studioName: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) =>
    (href === "/portfolio" && pathname.startsWith("/portfolio")) ||
    (href === "/galeria" && (pathname === "/galeria" || pathname.startsWith("/galeria/"))) ||
    (href === "/galeria-privada" && pathname.startsWith("/galeria-privada"));

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface">
      <div className="mx-auto flex h-20 max-w-[var(--page-container-width,1320px)] items-center justify-between gap-4 px-5 md:px-8 lg:px-12">
        <Link
          href="/"
          className="line-clamp-2 min-w-0 rounded-xs font-headline text-title-lg tracking-tight wrap-anywhere text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-headline-sm"
        >
          {studioName}
        </Link>

        <nav
          className="hidden items-center gap-6 whitespace-nowrap xl:flex 2xl:gap-8"
          aria-label="Navegação principal"
        >
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={cn(
                "font-label text-label-lg transition-colors duration-200",
                isActive(item.href)
                  ? "text-primary underline underline-offset-4"
                  : "text-on-surface-muted hover:text-primary",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <ButtonLink
            href="/orcamento"
            className="whitespace-nowrap max-sm:hidden"
            size="md"
          >
            Solicitar orçamento
          </ButtonLink>
          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
            aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}
            className="inline-flex size-10 items-center justify-center rounded-sm border border-border bg-surface text-on-surface transition-colors duration-200 hover:bg-soft-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary xl:hidden"
          >
            {mobileOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div
          id="mobile-navigation"
          className="border-t border-border bg-surface px-5 py-6 md:px-8 lg:px-12 xl:hidden"
        >
          <nav className="flex flex-col gap-4" aria-label="Navegação mobile">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(
                  "font-label text-label-lg",
                  isActive(item.href)
                    ? "text-primary"
                    : "text-on-surface hover:text-primary",
                )}
              >
                {item.label}
              </Link>
            ))}
            <ButtonLink
              href="/orcamento"
              className="mt-2"
              fullWidth
              size="lg"
              onClick={() => setMobileOpen(false)}
            >
              Solicitar orçamento
            </ButtonLink>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
