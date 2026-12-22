import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicStore } from "@/presentation/components/store/public-store";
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

async function GalleryContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PublicStore initialPrivateAlbumId={safeDecode(slug)} />;
}

export default function GaleriaPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Suspense fallback={null}>
        <Header />
      </Suspense>
      <main className="flex-1">
        <Suspense fallback={null}>
          <GalleryContent params={params} />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
