import { Suspense } from "react";
import type { Metadata } from "next";
import { ProposalLookup } from "@/presentation/components/proposals/proposal-lookup";
import { ProposalView } from "@/presentation/components/proposals/proposal-view";
import { ButtonLink } from "@/presentation/components/ui/button";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";

export const metadata: Metadata = {
  title: "Proposta comercial",
  description:
    "Acesse sua proposta comercial exclusiva de Mariana Olivas Fotografias para revisar valores, sinal e itens inclusos.",
  robots: { index: false, follow: false },
};

type ProposalPageProps = {
  searchParams: Promise<{ codigo?: string | string[] }>;
};

async function ProposalContent({ searchParams }: ProposalPageProps) {
  const { codigo } = await searchParams;
  const proposalCode = Array.isArray(codigo) ? codigo[0] : codigo;
  if (proposalCode) return <ProposalView proposalId={proposalCode} />;

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <ProposalLookup />
      </div>
      <div className="flex flex-col items-start gap-3 lg:col-span-5">
        <h2 className="font-headline text-headline-sm text-on-surface">
          Solicitar proposta
        </h2>
        <p className="font-body text-body-md text-on-surface-muted">
          Conte sobre seu ensaio ou evento para receber uma proposta
          personalizada.
        </p>
        <ButtonLink href="/orcamento" className="self-start">
          Solicitar proposta
        </ButtonLink>
      </div>
    </div>
  );
}

export default function PropostaIndexPage({ searchParams }: ProposalPageProps) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />

      <main className="flex-1">
        <section className="border-b border-border bg-surface py-section-sm">
          <div className="mx-auto flex max-w-[1320px] flex-col gap-4 px-5 md:px-8 lg:px-12">
            <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
              Área exclusiva
            </p>
            <h1 className="font-display text-display-md-mobile text-on-surface md:text-display-md">
              Proposta comercial
            </h1>
            <p className="max-w-2xl font-body text-body-lg text-on-surface-muted">
              Acompanhe uma proposta existente com o código alfanumérico recebido
              do estúdio ou solicite uma nova proposta para seu ensaio ou evento.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-[1320px] px-5 py-section-sm md:px-8 lg:px-12 lg:py-section-lg">
          <Suspense fallback={
            <p role="status" className="font-body text-body-md text-on-surface-muted">
              Carregando proposta…
            </p>
          }>
            <ProposalContent searchParams={searchParams} />
          </Suspense>
        </section>
      </main>

      <Footer />
    </div>
  );
}
