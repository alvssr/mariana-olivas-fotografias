import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicStore } from "@/presentation/components/store/public-store";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";

export const metadata: Metadata = {
  title: "Álbuns de eventos",
  description: "Encontre as fotos do seu evento e acesse os álbuns de Mariana Olivas Fotografias.",
};

type GaleriaIndexPageProps = {
  searchParams: Promise<{ album?: string | string[] }>;
};

async function GalleryContent({ searchParams }: GaleriaIndexPageProps) {
  const { album } = await searchParams;
  return <PublicStore initialAlbumId={typeof album === "string" ? album : undefined} />;
}

export default function GaleriaIndexPage({ searchParams }: GaleriaIndexPageProps) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="flex-1">
        <Suspense
          fallback={
            <p role="status" className="p-5 font-body text-body-md text-on-surface-muted">
              Carregando álbuns públicos…
            </p>
          }
        >
          <GalleryContent searchParams={searchParams} />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
