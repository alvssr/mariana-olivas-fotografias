import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { GetPrivateAlbumCoverUseCase } from "@/application/use-cases/galleries/get-private-album-cover.use-case";
import { getContainer } from "@/infrastructure/composition/container";
import { PrivateGalleryAccess } from "@/presentation/components/gallery/private-gallery-access";
import { loadPublicSiteContent } from "@/presentation/http/load-public-site-content";

export const metadata: Metadata = {
  title: "Galeria privada",
  description:
    "Galeria privada de Mariana Olivas Fotografias com seleção de fotos, fotos extras e download seguro.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function GalleryContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: galleryId } = await params;
  await connection();
  const deps = getContainer();
  const [content, coverUrl] = await Promise.all([
    loadPublicSiteContent(),
    new GetPrivateAlbumCoverUseCase(deps).execute(galleryId).catch(() => null),
  ]);

  return (
    <PrivateGalleryAccess
      key={galleryId}
      galleryId={galleryId}
      coverUrl={coverUrl}
      fallbackCover={{ imageUrl: content.hero.imageUrl, imageAlt: content.hero.imageAlt }}
      studioName={content.studio.name}
      studioEmail={content.studio.email}
      studioWhatsApp={content.studio.whatsapp}
      emailAvailable={Boolean(deps.sendOrderRecoveryMail)}
    />
  );
}

/** Tela dedicada de acesso ao álbum identificado no link enviado pelo estúdio. */
export default function GaleriaPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={
      <main className="grid min-h-screen place-items-center bg-background">
        <p role="status" className="font-body text-body-md text-on-surface-muted">
          Carregando acesso à galeria privada…
        </p>
      </main>
    }>
      <GalleryContent params={params} />
    </Suspense>
  );
}
