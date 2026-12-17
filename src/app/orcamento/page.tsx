import type { Metadata } from "next";
import { QuoteForm } from "@/presentation/components/quotes/quote-form";
import { Card } from "@/presentation/components/ui/card";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";

export const metadata: Metadata = {
  title: "Orçamento",
  description:
    "Solicite um orçamento personalizado para casamentos, gestantes, famílias, retratos e ensaios editoriais com Mariana Olivas Fotografias.",
};

const PROCESS_NOTES = [
  {
    title: "01 · Conte sobre o momento",
    description:
      "Preencha as etapas com o tipo de ensaio, data, local e suas preferências.",
  },
  {
    title: "02 · Proposta exclusiva",
    description:
      "Em até 24 horas úteis você recebe um link com valores, escopo e sinal.",
  },
  {
    title: "03 · Aceite e reserva",
    description:
      "O aceite digital e o pagamento do sinal reservam a data na agenda.",
  },
] as const;

export default function OrcamentoPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />

      <main className="flex-1">
        <section className="border-b border-border bg-surface py-section-sm">
          <div className="mx-auto flex max-w-[1320px] flex-col gap-4 px-5 md:px-8 lg:px-12">
            <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
              Orçamento personalizado
            </p>
            <h1 className="font-display text-display-md-mobile text-on-surface md:text-display-md">
              Vamos planejar o seu ensaio.
            </h1>
            <p className="max-w-2xl font-body text-body-lg text-on-surface-muted">
              Em quatro etapas curtas você compartilha o essencial para
              prepararmos uma proposta comercial sob medida, com valores
              transparentes e sinal detalhado.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-[1320px] px-5 py-section-sm md:px-8 lg:px-12 lg:py-section-lg">
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <QuoteForm />
            </div>

            <aside className="flex flex-col gap-4 lg:col-span-4">
              <Card className="flex flex-col gap-5 p-6">
                <h2 className="font-headline text-headline-sm text-on-surface">
                  Como funciona
                </h2>
                <ol className="flex flex-col gap-4">
                  {PROCESS_NOTES.map((note) => (
                    <li
                      key={note.title}
                      className="flex flex-col gap-1 border-t border-border pt-4 first:border-t-0 first:pt-0"
                    >
                      <span className="font-label text-label-md text-primary">
                        {note.title}
                      </span>
                      <span className="font-body text-body-sm text-on-surface-muted">
                        {note.description}
                      </span>
                    </li>
                  ))}
                </ol>
              </Card>

              <Card className="flex flex-col gap-2 bg-soft-highlight p-6">
                <h2 className="font-headline text-headline-sm text-on-soft-highlight">
                  Privacidade dos seus dados
                </h2>
                <p className="font-body text-body-sm text-on-soft-highlight">
                  Usamos suas informações apenas para elaborar o orçamento e a
                  proposta comercial. Nenhum dado é compartilhado com terceiros
                  sem autorização, conforme a LGPD.
                </p>
              </Card>
            </aside>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
