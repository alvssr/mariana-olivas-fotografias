import Image from "next/image";
import Link from "next/link";
import {
  HERO_IMAGE,
  HOME_CATEGORIES,
  PROCESS_STEPS,
  STUDIO_IMAGE,
  STUDIO_STATS,
  TESTIMONIAL_IMAGE,
} from "@/presentation/components/home/home-content";
import { PortfolioPreview } from "@/presentation/components/portfolio/portfolio-preview";
import { ButtonLink } from "@/presentation/components/ui/button";
import { cn } from "@/presentation/components/ui/cn";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />

      <main className="flex-1">
        <section className="border-b border-border bg-surface">
          <div className="mx-auto grid max-w-[1320px] grid-cols-1 items-stretch lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-8 px-5 py-section-sm md:px-8 lg:col-span-5 lg:px-12 lg:py-section-lg">
              <div className="flex flex-col gap-6">
                <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
                  São Paulo · Atendimento em todo o Brasil
                </p>
                <h1 className="text-balance font-display text-display-lg-mobile text-on-surface md:text-display-lg">
                  Fotografia autoral para histórias que merecem permanecer em
                  silêncio e luz.
                </h1>
                <p className="max-w-prose font-body text-body-lg text-on-surface-muted">
                  Casamentos intimistas, gestações, famílias e retratos
                  conduzidos com calma, direção gentil e estética editorial
                  atemporal.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <ButtonLink href="/orcamento" size="lg">
                  Solicitar orçamento
                </ButtonLink>
                <ButtonLink
                  href="/portfolio"
                  variant="secondary"
                  size="lg"
                >
                  Explorar portfólio
                </ButtonLink>
              </div>
            </div>

            <div className="relative min-h-[360px] border-t border-border bg-surface-subtle lg:col-span-7 lg:min-h-[620px] lg:border-l lg:border-t-0">
              <Image
                src={HERO_IMAGE.src}
                alt={HERO_IMAGE.alt}
                fill
                priority
                sizes="(min-width: 1024px) 58vw, 100vw"
                className="object-cover"
              />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1320px] px-5 py-section-sm md:px-8 lg:px-12 lg:py-section-lg">
          <div className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
                Coleções de portfólio
              </h2>
              <p className="font-body text-body-md text-on-surface-muted">
                Selecione uma categoria para percorrer ensaios completos e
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

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {HOME_CATEGORIES.map((category) => (
              <Link
                key={category.name}
                href={`/portfolio?categoria=${encodeURIComponent(category.filter)}`}
                className="group flex h-full flex-col overflow-hidden rounded-sm border border-border bg-surface transition-colors duration-200 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="relative aspect-[4/3] overflow-hidden border-b border-border bg-surface-subtle">
                  <Image
                    src={category.image}
                    alt={category.alt}
                    fill
                    sizes="(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 100vw"
                    className="object-cover transition-transform duration-300 ease-image-reveal group-hover:scale-[1.02]"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between gap-3 p-6">
                  <div>
                    <h3 className="font-headline text-headline-sm text-on-surface transition-colors duration-200 group-hover:text-primary">
                      {category.name}
                    </h3>
                    <p className="mt-1 font-body text-body-sm text-on-surface-muted">
                      {category.description}
                    </p>
                  </div>
                  <span className="border-t border-border pt-3 font-label text-label-md text-primary">
                    {category.count}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <PortfolioPreview />

        <section
          id="sobre"
          className="border-b border-border bg-background py-section-sm lg:py-section-lg"
        >
          <div className="mx-auto grid max-w-[1320px] grid-cols-1 items-center gap-8 px-5 md:px-8 lg:grid-cols-12 lg:px-12">
            <div className="relative aspect-[4/5] overflow-hidden rounded-sm border border-border bg-surface-subtle lg:col-span-5">
              <Image
                src={STUDIO_IMAGE.src}
                alt={STUDIO_IMAGE.alt}
                fill
                sizes="(min-width: 1024px) 42vw, 100vw"
                className="object-cover"
              />
            </div>
            <div className="flex flex-col gap-5 lg:col-span-7 lg:pl-8">
              <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
                Sobre o estúdio
              </p>
              <h2 className="text-balance font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
                Um olhar calmo para o que é verdadeiro.
              </h2>
              <p className="max-w-prose font-body text-body-lg text-on-surface-muted">
                O estúdio nasceu da vontade de fotografar sem pressa. Cada
                encontro é conduzido com escuta, direção gentil e respeito ao
                ritmo de quem está diante da câmera.
              </p>
              <p className="max-w-prose font-body text-body-md text-on-surface-muted">
                Trabalhamos com luz natural e uma paleta editorial atemporal,
                criando imagens que permanecem — no álbum, na parede e na
                memória.
              </p>
              <div className="grid grid-cols-3 gap-4 border-t border-border pt-5">
                {STUDIO_STATS.map((stat) => (
                  <div key={stat.label} className="flex flex-col gap-1">
                    <span className="font-display text-headline-md text-primary tabular-nums">
                      {stat.value}
                    </span>
                    <span className="font-body text-body-sm text-on-surface-muted">
                      {stat.label}
                    </span>
                  </div>
                ))}
              </div>
              <ButtonLink
                href="/orcamento"
                variant="secondary"
                className="self-start"
              >
                Conversar sobre seu ensaio
              </ButtonLink>
            </div>
          </div>
        </section>

        <section
          id="depoimentos"
          className="border-b border-border bg-surface py-section-sm lg:py-section-lg"
        >
          <div className="mx-auto max-w-[1320px] px-5 md:px-8 lg:px-12">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-sm border border-border bg-surface-subtle lg:col-span-4 lg:mx-0">
                <Image
                  src={TESTIMONIAL_IMAGE.src}
                  alt={TESTIMONIAL_IMAGE.alt}
                  fill
                  sizes="(min-width: 1024px) 33vw, 100vw"
                  className="object-cover"
                />
              </div>
              <div className="flex flex-col gap-5 lg:col-span-8">
                <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
                  Relato de clientes
                </p>
                <blockquote className="text-balance font-display text-display-md-mobile text-on-surface md:text-display-md">
                  “A Mariana nos deixou completamente à vontade desde o primeiro
                  café. Quando abrimos a galeria, revivemos cada abraço e cada
                  silêncio do nosso casamento exatamente como sentimos.”
                </blockquote>
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
                  <div>
                    <p className="font-title text-title-md text-on-surface">
                      Camila Ferreira &amp; Henrique Duarte
                    </p>
                    <p className="font-body text-body-sm text-on-surface-muted">
                      Casamento intimista em Campos do Jordão · Outubro de 2026
                    </p>
                  </div>
                  <ButtonLink
                    href="/proposta"
                    variant="ghost"
                    size="sm"
                  >
                    Ver exemplo de proposta exclusiva
                  </ButtonLink>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="como-funciona"
          className="mx-auto max-w-[1320px] px-5 py-section-sm md:px-8 lg:px-12 lg:py-section-lg"
        >
          <div className="mb-8 border-b border-border pb-6">
            <h2 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
              Como funciona
            </h2>
            <p className="mt-1 font-body text-body-md text-on-surface-muted">
              Um processo transparente, da primeira mensagem até a entrega final
              das fotografias.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            {PROCESS_STEPS.map((step, index) => (
              <article
                key={step.step}
                className={cn(
                  "flex flex-col gap-3 border-t pt-4",
                  index === 0 ? "border-primary" : "border-border",
                )}
              >
                <span
                  className={cn(
                    "font-label text-label-md",
                    index === 0 ? "text-primary" : "text-on-surface-muted",
                  )}
                >
                  {step.step}
                </span>
                <h3 className="font-headline text-headline-md text-on-surface">
                  {step.title}
                </h3>
                <p className="font-body text-body-md text-on-surface-muted">
                  {step.description}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="border-t border-border bg-soft-highlight py-section-sm lg:py-section-lg">
          <div className="mx-auto flex max-w-[1320px] flex-col items-start justify-between gap-6 px-5 md:px-8 lg:flex-row lg:items-center lg:px-12">
            <div className="flex max-w-2xl flex-col gap-2">
              <h2 className="text-balance font-headline text-headline-lg-mobile text-on-soft-highlight md:text-headline-lg">
                Agenda aberta para o primeiro semestre de 2027
              </h2>
              <p className="font-body text-body-lg text-on-soft-highlight">
                Atendemos um número limitado de datas por mês para garantir
                dedicação integral a cada edição e entrega.
              </p>
            </div>
            <ButtonLink href="/orcamento" size="lg">
              Solicitar orçamento
            </ButtonLink>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
