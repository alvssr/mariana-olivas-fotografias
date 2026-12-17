import type { Metadata } from "next";
import { GalleryLookup } from "@/presentation/components/gallery/gallery-lookup";
import { ButtonLink } from "@/presentation/components/ui/button";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";

export const metadata: Metadata = {
  title: "Galeria privada",
  description:
    "Acesse sua galeria privada de Mariana Olivas Fotografias com o PIN exclusivo recebido do estúdio.",
  robots: { index: false, follow: false },
};

export default function GaleriaIndexPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />

      <main className="flex-1">
        <section className="border-b border-border bg-surface py-section-sm">
          <div className="mx-auto flex max-w-[1320px] flex-col gap-4 px-5 md:px-8 lg:px-12">
            <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
              Área do cliente
            </p>
            <h1 className="font-display text-display-md-mobile text-on-surface md:text-display-md">
              Sua galeria privada
            </h1>
            <p className="max-w-2xl font-body text-body-lg text-on-surface-muted">
              Visualize as prévias com marca d&apos;água, selecione suas fotos
              favoritas, acompanhe o pacote contratado e libere o download em
              alta resolução após a confirmação do pagamento.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-[1320px] px-5 py-section-sm md:px-8 lg:px-12">
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <GalleryLookup />
            </div>
            <div className="flex flex-col gap-4 lg:col-span-5">
              <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-6">
                <h2 className="font-headline text-headline-sm text-on-surface">
                  Como funciona
                </h2>
                <ol className="flex flex-col gap-3 font-body text-body-md text-on-surface-muted">
                  <li className="flex gap-3">
                    <span className="font-label text-label-md text-primary">
                      01
                    </span>
                    Abra o link exclusivo recebido por e-mail e informe o PIN de
                    acesso.
                  </li>
                  <li className="flex gap-3">
                    <span className="font-label text-label-md text-primary">
                      02
                    </span>
                    Marque suas fotos favoritas e acompanhe em tempo real o
                    contador do pacote.
                  </li>
                  <li className="flex gap-3">
                    <span className="font-label text-label-md text-primary">
                      03
                    </span>
                    Pague apenas as fotos extras e baixe os originais liberados.
                  </li>
                </ol>
              </div>
              <p className="font-body text-body-md text-on-surface-muted">
                Ainda não tem uma galeria? Conheça os álbuns públicos de eventos
                ou solicite um orçamento.
              </p>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href="/loja" variant="secondary">
                  Ver loja de álbuns
                </ButtonLink>
                <ButtonLink href="/orcamento">Solicitar orçamento</ButtonLink>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
