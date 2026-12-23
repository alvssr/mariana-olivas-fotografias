"use client";

import { useState } from "react";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Alert } from "../../ui/alert";
import { Button } from "../../ui/button";
import { ConfirmDialog } from "../../ui/confirm-dialog";
import { GalleryAlbumList } from "./gallery-album-list";
import { GalleryConfigPanel } from "./gallery-config-panel";
import { AdminHttpError, HTTP_UNAUTHORIZED } from "@/presentation/http/admin-client";
import { updateAdminGallery } from "./gallery-manager-api";
import { gallerySharePath } from "./gallery-manager-helpers";
import { GalleryShareDialog } from "./gallery-share-dialog";
import { GalleryUploadSection } from "./gallery-upload-section";
import { useGalleryManager } from "./use-gallery-manager";

/** Composição do painel administrativo de Galerias & Portfólio. */
export function GalleryManager() {
  const [shareTarget, setShareTarget] = useState<{ id: string; link: string } | null>(null);
  const [shareFeedback, setShareFeedback] = useState<{ id: string; text: string } | null>(null);
  const {
    galleries,
    selected,
    selectedId,
    editingId,
    mode,
    activeTab,
    loading,
    error,
    notice,
    busy,
    savingGallery,
    uploading,
    updatingStatus,
    cover,
    form,
    media,
    mediaGalleryId,
    items,
    paginatedMedia,
    mediaPageSize,
    mediaCount,
    mediaSelection,
    queue,
    localSelection,
    progress,
    queueAllSelected,
    canShare,
    canPublish,
    confirmation,
    setActiveTab,
    setCover,
    setForm,
    setMediaSelection,
    setLocalSelection,
    setMediaPage,
    changeMediaPageSize,
    loadGalleries,
    selectGallery,
    edit,
    startCreating,
    saveGallery,
    confirmDeleteGallery,
    publishSelectedGallery,
    handleUnauthorized,
    deleteMedia,
    addFiles,
    confirmRemoveLocal,
    retryQueueItem,
  } = useGalleryManager();

  async function shareSelectedGallery() {
    if (!selected || !canShare) return;
    const link = new URL(gallerySharePath(selected), window.location.origin).href;
    setShareFeedback(null);
    if (selected.type === GalleryType.PRIVATE) {
      setShareTarget({ id: selected.id, link });
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setShareFeedback({ id: selected.id, text: "Link copiado" });
    } catch {
      setShareFeedback({ id: selected.id, text: `Copie o link: ${link}` });
    }
  }

  async function saveSharePin(pin: string) {
    if (!shareTarget) return;
    try {
      const updated = await updateAdminGallery(shareTarget.id, { pin });
      if (!updated.isPrivate) throw new Error("O álbum não é mais privado.");
    } catch (cause) {
      if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) {
        handleUnauthorized();
      }
      throw cause;
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 px-5 py-3 backdrop-blur md:px-8">
        <div className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-label text-label-sm uppercase tracking-widest text-on-surface-muted">
              Galeria ativa
            </p>
            <p className="truncate font-title text-title-md text-on-surface">
              {selected?.title ??
                (mode === "creating"
                  ? "Nova galeria"
                  : "Selecione um álbum")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="min-h-11"
              disabled={busy || !canShare}
              onClick={() => void shareSelectedGallery()}
            >
              Gerar link
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11"
              disabled={busy || mode === "creating"}
              onClick={startCreating}
            >
              {mode === "editing" ? "Voltar para criação" : "+ Nova galeria"}
            </Button>
            {canPublish ? (
              <Button
                size="sm"
                className="min-h-11"
                loading={updatingStatus}
                disabled={busy || queue.length > 0}
                onClick={() => void publishSelectedGallery()}
              >
                Publicar galeria
              </Button>
            ) : mode === "creating" ? (
              <Button
                type="submit"
                form="gallery-config-form"
                size="sm"
                className="min-h-11"
                loading={savingGallery}
                disabled={busy}
              >
                Salvar
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1320px] p-5 md:p-8">
        {shareFeedback && shareFeedback.id === selectedId && (
          <p role="status" className="mb-4 break-all font-body text-body-sm text-primary">
            {shareFeedback.text}
          </p>
        )}
        {error ? (
          <div className="mb-4">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : null}
        {notice ? (
          <div className="mb-4">
            <Alert tone="info">{notice}</Alert>
          </div>
        ) : null}

        <GalleryAlbumList
          galleries={galleries}
          selectedId={selectedId}
          editingId={editingId}
          loading={loading}
          busy={busy}
          onSelect={selectGallery}
          onRefresh={loadGalleries}
        />

        <div className="grid grid-cols-1 items-start gap-gutter-xl lg:grid-cols-12">
          <GalleryUploadSection
            activeTab={activeTab}
            onTabChange={setActiveTab}
            albumType={form.type}
            filesDisabled={busy && !uploading}
            mediaCount={mediaCount}
            queueCount={queue.length}
            onAddFiles={addFiles}
            mediaPanel={{
              selectedId,
              mediaGalleryId,
              media,
              items,
              paginatedMedia,
              mediaPageSize,
              mediaSelection,
              setMediaSelection,
              cover,
              setCover,
              busy,
              onPageChange: setMediaPage,
              onPageSizeChange: changeMediaPageSize,
              onDeleteMedia: deleteMedia,
            }}
            queuePanel={{
              queue,
              localSelection,
              setLocalSelection,
              queueAllSelected,
              progress,
              cover,
              setCover,
              busy,
              onRetry: retryQueueItem,
              onConfirmRemoveLocal: confirmRemoveLocal,
            }}
          />

          <GalleryConfigPanel
            selected={selected}
            mode={mode}
            editingId={editingId}
            busy={busy}
            form={form}
            setForm={setForm}
            savingGallery={savingGallery}
            onEdit={edit}
            onDelete={confirmDeleteGallery}
            onSave={saveGallery}
          />
        </div>
      </div>

      {shareTarget && (
        <GalleryShareDialog
          link={shareTarget.link}
          onSavePin={saveSharePin}
          onClose={() => setShareTarget(null)}
        />
      )}
      <ConfirmDialog
        open={confirmation.request !== null}
        title={confirmation.request?.title ?? ""}
        description={confirmation.request?.description ?? ""}
        confirmLabel={confirmation.request?.confirmLabel}
        cancelLabel={confirmation.request?.cancelLabel}
        tone={confirmation.request?.tone}
        loading={confirmation.loading}
        onConfirm={confirmation.confirm}
        onCancel={confirmation.cancel}
      />
    </div>
  );
}
