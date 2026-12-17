import type { Metadata } from "next";
import { PublicStore } from "@/presentation/components/store/public-store";
import { Footer } from "@/presentation/components/ui/footer";
import { Header } from "@/presentation/components/ui/header";

export const metadata: Metadata = {
  title: "Loja de álbuns públicos",
  description:
    "Álbuns públicos de eventos fotografados por Mariana Olivas. Compre fotos avulsas em alta resolução com download digital.",
};

export default function LojaPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="flex-1">
        <PublicStore />
      </main>
      <Footer />
    </div>
  );
}
