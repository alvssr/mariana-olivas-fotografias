import type { Metadata } from "next";
import { PrivateGallery } from "@/presentation/components/gallery/private-gallery";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";

export const metadata: Metadata = {
  title: "Galeria privada",
  description:
    "Galeria privada de Mariana Olivas Fotografias com seleção de fotos, fotos extras e download seguro.",
  robots: { index: false, follow: false },
};

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default async function GaleriaPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const galleryId = safeDecode(slug);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="flex-1">
        <PrivateGallery galleryId={galleryId} />
      </main>
      <Footer />
    </div>
  );
}
