import type { Metadata } from "next";
import { PublicStore } from "@/presentation/components/store/public-store";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";

export const metadata: Metadata = {
  title: "Álbuns de eventos",
  description: "Encontre as fotos do seu evento e acesse os álbuns de Mariana Olivas Fotografias.",
};

export default async function GaleriaIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ album?: string | string[] }>;
}) {
  const { album } = await searchParams;
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="flex-1">
        <PublicStore initialAlbumId={typeof album === "string" ? album : undefined} />
      </main>
      <Footer />
    </div>
  );
}
