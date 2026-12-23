"use client";

import { Alert } from "../../ui/alert";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { ConfirmDialog } from "../../ui/confirm-dialog";
import { PortfolioCollectionForm } from "./portfolio-collection-form";
import { PortfolioCollectionList } from "./portfolio-collection-list";
import { PortfolioItemForm } from "./portfolio-item-form";
import { PortfolioItemList } from "./portfolio-item-list";
import { usePortfolioManager } from "./use-portfolio-manager";

/** Composição do CRUD de ensaios e coleções do Portfólio Admin. */
export function PortfolioManager() {
  const manager = usePortfolioManager();
  const {
    items,
    collections,
    loading,
    saving,
    uploading,
    savingCollection,
    collectionCoverUploading,
    deletingId,
    deletingCollectionId,
    error,
    notice,
    panel,
    editingId,
    form,
    editingCollectionId,
    collectionForm,
    busy,
    confirmation,
    collectionItemsCount,
    collectionCoverOptions,
    setPanel,
    setForm,
    setCollectionForm,
    loadWorkspace,
    startCreatingItem,
    editItem,
    startCreatingCollection,
    editCollection,
    handleFiles,
    saveItem,
    removeItem,
    saveCollection,
    removeCollection,
    confirmRemovePortfolioImage,
    confirmRemoveCollectionCover,
  } = manager;

  return (
    <div className="mx-auto w-full max-w-[1320px] p-5 md:p-8">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      <div className="mt-gutter-md grid grid-cols-1 items-start gap-gutter-xl lg:grid-cols-12">
        <section className="flex flex-col gap-gutter-lg lg:col-span-8">
          <PortfolioItemList
            items={items}
            collections={collections}
            loading={loading}
            busy={busy}
            deletingId={deletingId}
            onRefresh={loadWorkspace}
            onEdit={editItem}
            onDelete={removeItem}
          />

          <PortfolioCollectionList
            collections={collections}
            collectionItemsCount={collectionItemsCount}
            busy={busy}
            deletingCollectionId={deletingCollectionId}
            onCreate={startCreatingCollection}
            onEdit={editCollection}
            onDelete={removeCollection}
          />
        </section>

        <aside className="lg:sticky lg:top-8 lg:col-span-4">
          <Card className="flex flex-col gap-gutter-lg p-gutter-lg">
            <div
              className="grid grid-cols-2 gap-2 rounded-sm border border-border bg-surface-subtle p-1"
              role="tablist"
              aria-label="Formulário do portfólio"
            >
              <Button
                type="button"
                role="tab"
                aria-selected={panel === "item"}
                size="sm"
                variant={panel === "item" ? "primary" : "ghost"}
                className="min-h-11"
                onClick={() => setPanel("item")}
              >
                Ensaio
              </Button>
              <Button
                type="button"
                role="tab"
                aria-selected={panel === "collection"}
                size="sm"
                variant={panel === "collection" ? "primary" : "ghost"}
                className="min-h-11"
                onClick={() => setPanel("collection")}
              >
                Coleção
              </Button>
            </div>

            {panel === "item" ? (
              <PortfolioItemForm
                form={form}
                setForm={setForm}
                editingId={editingId}
                busy={busy}
                saving={saving}
                uploading={uploading}
                collections={collections}
                onFileChange={(event) =>
                  void handleFiles(event, "portfolio")
                }
                onSave={saveItem}
                onCancelEdit={startCreatingItem}
                onConfirmRemoveImage={confirmRemovePortfolioImage}
              />
            ) : (
              <PortfolioCollectionForm
                form={collectionForm}
                setForm={setCollectionForm}
                editingCollectionId={editingCollectionId}
                busy={busy}
                savingCollection={savingCollection}
                coverUploading={collectionCoverUploading}
                coverOptions={collectionCoverOptions}
                onFileChange={(event) =>
                  void handleFiles(event, "collection")
                }
                onRemoveCover={confirmRemoveCollectionCover}
                onSave={saveCollection}
                onCancelEdit={startCreatingCollection}
              />
            )}
          </Card>
        </aside>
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
