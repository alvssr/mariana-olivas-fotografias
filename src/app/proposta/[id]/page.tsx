import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalView } from "@/presentation/components/proposals/proposal-view";
import { Card } from "@/presentation/components/ui/card";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";
import { Spinner } from "@/presentation/components/ui/spinner";

export const instant = false;

export const metadata: Metadata = {
  title: "Proposta comercial",
  description:
    "Proposta comercial exclusiva de Mariana Olivas Fotografias com valores, sinal e aceite digital.",
  robots: { index: false, follow: false },
};

async function ProposalLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProposalView proposalId={decodeURIComponent(id)} />;
}

export default function PropostaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />

      <main className="flex-1">
        <section className="border-b border-border bg-surface py-section-sm">
          <div className="mx-auto flex max-w-[1320px] flex-col gap-3 px-5 md:px-8 lg:px-12">
            <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
              Proposta exclusiva
            </p>
            <h1 className="font-display text-display-md-mobile text-on-surface md:text-display-md">
              Proposta comercial
            </h1>
            <p className="max-w-2xl font-body text-body-lg text-on-surface-muted">
              Revise com calma os itens inclusos, os valores e o resumo do
              sinal. O aceite digital confirma a reserva da data.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-[1320px] px-5 py-section-sm md:px-8 lg:px-12 lg:py-section-lg">
          <Suspense
            fallback={
              <Card className="flex items-center gap-2 p-6 font-body text-body-sm text-on-surface-muted">
                <Spinner />
                Carregando proposta comercial...
              </Card>
            }
          >
            <ProposalLoader params={params} />
          </Suspense>
        </section>
      </main>

      <Footer />
    </div>
  );
}
