"use client";

import type { AdminPortfolioCollection } from "@/application/dtos/content";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";

export interface PortfolioCollectionListProps {
  collections: AdminPortfolioCollection[];
  collectionItemsCount: Map<string, number>;
  busy: boolean;
  deletingCollectionId: string | null;
  onCreate: () => void;
  onEdit: (collection: AdminPortfolioCollection) => void;
  onDelete: (collection: AdminPortfolioCollection) => void;
}

/** Lista de coleções editoriais com capa, contagem de ensaios e CRUD. */
export function PortfolioCollectionList({
  collections,
  collectionItemsCount,
  busy,
  deletingCollectionId,
  onCreate,
  onEdit,
  onDelete,
}: PortfolioCollectionListProps) {
  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-border pb-gutter-sm">
        <div>
          <h2 className="font-title text-title-md text-on-surface">
            Coleções do portfólio
          </h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            Agrupe ensaios em coleções editoriais com capa própria.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={onCreate}
        >
          Nova coleção
        </Button>
      </div>

      {collections.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-muted">
          Nenhuma coleção cadastrada. Crie coleções como Casamentos, Gestações,
          Gastronomia ou Editoriais.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {collections.map((collection) => {
            const itemCount = collectionItemsCount.get(collection.id) ?? 0;
            return (
              <li
                key={collection.id}
                className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {collection.coverImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={collection.coverImageUrl}
                      alt={collection.name}
                      className="h-14 w-14 shrink-0 rounded-sm border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-sm border border-dashed border-border bg-surface-subtle text-center font-body text-[10px] text-on-surface-muted">
                      Sem capa
                    </div>
                  )}
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate font-title text-title-md text-on-surface">
                      {collection.name}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={collection.published ? "primary" : "soft"}>
                        {collection.published ? "Publicada" : "Rascunho"}
                      </Badge>
                      <Badge tone="soft">
                        {itemCount}{" "}
                        {itemCount === 1 ? "ensaio" : "ensaios"}
                      </Badge>
                      <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                        ordem {collection.sortOrder}
                      </span>
                    </div>
                    {collection.description ? (
                      <p className="line-clamp-2 font-body text-body-sm text-on-surface-muted">
                        {collection.description}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => onEdit(collection)}
                  >
                    Editar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    loading={deletingCollectionId === collection.id}
                    disabled={busy}
                    onClick={() => onDelete(collection)}
                  >
                    Excluir
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
