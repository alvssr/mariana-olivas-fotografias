"use client";

import type {
  ChangeEvent,
  Dispatch,
  FormEvent,
  SetStateAction,
} from "react";
import type { AdminPortfolioCollection } from "@/application/dtos/content";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { Input } from "../../ui/input";
import { Spinner } from "../../ui/spinner";
import { Textarea } from "../../ui/textarea";
import {
  moveImageInPortfolio,
  setCoverImageInPortfolio,
  type PortfolioFormState,
} from "./content-manager-helpers";

export interface PortfolioItemFormProps {
  form: PortfolioFormState;
  setForm: Dispatch<SetStateAction<PortfolioFormState>>;
  editingId: string | null;
  busy: boolean;
  saving: boolean;
  uploading: boolean;
  collections: AdminPortfolioCollection[];
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onCancelEdit: () => void;
  onConfirmRemoveImage: (url: string) => void;
}

/** Formulário de criação/edição de ensaio do portfólio e ordenação de imagens. */
export function PortfolioItemForm({
  form,
  setForm,
  editingId,
  busy,
  saving,
  uploading,
  collections,
  onFileChange,
  onSave,
  onCancelEdit,
  onConfirmRemoveImage,
}: PortfolioItemFormProps) {
  return (
    <>
      <header className="border-b border-border pb-gutter-md">
        <h2 className="font-headline text-headline-md text-on-surface">
          {editingId ? "Editar item" : "Novo item"}
        </h2>
        <p className="mt-1 font-body text-body-sm text-on-surface-muted">
          {editingId
            ? "Altere os campos, a ordem das imagens e a capa do ensaio."
            : "Envie as imagens e preencha os dados do novo ensaio."}
        </p>
      </header>

      <form className="flex flex-col gap-gutter-md" onSubmit={onSave}>
        <fieldset disabled={busy} className="flex flex-col gap-gutter-md">
          <Input
            label="Título"
            name="portfolio-title"
            value={form.title}
            onChange={(event) =>
              setForm({ ...form, title: event.target.value })
            }
            placeholder="Ensaio editorial"
            required
          />
          <Input
            label="Categoria"
            name="portfolio-category"
            value={form.category}
            onChange={(event) =>
              setForm({ ...form, category: event.target.value })
            }
            placeholder="Casamentos"
            required
          />
          <label className="flex flex-col gap-1.5">
            <span className="font-sans text-label-md text-on-surface">
              Coleção
            </span>
            <select
              name="portfolio-collection"
              value={form.collectionId}
              onChange={(event) =>
                setForm({
                  ...form,
                  collectionId: event.target.value,
                })
              }
              className="min-h-11 w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="">Sem coleção</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1.5">
              <span className="font-sans text-label-md text-on-surface">
                Imagens do ensaio
              </span>
              <input
                type="file"
                name="portfolio-images"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={onFileChange}
                className="min-h-11 w-full cursor-pointer rounded-sm border border-border bg-surface px-3 py-2 font-sans text-body-sm text-on-surface-muted file:mr-3 file:rounded-sm file:border-0 file:bg-soft-highlight file:px-3 file:py-2 file:font-sans file:text-label-md file:text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="font-sans text-body-sm text-on-surface-muted">
                Envie várias imagens (JPEG, PNG ou WebP, até 50 MB cada). A
                primeira imagem vira capa, mas você pode escolher outra.
              </span>
            </label>
            {uploading ? (
              <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
                <Spinner />
                Enviando imagens...
              </div>
            ) : null}
            {form.images.length === 0 ? (
              <p className="rounded-sm border border-dashed border-border bg-surface-subtle p-3 font-body text-body-sm text-on-surface-muted">
                Nenhuma imagem adicionada. Envie os arquivos para montar a
                galeria do ensaio.
              </p>
            ) : (
              <ul className="grid grid-cols-2 gap-2">
                {form.images.map((image, index) => {
                  const isCover = image === form.imageUrl;
                  return (
                    <li
                      key={image}
                      className={cn(
                        "flex flex-col gap-2 rounded-sm border p-2",
                        isCover
                          ? "border-primary bg-soft-highlight"
                          : "border-border bg-surface",
                      )}
                    >
                      <div className="relative aspect-[4/3] overflow-hidden rounded-xs border border-border bg-surface-subtle">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={image}
                          alt={`Imagem ${index + 1} de ${form.title || "ensaio"}`}
                          className="h-full w-full object-cover"
                        />
                        {isCover ? (
                          <Badge className="absolute left-1 top-1">Capa</Badge>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant={isCover ? "primary" : "secondary"}
                          className="min-h-11 flex-1 px-2"
                          disabled={isCover || busy}
                          onClick={() =>
                            setForm((current) =>
                              setCoverImageInPortfolio(current, image),
                            )
                          }
                        >
                          Capa
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="min-h-11 min-w-11 px-2"
                          aria-label={`Mover imagem ${index + 1} para trás`}
                          disabled={index === 0 || busy}
                          onClick={() =>
                            setForm((current) =>
                              moveImageInPortfolio(current, index, -1),
                            )
                          }
                        >
                          ←
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="min-h-11 min-w-11 px-2"
                          aria-label={`Mover imagem ${index + 1} para frente`}
                          disabled={index === form.images.length - 1 || busy}
                          onClick={() =>
                            setForm((current) =>
                              moveImageInPortfolio(current, index, 1),
                            )
                          }
                        >
                          →
                        </Button>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-11"
                        disabled={busy}
                        onClick={() => onConfirmRemoveImage(image)}
                      >
                        Remover imagem
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <Textarea
            label="Descrição"
            name="portfolio-description"
            value={form.description}
            onChange={(event) =>
              setForm({ ...form, description: event.target.value })
            }
            placeholder="Um breve relato sobre o ensaio."
          />
          <Input
            label="Ordem de exibição"
            name="portfolio-sort-order"
            type="number"
            min={0}
            value={form.sortOrder}
            onChange={(event) =>
              setForm({ ...form, sortOrder: event.target.value })
            }
            className="tabular-nums"
          />
          <div className="flex flex-col gap-2">
            <label className="flex min-h-11 items-center gap-2 font-body text-body-md text-on-surface">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(event) =>
                  setForm({ ...form, featured: event.target.checked })
                }
              />
              Destacar na vitrine
            </label>
            <label className="flex min-h-11 items-center gap-2 font-body text-body-md text-on-surface">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(event) =>
                  setForm({
                    ...form,
                    published: event.target.checked,
                  })
                }
              />
              Publicado (visível ao público)
            </label>
          </div>
        </fieldset>
        <Button type="submit" fullWidth loading={saving}>
          {editingId ? "Salvar alterações" : "Criar item"}
        </Button>
        {editingId ? (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onCancelEdit}
          >
            Cancelar edição
          </Button>
        ) : null}
      </form>
    </>
  );
}
