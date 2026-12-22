import type { Metadata } from "next";
import { PrivateGalleryAccess } from "@/presentation/components/gallery/private-gallery-access";
import { loadPublicSiteContent } from "@/presentation/http/load-public-site-content";

export const metadata: Metadata = {
  title: "Galeria privada",
  description:
    "Acesse sua galeria privada de Mariana Olivas Fotografias com o PIN enviado pelo estúdio.",
  robots: { index: false, follow: false },
};

export default async function GaleriaPrivadaPage() {
  const content = await loadPublicSiteContent();
  return (
    <PrivateGalleryAccess
      coverImageUrl={content.hero.imageUrl}
      coverImageAlt={content.hero.imageAlt}
      studioName={content.studio.name}
      studioEmail={content.studio.email}
    />
  );
}
