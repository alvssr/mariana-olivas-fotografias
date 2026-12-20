"use client";

import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { GalleryAlbumList } from "./gallery-album-list";
import { GalleryConfigPanel } from "./gallery-config-panel";
import { clientPreviewHref } from "./gallery-manager-helpers";
import { GalleryUploadSection } from "./gallery-upload-section";
import { useGalleryManager } from "./use-gallery-manager";

/** Composição do painel administrativo de Galerias & Portfólio. */
export function GalleryManager() {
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
    pendingCount,
    doneCount,
    queueAllSelected,
    canPreview,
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
    changeSelectedGalleryStatus,
    deleteMedia,
    addFiles,
    confirmRemoveLocal,
    retryQueueItem,
  } = useGalleryManager();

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
            {canPreview && selected ? (
              <ButtonLink
                variant="secondary"
                size="sm"
                href={clientPreviewHref(selected)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-11"
              >
                Pré-visualizar
              </ButtonLink>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11"
                disabled
                title="Disponível após publicar o álbum"
              >
                Pré-visualizar
              </Button>
            )}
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
            <Button
              type="submit"
              form="gallery-config-form"
              size="sm"
              className="min-h-11"
              loading={savingGallery}
              disabled={busy || mode === "idle"}
            >
              {mode === "editing" ? "Publicar alterações" : "Salvar"}
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1320px] p-5 md:p-8">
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
            busy={busy}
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
              pendingCount,
              doneCount,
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
            updatingStatus={updatingStatus}
            onEdit={edit}
            onDelete={confirmDeleteGallery}
            onChangeStatus={changeSelectedGalleryStatus}
            onSave={saveGallery}
          />
        </div>
      </div>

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
