"use client";

import {
  faBars,
  faCamera,
  faImages,
  faPenToSquare,
  faStar,
  faTableColumns,
  faUser,
  faWallet,
} from "@fortawesome/free-solid-svg-icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cn } from "../../ui/cn";
import { AdminIcon } from "../admin-icon";
import { AdminLogoutButton } from "../auth/admin-logout-button";

const NAV_ITEMS = [
  { href: "/admin", label: "Dashboard Financeiro", icon: faWallet },
  { href: "/admin/crm", label: "CRM de Orçamentos", icon: faTableColumns },
  { href: "/admin/galerias", label: "Gestão de Galerias", icon: faImages },
  { href: "/admin/portfolio", label: "Portfólio", icon: faCamera },
  { href: "/admin/depoimentos", label: "Depoimentos", icon: faStar },
  { href: "/admin/conteudo", label: "Sobre e Hero", icon: faPenToSquare },
  { href: "/admin/perfil", label: "Perfil", icon: faUser },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-2" aria-label="Menu administrativo">
      {NAV_ITEMS.map((item) => {
        const active =
          item.href === "/admin"
            ? pathname === "/admin"
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-sm border px-3.5 py-2.5 font-label text-label-md transition-colors duration-state-change",
              active
                ? "border-finance-pine-border bg-finance-pine-soft text-on-soft-highlight"
                : "border-transparent text-on-surface-muted hover:bg-soft-highlight hover:text-on-soft-highlight",
            )}
          >
            <AdminIcon icon={item.icon} className="shrink-0 text-base" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-border bg-surface px-4 py-8 lg:flex">
        <div className="flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-1 border-b border-border pb-gutter-md">
            <Link
              href="/admin"
              className="font-headline text-headline-sm tracking-tight text-on-surface"
            >
              Mariana Olivas
            </Link>
            <span className="font-label text-label-sm uppercase tracking-[0.2em] text-on-surface-muted">
              Estúdio · Admin
            </span>
          </div>
          <NavLinks />
        </div>

        <div className="mt-gutter-xl flex items-center gap-3 border-t border-border pt-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary font-label text-label-md text-on-primary">
            MO
          </div>
          <div className="min-w-0">
            <p className="truncate font-label text-label-md text-on-surface">
              Mariana Olivas
            </p>
            <p className="truncate font-body text-body-sm text-on-surface-muted">
              Estúdio · Admin
            </p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-border bg-surface px-5 py-4 md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen((open) => !open)}
              aria-label="Abrir menu administrativo"
              aria-expanded={drawerOpen}
              className="inline-flex h-11 w-11 items-center justify-center rounded-sm border border-border text-on-surface hover:bg-soft-highlight lg:hidden"
            >
              <AdminIcon icon={faBars} />
            </button>
            <div>
              <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
                {title}
              </h1>
              {subtitle ? (
                <p className="font-body text-body-sm text-on-surface-muted">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {actions}
            <AdminLogoutButton />
          </div>
        </header>

        {drawerOpen ? (
          <div className="border-b border-border bg-surface px-5 py-gutter-md lg:hidden">
            <NavLinks onNavigate={() => setDrawerOpen(false)} />
          </div>
        ) : null}

        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
