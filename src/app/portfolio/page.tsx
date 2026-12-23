import type { Metadata } from "next";
import { Suspense } from "react";
import { PortfolioGallery } from "@/presentation/components/portfolio/portfolio-gallery";
import { ButtonLink } from "@/presentation/components/ui/button";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";
import { Spinner } from "@/presentation/components/ui/spinner";

export const metadata: Metadata = {
  title: "Portfólio",
  description:
    "Portfólio editorial de Mariana Olivas Fotografias — casamentos intimistas, gestantes, famílias e retratos autorais.",
};

export default function PortfolioPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background [--page-container-width:1640px]">
      <Header />

      <main className="flex-1">
        <section className="border-b border-border bg-surface py-section-sm">
          <div className="mx-auto flex max-w-[var(--page-container-width)] flex-col gap-6 px-5 md:px-8 lg:px-12">
            <div className="flex flex-col gap-2">
              <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
                Curadoria por categoria
              </p>
              <h1 className="font-display text-display-md-mobile text-on-surface md:text-display-md">
                Portfólio
              </h1>
              <p className="max-w-2xl font-body text-body-lg text-on-surface-muted">
                Recortes de luz natural, arquitetura afetiva e celebrações sem
                pressa no campo e na cidade. Escolha uma categoria para
                percorrer os ensaios.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[var(--page-container-width)] px-5 py-section-sm md:px-8 lg:px-12 lg:py-section-lg">
          <Suspense
            fallback={
              <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
                <Spinner />
                Carregando portfólio...
              </div>
            }
          >
            <PortfolioGallery />
          </Suspense>
        </section>

        <section className="border-t border-border bg-surface py-section-sm lg:py-section-lg">
          <div className="mx-auto max-w-[var(--page-container-width)] px-5 md:px-8 lg:px-12">
            <div className="flex flex-col items-start justify-between gap-6 rounded-sm border border-border bg-soft-highlight p-8 md:p-section-sm lg:flex-row lg:items-center">
              <div className="flex max-w-2xl flex-col gap-1">
                <h2 className="text-balance font-headline text-headline-lg-mobile text-on-soft-highlight md:text-headline-lg">
                  Gostou desse estilo? Peça um orçamento
                </h2>
                <p className="font-body text-body-md text-on-soft-highlight">
                  Conte a data e o formato do seu momento para receber uma
                  proposta personalizada com disponibilidade em até 24 horas.
                </p>
              </div>
              <ButtonLink href="/orcamento" size="lg" className="shrink-0">
                Solicitar orçamento
              </ButtonLink>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
