"use client";

import type {
  AdminPortfolioCollection,
  AdminPortfolioItem,
} from "@/application/dtos/content";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Spinner } from "../../ui/spinner";

export interface PortfolioItemListProps {
  items: AdminPortfolioItem[];
  collections: AdminPortfolioCollection[];
  loading: boolean;
  busy: boolean;
  deletingId: string | null;
  onRefresh: () => void | Promise<void>;
  onEdit: (item: AdminPortfolioItem) => void;
  onDelete: (item: AdminPortfolioItem) => void;
}

/** Lista de ensaios do portfólio com miniaturas, selos e ações de CRUD. */
export function PortfolioItemList({
  items,
  collections,
  loading,
  busy,
  deletingId,
  onRefresh,
  onEdit,
  onDelete,
}: PortfolioItemListProps) {
  function collectionName(collectionId: string | null): string | null {
    if (!collectionId) return null;
    return (
      collections.find((collection) => collection.id === collectionId)?.name ??
      null
    );
  }

  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-border pb-gutter-sm">
        <div>
          <h2 className="font-title text-title-md text-on-surface">
            Itens do portfólio
          </h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            Curadoria da vitrine pública por categoria, com múltiplas imagens
            por ensaio.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={loading}
          onClick={() => void onRefresh()}
        >
          Atualizar
        </Button>
      </div>

      {loading && items.length === 0 ? (
        <div className="flex items-center gap-3 font-body text-body-md text-on-surface-muted">
          <Spinner />
          Carregando portfólio...
        </div>
      ) : items.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-muted">
          Nenhum item cadastrado. Crie o primeiro no formulário ao lado.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => {
            const linkedCollection = collectionName(item.collectionId);
            return (
              <li
                key={item.id}
                className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-14 w-14 shrink-0 rounded-sm border border-border object-cover"
                    />
                  ) : null}
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate font-title text-title-md text-on-surface">
                      {item.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="muted">{item.category}</Badge>
                      <Badge tone={item.published ? "primary" : "soft"}>
                        {item.published ? "Publicado" : "Rascunho"}
                      </Badge>
                      {item.featured ? <Badge>Destaque</Badge> : null}
                      <Badge tone="soft">
                        {item.images.length}{" "}
                        {item.images.length === 1 ? "imagem" : "imagens"}
                      </Badge>
                      {linkedCollection ? (
                        <Badge tone="muted">{linkedCollection}</Badge>
                      ) : null}
                      <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                        ordem {item.sortOrder}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => onEdit(item)}
                  >
                    Editar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    loading={deletingId === item.id}
                    disabled={busy}
                    onClick={() => onDelete(item)}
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
