"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { AdminQuoteRequest, CrmPrivateAlbum } from "@/application/dtos/admin";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Alert } from "../../ui/alert";
import { Button } from "../../ui/button";
import { assertAdminResponse, AdminHttpError } from "@/presentation/http/admin-client";
import { updateAdminGallery } from "../gallery/gallery-manager-api";
import { gallerySharePath } from "../gallery/gallery-manager-helpers";
import { GalleryShareDialog } from "../gallery/gallery-share-dialog";

/** Gerencia o vínculo e abre o compartilhamento do álbum na sessão administrativa. */
export function CrmAlbumAccess({ quote, albums, onSaved, copyText, copiedKey }: {
  quote: AdminQuoteRequest;
  albums: readonly CrmPrivateAlbum[];
  onSaved: () => void;
  copyText: (key: string, value: string) => void;
  copiedKey: string | null;
}) {
  const router = useRouter();
  const [selection, setSelection] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<{ id: string; title: string; link: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const selectedId = selection ?? quote.linkedGalleryId ?? "";
  const linked = albums.find(({ id }) => id === quote.linkedGalleryId);
  const accessPath = linked && gallerySharePath({ id: linked.id, type: GalleryType.PRIVATE });
  const copyKey = `album-link:${quote.id}`;
  const canShare = linked?.status === GalleryStatus.READY || linked?.status === GalleryStatus.DELIVERED;

  function handleUnauthorized(cause: unknown) {
    if (cause instanceof AdminHttpError && cause.status === 401) {
      router.replace("/admin/login");
      router.refresh();
    }
  }

  async function linkAlbum(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/admin/quotes/album", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quoteRequestId: quote.id, galleryId: selectedId }),
      });
      await assertAdminResponse(response, "Não foi possível vincular o álbum.");
      onSaved();
    } catch (cause) {
      handleUnauthorized(cause);
      setError(cause instanceof AdminHttpError ? cause.message : "Não foi possível vincular o álbum.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2">
      <form className="flex flex-wrap items-end gap-2" onSubmit={linkAlbum}>
        <label className="flex min-w-0 flex-1 flex-col gap-1 font-label text-label-sm">
          Nome do Álbum
          <select className="min-h-11 min-w-0 rounded-sm border border-border bg-surface px-2"
            value={selectedId} disabled={saving} onChange={(event) => setSelection(event.target.value)}>
            <option value="">Selecione um álbum privado</option>
            {albums.map((album) => <option key={album.id} value={album.id}>{album.title}</option>)}
          </select>
        </label>
        <Button type="submit" size="sm" variant="secondary" className="min-h-11" loading={saving}
          disabled={!selectedId || selectedId === quote.linkedGalleryId}>
          Vincular
        </Button>
      </form>
      {linked && accessPath && (
        <div className="flex flex-wrap items-center gap-2 font-label text-label-sm">
          <a href={accessPath} target="_blank" rel="noopener noreferrer" className="text-primary underline">Link de acesso</a>
          <Button size="sm" variant="secondary" onClick={() => copyText(copyKey, new URL(accessPath, location.origin).href)}>
            {copiedKey === copyKey ? "Link copiado" : "Copiar link do álbum"}
          </Button>
          <span>{linked.hasPin ? "PIN configurado" : "PIN pendente"}</span>
          {canShare && (
            <Button size="sm" variant="secondary" onClick={() => setShareTarget({
              id: linked.id, title: linked.title, link: new URL(accessPath, location.origin).href,
            })}>
              Gerar PIN e compartilhar
            </Button>
          )}
        </div>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {shareTarget && (
        <GalleryShareDialog
          clientName={quote.clientName}
          clientEmail={quote.email}
          clientPhone={quote.phone}
          albumTitle={shareTarget.title}
          link={shareTarget.link}
          onClose={() => setShareTarget(null)}
          onSavePin={async (pin) => {
            try {
              await updateAdminGallery(shareTarget.id, { pin });
              onSaved();
            } catch (cause) {
              handleUnauthorized(cause);
              throw cause;
            }
          }}
        />
      )}
    </div>
  );
}
