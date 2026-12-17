import type { Metadata } from "next";
import { ProposalLookup } from "@/presentation/components/proposals/proposal-lookup";
import { ButtonLink } from "@/presentation/components/ui/button";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";

export const metadata: Metadata = {
  title: "Proposta comercial",
  description:
    "Acesse sua proposta comercial exclusiva de Mariana Olivas Fotografias para revisar valores, sinal e itens inclusos.",
  robots: { index: false, follow: false },
};

export default function PropostaIndexPage() {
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
              Cada proposta é preparada sob medida e enviada por link exclusivo
              após a análise do seu pedido de orçamento. Use o código recebido
              para abrir os detalhes, o resumo do sinal e registrar o aceite.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-[1320px] px-5 py-section-sm md:px-8 lg:px-12">
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <ProposalLookup />
            </div>
            <div className="flex flex-col gap-3 lg:col-span-5">
              <p className="font-body text-body-md text-on-surface-muted">
                Ainda não recebeu uma proposta? O primeiro passo é contar sobre
                o seu ensaio ou evento.
              </p>
              <ButtonLink href="/orcamento" className="self-start">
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
