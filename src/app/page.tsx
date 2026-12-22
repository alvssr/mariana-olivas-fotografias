import Image from "next/image";
import { Suspense } from "react";
import { DEFAULT_SITE_IMAGE_FRAMING, SITE_IMAGE_ASPECT, siteImageStyle } from "@/presentation/components/home/site-image-framing";
import { CurrentAvailabilityCalendar } from "@/presentation/components/home/availability-calendar";
import {
  PROCESS_STEPS,
  shouldBypassImageOptimization,
  STUDIO_STATS,
} from "@/presentation/components/home/home-content";
import { PortfolioCollectionsShowcase } from "@/presentation/components/portfolio/portfolio-collections-showcase";
import { PortfolioPreview } from "@/presentation/components/portfolio/portfolio-preview";
import { TestimonialsShowcase } from "@/presentation/components/testimonials/testimonials-showcase";
import { ButtonLink } from "@/presentation/components/ui/button";
import { cn } from "@/presentation/components/ui/cn";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";
import { loadPublicSiteContent } from "@/presentation/http/load-public-site-content";

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
}

function HomeFallback() {
  return <div className="min-h-[clamp(23rem,55svh,36rem)] lg:min-h-[calc(80svh-5rem)]" aria-hidden="true" />;
}

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background [--page-container-width:1640px]">
      <Header />

      <main className="flex-1">
        <Suspense fallback={<HomeFallback />}>
          <HomeMain />
        </Suspense>
        <HomeDetails />
      </main>

      <Footer />
    </div>
  );
}

async function HomeMain() {
  const content = await loadPublicSiteContent();
  const aboutParagraphs = splitParagraphs(content.about.description);

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="mx-auto grid max-w-[var(--page-container-width)] grid-cols-1 items-stretch lg:min-h-[calc(80svh-5rem)] lg:grid-cols-12">
          <div className="flex flex-col justify-center gap-8 px-5 py-section-sm md:px-8 lg:col-span-5 lg:px-12 lg:py-section-lg">
            <div className="flex flex-col gap-6">
              <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
                {content.hero.kicker}
              </p>
              <h1 className="text-balance font-display text-display-lg-mobile text-on-surface md:text-display-lg">
                {content.hero.title}
              </h1>
              <p className="max-w-prose font-body text-body-lg text-on-surface-muted">
                {content.hero.description}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <ButtonLink href="/orcamento" size="lg">
                {content.hero.primaryCtaLabel}
              </ButtonLink>
              <ButtonLink href="/portfolio" variant="secondary" size="lg">
                {content.hero.secondaryCtaLabel}
              </ButtonLink>
            </div>
          </div>

          <div className="relative border-t border-border bg-surface-subtle lg:col-span-7 lg:border-l lg:border-t-0">
            <div className={`relative overflow-hidden ${SITE_IMAGE_ASPECT.hero} lg:absolute lg:inset-0 lg:aspect-auto`}>
              <Image
                src={content.hero.imageUrl}
                alt={content.hero.imageAlt}
                fill
                priority
                unoptimized={shouldBypassImageOptimization(
                  content.hero.imageUrl,
                )}
                sizes="(min-width: 1640px) 957px, (min-width: 1024px) 58.33vw, 100vw"
                style={siteImageStyle(content.hero.framing ?? DEFAULT_SITE_IMAGE_FRAMING.hero)}
              />
            </div>
          </div>
        </div>
      </section>

      <PortfolioCollectionsShowcase />

      <PortfolioPreview />

      <section
        id="sobre"
        className="scroll-mt-24 border-b border-border bg-background py-section-sm lg:py-section-lg"
      >
        <div className="mx-auto grid max-w-[var(--page-container-width)] grid-cols-1 items-center gap-8 px-5 md:px-8 lg:grid-cols-12 lg:px-12">
          <div className={`relative overflow-hidden rounded-sm bg-surface-subtle outline outline-border lg:col-span-5 ${SITE_IMAGE_ASPECT.about}`}>
            <Image
              src={content.about.imageUrl}
              alt={content.about.imageAlt}
              fill
              unoptimized={shouldBypassImageOptimization(
                content.about.imageUrl,
              )}
              sizes="(min-width: 1024px) 42vw, 100vw"
              style={siteImageStyle(content.about.framing ?? DEFAULT_SITE_IMAGE_FRAMING.about)}
            />
          </div>
          <div className="flex flex-col gap-5 lg:col-span-7 lg:pl-8">
            <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
              Sobre o estúdio
            </p>
            <h2 className="text-balance font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
              Um olhar calmo para o que é verdadeiro.
            </h2>
            {aboutParagraphs.map((paragraph, index) => (
              <p
                key={`${index}-${paragraph.slice(0, 24)}`}
                className={cn(
                  "max-w-prose font-body text-on-surface-muted",
                  index === 0 ? "text-body-lg" : "text-body-md",
                )}
              >
                {paragraph}
              </p>
            ))}
            <div className="grid grid-cols-3 gap-4 border-t border-border pt-5">
              {STUDIO_STATS.map((stat) => (
                <div key={stat.label} className="flex flex-col gap-1">
                  <span className="font-sans text-headline-md text-primary tabular-nums lining-nums">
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

      <TestimonialsShowcase />
    </>
  );
}

/** Keep the process anchor in the initial shell while editorial content streams. */
function HomeDetails() {
  return (
    <>
      <section
        id="como-funciona"
        className="mx-auto max-w-[var(--page-container-width)] scroll-mt-24 px-5 py-section-sm md:px-8 lg:px-12 lg:py-section-lg"
      >
        <div className="mb-10">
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

      <section id="agenda" className="scroll-mt-24 border-t border-border bg-soft-highlight py-section-sm lg:py-section-lg">
        <div className="mx-auto flex max-w-[var(--page-container-width)] flex-col items-start justify-between gap-6 px-5 md:px-8 lg:flex-row lg:items-center lg:px-12">
          <div className="flex max-w-2xl flex-col items-start gap-4">
            <h2 className="text-balance font-headline text-headline-lg-mobile text-on-soft-highlight md:text-headline-lg">
              Agenda de ensaios e eventos
            </h2>
            <p className="font-body text-body-lg text-on-soft-highlight">
              Atendemos um número limitado de datas por mês para garantir
              dedicação integral a cada edição e entrega.
            </p>
            <ButtonLink href="/orcamento" size="lg">
              Solicitar orçamento
            </ButtonLink>
          </div>
          <Suspense
            fallback={
              <div
                className="w-full max-w-md rounded-sm border border-border bg-surface p-3 sm:p-5"
                aria-hidden="true"
              />
            }
          >
            <CurrentAvailabilityCalendar />
          </Suspense>
        </div>
      </section>
    </>
  );
}
