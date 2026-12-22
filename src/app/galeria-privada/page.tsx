import type { Metadata } from "next";
import { Suspense } from "react";
import { PrivateGalleryAccess } from "@/presentation/components/gallery/private-gallery-access";
import { loadPublicSiteContent } from "@/presentation/http/load-public-site-content";

export const metadata: Metadata = {
  title: "Galeria privada",
  description:
    "Acesse sua galeria privada de Mariana Olivas Fotografias com o PIN enviado pelo estúdio.",
  robots: { index: false, follow: false },
};

export default function GaleriaPrivadaPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen bg-background lg:grid-cols-12">
          <div
            aria-hidden="true"
            className="min-h-[340px] border-b border-border bg-surface-subtle lg:col-span-7 lg:border-r lg:border-b-0"
          />
          <div className="grid place-items-center bg-surface p-gutter-xl lg:col-span-5">
            <p role="status" className="font-body text-body-md text-on-surface-muted">
              Carregando acesso à galeria privada…
            </p>
          </div>
        </main>
      }
    >
      <GalleryAccess />
    </Suspense>
  );
}

async function GalleryAccess() {
  const content = await loadPublicSiteContent();
  return (
    <PrivateGalleryAccess
      coverImageUrl={content.hero.imageUrl}
      coverImageAlt={content.hero.imageAlt}
      studioName={content.studio.name}
      studioEmail={content.studio.email}
      studioWhatsApp={content.studio.whatsapp}
    />
  );
}
