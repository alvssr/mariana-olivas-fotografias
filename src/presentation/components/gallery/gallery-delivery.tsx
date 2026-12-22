import type { GalleryDetailsPhoto, GetGalleryDetailsOutput } from "@/application/dtos/galleries";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";

/** Exibe os originais ainda disponíveis para entrega após o encerramento do álbum. */
export function GalleryDelivery({ gallery, downloadError, downloadingId, onDownload }: {
  gallery: Pick<GetGalleryDetailsOutput, "title" | "items">;
  downloadError: string | null;
  downloadingId: string | null;
  onDownload: (item: GalleryDetailsPhoto) => void;
}) {
  return (
    <section className="mx-auto max-w-[1320px] space-y-4 px-5 py-12 md:px-8 lg:px-12">
      <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">{gallery.title}</h1>
      <p className="font-body text-on-surface-muted">Álbum encerrado. Baixe as mídias compradas ainda em prazo de entrega.</p>
      {downloadError && <Alert title="Falha no download">{downloadError}</Alert>}
      <ul className="divide-y divide-border rounded-sm border border-border bg-surface">
        {gallery.items.map((item) => (
          <li key={item.photoId} className="flex flex-wrap items-center justify-between gap-3 p-3">
            <span className="wrap-anywhere">{item.fileName}</span>
            <Button variant="secondary" className="min-h-11" disabled={downloadingId !== null}
              onClick={() => onDownload(item)}>
              {downloadingId === item.photoId ? "Baixando…" : "Baixar original"}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
