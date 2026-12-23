"use client";

import type {
  ChangeEvent,
  Dispatch,
  FormEvent,
  SetStateAction,
} from "react";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { Input } from "../../ui/input";
import { Spinner } from "../../ui/spinner";
import { Textarea } from "../../ui/textarea";
import type { CollectionFormState } from "./content-manager-helpers";

export interface PortfolioCollectionFormProps {
  form: CollectionFormState;
  setForm: Dispatch<SetStateAction<CollectionFormState>>;
  editingCollectionId: string | null;
  busy: boolean;
  savingCollection: boolean;
  coverUploading: boolean;
  coverOptions: string[];
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemoveCover: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onCancelEdit: () => void;
}

/** Formulário de criação/edição de coleção editorial e escolha da capa. */
export function PortfolioCollectionForm({
  form,
  setForm,
  editingCollectionId,
  busy,
  savingCollection,
  coverUploading,
  coverOptions,
  onFileChange,
  onRemoveCover,
  onSave,
  onCancelEdit,
}: PortfolioCollectionFormProps) {
  return (
    <>
      <header className="border-b border-border pb-gutter-md">
        <h2 className="font-headline text-headline-md text-on-surface">
          {editingCollectionId ? "Editar coleção" : "Nova coleção"}
        </h2>
        <p className="mt-1 font-body text-body-sm text-on-surface-muted">
          {editingCollectionId
            ? "Salve a nova capa para atualizar a coleção publicada na página inicial."
            : "Crie e publique uma coleção para exibi-la na página inicial."}
        </p>
      </header>

      <form className="flex flex-col gap-gutter-md" onSubmit={onSave}>
        <fieldset disabled={busy} className="flex flex-col gap-gutter-md">
          <Input
            label="Nome da coleção"
            name="collection-name"
            value={form.name}
            onChange={(event) =>
              setForm({ ...form, name: event.target.value })
            }
            placeholder="Casamentos"
            required
          />
          <Textarea
            label="Descrição"
            name="collection-description"
            value={form.description}
            onChange={(event) =>
              setForm({ ...form, description: event.target.value })
            }
            placeholder="Cerimônias íntimas e elopements"
          />

          <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface-subtle p-3">
            <span className="font-sans text-label-md text-on-surface">
              Capa da coleção
            </span>
            {form.coverImageUrl ? (
              <div className="flex flex-col gap-2">
                <div className="relative aspect-[4/3] overflow-hidden rounded-sm border border-border bg-surface">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={form.coverImageUrl}
                    alt="Capa da coleção"
                    className="h-full w-full object-cover"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-11"
                  disabled={busy}
                  onClick={onRemoveCover}
                >
                  Remover capa
                </Button>
              </div>
            ) : (
              <p className="font-body text-body-sm text-on-surface-muted">
                Sem capa definida. Envie uma imagem ou selecione uma foto de
                ensaio da coleção.
              </p>
            )}

            <label className="flex flex-col gap-1.5">
              <span className="font-sans text-label-md text-on-surface">
                {form.coverImageUrl ? "Substituir imagem de capa" : "Enviar imagem de capa"}
              </span>
              <input
                type="file"
                name="collection-cover"
                accept="image/jpeg,image/png,image/webp"
                onChange={onFileChange}
                className="min-h-11 w-full cursor-pointer rounded-sm border border-border bg-surface px-3 py-2 font-sans text-body-sm text-on-surface-muted file:mr-3 file:rounded-sm file:border-0 file:bg-soft-highlight file:px-3 file:py-2 file:font-sans file:text-label-md file:text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </label>
            {coverUploading ? (
              <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
                <Spinner />
                Enviando capa...
              </div>
            ) : null}

            {editingCollectionId ? (
              <div className="flex flex-col gap-2">
                <span className="font-sans text-label-md text-on-surface">
                  Ou escolha uma foto existente da coleção
                </span>
                {coverOptions.length === 0 ? (
                  <p className="font-body text-body-sm text-on-surface-muted">
                    Nenhum ensaio vinculado a esta coleção ainda. Vincule
                    ensaios ao editá-los para usar suas fotos como capa.
                  </p>
                ) : (
                  <ul className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto pr-1">
                    {coverOptions.map((image) => {
                      const active = form.coverImageUrl === image;
                      return (
                        <li key={image}>
                          <button
                            type="button"
                            aria-pressed={active}
                            aria-label="Usar esta foto como capa"
                            onClick={() =>
                              setForm({ ...form, coverImageUrl: image })
                            }
                            className={cn(
                              "relative block aspect-square w-full overflow-hidden rounded-sm border bg-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                              active
                                ? "border-primary ring-2 ring-primary"
                                : "border-border hover:border-primary",
                            )}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={image}
                              alt="Foto da coleção"
                              className="h-full w-full object-cover"
                            />
                            {active ? (
                              <Badge className="absolute left-1 top-1">
                                Capa
                              </Badge>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : (
              <p className="font-body text-body-sm text-on-surface-muted">
                Depois de salvar, vincule ensaios a esta coleção para também
                escolher uma foto existente como capa.
              </p>
            )}
          </div>

          <Input
            label="Ordem de exibição"
            name="collection-sort-order"
            type="number"
            min={0}
            value={form.sortOrder}
            onChange={(event) =>
              setForm({ ...form, sortOrder: event.target.value })
            }
            className="tabular-nums"
          />
          <label className="flex min-h-11 items-center gap-2 font-body text-body-md text-on-surface">
            <input
              type="checkbox"
              checked={form.published}
              onChange={(event) =>
                setForm({ ...form, published: event.target.checked })
              }
            />
            Publicada (visível ao público)
          </label>
        </fieldset>
        <Button type="submit" fullWidth loading={savingCollection}>
          {editingCollectionId ? "Salvar coleção" : "Criar coleção"}
        </Button>
        {editingCollectionId ? (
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
