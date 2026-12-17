import Link from "next/link";

const FOOTER_LINKS = [
  { label: "Portfólio", href: "/portfolio" },
  { label: "Orçamento", href: "/orcamento" },
  { label: "Loja de álbuns", href: "/loja" },
  { label: "Área do cliente", href: "/galeria" },
  { label: "Proposta comercial", href: "/proposta" },
  { label: "Acesso do estúdio", href: "/admin" },
] as const;

export function Footer() {
  return (
    <footer className="border-t border-border bg-surface py-8">
      <div className="mx-auto flex max-w-[1320px] flex-col items-start justify-between gap-6 px-5 md:flex-row md:items-center md:px-8 lg:px-12">
        <div className="flex flex-col gap-1">
          <span className="font-headline text-headline-sm text-on-surface">
            Mariana Olivas Fotografias
          </span>
          <span className="font-body text-body-sm text-on-surface-muted">
            Estúdio em Pinheiros, São Paulo · contato@marianaolivas.com.br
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
          <span className="font-body text-body-sm text-on-surface-muted">
            @marianaolivasfoto
          </span>
        </div>
      </div>
    </footer>
  );
}
