"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import type {
  AdminPortfolioCollection,
  AdminPortfolioItem,
} from "@/application/dtos/content";
import { Alert } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";
import { ConfirmDialog, useConfirmDialog } from "../ui/confirm-dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import {
  addImagesToPortfolio,
  collectionFormFromItem,
  emptyCollectionForm,
  emptyPortfolioForm,
  moveImageInPortfolio,
  portfolioFormFromItem,
  removeImageFromPortfolio,
  setCoverImageInPortfolio,
  validateCollectionForm,
  validatePortfolioForm,
  type CollectionFormState,
  type PortfolioFormState,
} from "./content-manager-helpers";
import {
  ContentUploadError,
  isValidContentImageFile,
  uploadContentImages,
  validateContentImageFiles,
} from "./content-upload";

async function errorMessage(response: Response, fallback: string) {
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
  } | null;
  return payload?.message ?? fallback;
}

export function PortfolioManager() {
  const router = useRouter();
  const [items, setItems] = useState<AdminPortfolioItem[]>([]);
  const [collections, setCollections] = useState<AdminPortfolioCollection[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingCollection, setSavingCollection] = useState(false);
  const [collectionCoverUploading, setCollectionCoverUploading] =
    useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingCollectionId, setDeletingCollectionId] = useState<
    string | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [panel, setPanel] = useState<"item" | "collection">("item");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PortfolioFormState>(emptyPortfolioForm);
  const [editingCollectionId, setEditingCollectionId] = useState<string | null>(
    null,
  );
  const [collectionForm, setCollectionForm] = useState<CollectionFormState>(
    emptyCollectionForm,
  );
  const confirmation = useConfirmDialog();

  const busy =
    saving ||
    uploading ||
    savingCollection ||
    collectionCoverUploading ||
    deletingId !== null ||
    deletingCollectionId !== null ||
    confirmation.loading;

  const handleUnauthorized = useCallback(() => {
    router.replace("/admin/login");
    router.refresh();
  }, [router]);

  const fetchWorkspace = useCallback(async () => {
    const [itemsResponse, collectionsResponse] = await Promise.all([
      fetch("/api/admin/portfolio", { cache: "no-store" }),
      fetch("/api/admin/portfolio/collections", { cache: "no-store" }),
    ]);
    if (itemsResponse.status === 401 || collectionsResponse.status === 401) {
      handleUnauthorized();
      return null;
    }
    if (!itemsResponse.ok) {
      throw new Error(
        await errorMessage(
          itemsResponse,
          "Não foi possível carregar o portfólio.",
        ),
      );
    }
    if (!collectionsResponse.ok) {
      throw new Error(
        await errorMessage(
          collectionsResponse,
          "Não foi possível carregar as coleções.",
        ),
      );
    }
    const [itemsPayload, collectionsPayload] = (await Promise.all([
      itemsResponse.json(),
      collectionsResponse.json(),
    ])) as [
      { items: AdminPortfolioItem[] },
      { items: AdminPortfolioCollection[] },
    ];
    return {
      items: itemsPayload.items,
      collections: collectionsPayload.items,
    };
  }, [handleUnauthorized]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWorkspace();
      if (!data) return;
      setItems(data.items);
      setCollections(data.collections);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Falha de conexão ao carregar o portfólio.",
      );
    } finally {
      setLoading(false);
    }
  }, [fetchWorkspace]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const data = await fetchWorkspace();
        if (!active || !data) {
          if (active) setLoading(false);
          return;
        }
        setItems(data.items);
        setCollections(data.collections);
        setLoading(false);
      } catch (cause) {
        if (!active) return;
        setError(
          cause instanceof Error
            ? cause.message
            : "Falha de conexão ao carregar o portfólio.",
        );
        setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [fetchWorkspace]);

  const collectionItemsCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.collectionId) {
        counts.set(item.collectionId, (counts.get(item.collectionId) ?? 0) + 1);
      }
    }
    return counts;
  }, [items]);

  const collectionCoverOptions = useMemo(() => {
    if (!editingCollectionId) return [];
    const seen = new Set<string>();
    const images: string[] = [];
    for (const item of items) {
      if (item.collectionId !== editingCollectionId) continue;
      for (const image of item.images) {
        if (!seen.has(image)) {
          seen.add(image);
          images.push(image);
        }
      }
    }
    return images;
  }, [editingCollectionId, items]);

  function startCreatingItem() {
    setPanel("item");
    setEditingId(null);
    setForm(emptyPortfolioForm);
    setError(null);
    setNotice(null);
  }

  function editItem(item: AdminPortfolioItem) {
    setPanel("item");
    setEditingId(item.id);
    setForm(portfolioFormFromItem(item));
    setError(null);
    setNotice(null);
  }

  function startCreatingCollection() {
    setPanel("collection");
    setEditingCollectionId(null);
    setCollectionForm(emptyCollectionForm);
    setError(null);
    setNotice(null);
  }

  function editCollection(collection: AdminPortfolioCollection) {
    setPanel("collection");
    setEditingCollectionId(collection.id);
    setCollectionForm(collectionFormFromItem(collection));
    setError(null);
    setNotice(null);
  }

  async function handleFiles(
    event: ChangeEvent<HTMLInputElement>,
    scope: "portfolio" | "collection",
  ) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length === 0) return;
    const rejected = validateContentImageFiles(files);
    if (rejected.length > 0) {
      setError(`Arquivos ignorados: ${rejected.join(", ")}.`);
    } else {
      setError(null);
    }
    const accepted = files.filter(isValidContentImageFile);
    if (accepted.length === 0) return;
    setNotice(null);

    if (scope === "collection") {
      const file = accepted[0]!;
      setCollectionCoverUploading(true);
      try {
        const urls = await uploadContentImages("collection", [file]);
        if (urls[0]) {
          setCollectionForm((current) => ({
            ...current,
            coverImageUrl: urls[0]!,
          }));
        }
      } catch (cause) {
        if (cause instanceof ContentUploadError && cause.status === 401) {
          handleUnauthorized();
        } else {
          setError(
            cause instanceof Error
              ? cause.message
              : "Não foi possível enviar a capa.",
          );
        }
      } finally {
        setCollectionCoverUploading(false);
      }
      return;
    }

    setUploading(true);
    try {
      const urls = await uploadContentImages("portfolio", accepted);
      setForm((current) => addImagesToPortfolio(current, urls));
      setNotice(`${urls.length} imagem(ns) enviada(s) para o ensaio.`);
    } catch (cause) {
      if (cause instanceof ContentUploadError && cause.status === 401) {
        handleUnauthorized();
      } else {
        setError(
          cause instanceof Error
            ? cause.message
            : "Não foi possível enviar as imagens.",
        );
      }
    } finally {
      setUploading(false);
    }
  }

  function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validated = validatePortfolioForm(form);
    if (!("payload" in validated)) {
      setError(validated.error);
      return;
    }
    const payload = validated.payload;
    if (!payload) return;
    const targetEditingId = editingId;
    const actionLabel = targetEditingId
      ? `salvar as alterações do item "${payload.title}"`
      : `criar o item "${payload.title}" no portfólio`;
    confirmation.ask({
      title: "Salvar item do portfólio?",
      description: `Tem certeza que deseja ${actionLabel}?`,
      tone: "primary",
      action: () => performSaveItem(payload, targetEditingId),
    });
  }

  async function performSaveItem(
    payload: Record<string, unknown>,
    targetEditingId: string | null,
  ) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        targetEditingId
          ? `/api/admin/portfolio/${encodeURIComponent(targetEditingId)}`
          : "/api/admin/portfolio",
        {
          method: targetEditingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(await errorMessage(response, "Não foi possível salvar o item."));
        return;
      }
      const saved = (await response.json()) as AdminPortfolioItem;
      setNotice(
        targetEditingId
          ? `Item "${saved.title}" atualizado.`
          : `Item "${saved.title}" criado no portfólio.`,
      );
      setEditingId(null);
      setForm(emptyPortfolioForm);
      await loadWorkspace();
    } catch {
      setError("Falha de conexão ao salvar o item do portfólio.");
    } finally {
      setSaving(false);
    }
  }

  function removeItem(item: AdminPortfolioItem) {
    confirmation.ask({
      title: "Excluir item do portfólio?",
      description: `Tem certeza que deseja excluir "${item.title}" do portfólio? Esta ação não pode ser desfeita.`,
      tone: "danger",
      action: () => performRemoveItem(item),
    });
  }

  async function performRemoveItem(item: AdminPortfolioItem) {
    setDeletingId(item.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/admin/portfolio/${encodeURIComponent(item.id)}`,
        { method: "DELETE" },
      );
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(response, "Não foi possível excluir o item."),
        );
        return;
      }
      if (editingId === item.id) startCreatingItem();
      setNotice(`Item "${item.title}" excluído.`);
      await loadWorkspace();
    } catch {
      setError("Falha de conexão ao excluir o item do portfólio.");
    } finally {
      setDeletingId(null);
    }
  }

  function saveCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validated = validateCollectionForm(collectionForm);
    if (!("payload" in validated)) {
      setError(validated.error);
      return;
    }
    const payload = validated.payload;
    if (!payload) return;
    const targetEditingId = editingCollectionId;
    const actionLabel = targetEditingId
      ? `salvar as alterações da coleção "${payload.name}"`
      : `criar a coleção "${payload.name}"`;
    confirmation.ask({
      title: "Salvar coleção do portfólio?",
      description: `Tem certeza que deseja ${actionLabel}?`,
      tone: "primary",
      action: () => performSaveCollection(payload, targetEditingId),
    });
  }

  async function performSaveCollection(
    payload: Record<string, unknown>,
    targetEditingId: string | null,
  ) {
    setSavingCollection(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        targetEditingId
          ? `/api/admin/portfolio/collections/${encodeURIComponent(targetEditingId)}`
          : "/api/admin/portfolio/collections",
        {
          method: targetEditingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(response, "Não foi possível salvar a coleção."),
        );
        return;
      }
      const saved = (await response.json()) as AdminPortfolioCollection;
      setNotice(
        targetEditingId
          ? `Coleção "${saved.name}" atualizada.`
          : `Coleção "${saved.name}" criada.`,
      );
      setEditingCollectionId(null);
      setCollectionForm(emptyCollectionForm);
      await loadWorkspace();
    } catch {
      setError("Falha de conexão ao salvar a coleção.");
    } finally {
      setSavingCollection(false);
    }
  }

  function removeCollection(collection: AdminPortfolioCollection) {
    confirmation.ask({
      title: "Excluir coleção do portfólio?",
      description: `Tem certeza que deseja excluir a coleção "${collection.name}"? Os ensaios serão mantidos, mas ficarão sem coleção.`,
      tone: "danger",
      action: () => performRemoveCollection(collection),
    });
  }

  async function performRemoveCollection(collection: AdminPortfolioCollection) {
    setDeletingCollectionId(collection.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/admin/portfolio/collections/${encodeURIComponent(collection.id)}`,
        { method: "DELETE" },
      );
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(response, "Não foi possível excluir a coleção."),
        );
        return;
      }
      if (editingCollectionId === collection.id) startCreatingCollection();
      setNotice(`Coleção "${collection.name}" excluída.`);
      await loadWorkspace();
    } catch {
      setError("Falha de conexão ao excluir a coleção.");
    } finally {
      setDeletingCollectionId(null);
    }
  }

  function collectionName(collectionId: string | null): string | null {
    if (!collectionId) return null;
    return (
      collections.find((collection) => collection.id === collectionId)?.name ??
      null
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1320px] p-5 md:p-8">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      <div className="mt-gutter-md grid grid-cols-1 items-start gap-gutter-xl lg:grid-cols-12">
        <section className="flex flex-col gap-gutter-lg lg:col-span-8">
          <Card className="flex flex-col gap-gutter-md p-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-border pb-gutter-sm">
              <div>
                <h2 className="font-title text-title-md text-on-surface">
                  Itens do portfólio
                </h2>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Curadoria da vitrine pública por categoria, com múltiplas
                  imagens por ensaio.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={loading}
                onClick={() => void loadWorkspace()}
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
                {items.map((item) => (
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
                          {collectionName(item.collectionId) ? (
                            <Badge tone="muted">
                              {collectionName(item.collectionId)}
                            </Badge>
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
                        onClick={() => editItem(item)}
                      >
                        Editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        loading={deletingId === item.id}
                        disabled={busy}
                        onClick={() => void removeItem(item)}
                      >
                        Excluir
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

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
                onClick={startCreatingCollection}
              >
                Nova coleção
              </Button>
            </div>

            {collections.length === 0 ? (
              <p className="font-body text-body-md text-on-surface-muted">
                Nenhuma coleção cadastrada. Crie coleções como Casamentos,
                Gestações, Gastronomia ou Editoriais.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {collections.map((collection) => (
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
                          <Badge
                            tone={collection.published ? "primary" : "soft"}
                          >
                            {collection.published ? "Publicada" : "Rascunho"}
                          </Badge>
                          <Badge tone="soft">
                            {collectionItemsCount.get(collection.id) ?? 0}{" "}
                            {(collectionItemsCount.get(collection.id) ?? 0) === 1
                              ? "ensaio"
                              : "ensaios"}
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
                        onClick={() => editCollection(collection)}
                      >
                        Editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        loading={deletingCollectionId === collection.id}
                        disabled={busy}
                        onClick={() => void removeCollection(collection)}
                      >
                        Excluir
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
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

                <form className="flex flex-col gap-gutter-md" onSubmit={saveItem}>
                  <fieldset
                    disabled={busy}
                    className="flex flex-col gap-gutter-md"
                  >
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
                          onChange={(event) => void handleFiles(event, "portfolio")}
                          className="min-h-11 w-full cursor-pointer rounded-sm border border-border bg-surface px-3 py-2 font-sans text-body-sm text-on-surface-muted file:mr-3 file:rounded-sm file:border-0 file:bg-soft-highlight file:px-3 file:py-2 file:font-sans file:text-label-md file:text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                        <span className="font-sans text-body-sm text-on-surface-muted">
                          Envie várias imagens (JPEG, PNG ou WebP, até 50 MB
                          cada). A primeira imagem vira capa, mas você pode
                          escolher outra.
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
                          Nenhuma imagem adicionada. Envie os arquivos para
                          montar a galeria do ensaio.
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
                                    <Badge className="absolute left-1 top-1">
                                      Capa
                                    </Badge>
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
                                    disabled={
                                      index === form.images.length - 1 || busy
                                    }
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
                                  onClick={() =>
                                    confirmation.ask({
                                      title: "Remover imagem do ensaio?",
                                      description: "A remoção será publicada ao salvar o ensaio.",
                                      tone: "danger",
                                      action: () => setForm((current) =>
                                        removeImageFromPortfolio(current, image),
                                      ),
                                    })
                                  }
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
                      onClick={startCreatingItem}
                    >
                      Cancelar edição
                    </Button>
                  ) : null}
                </form>
              </>
            ) : (
              <>
                <header className="border-b border-border pb-gutter-md">
                  <h2 className="font-headline text-headline-md text-on-surface">
                    {editingCollectionId ? "Editar coleção" : "Nova coleção"}
                  </h2>
                  <p className="mt-1 font-body text-body-sm text-on-surface-muted">
                    {editingCollectionId
                      ? "Atualize os dados da coleção e escolha uma capa."
                      : "Crie uma coleção editorial para agrupar ensaios."}
                  </p>
                </header>

                <form
                  className="flex flex-col gap-gutter-md"
                  onSubmit={saveCollection}
                >
                  <fieldset
                    disabled={busy}
                    className="flex flex-col gap-gutter-md"
                  >
                    <Input
                      label="Nome da coleção"
                      name="collection-name"
                      value={collectionForm.name}
                      onChange={(event) =>
                        setCollectionForm({
                          ...collectionForm,
                          name: event.target.value,
                        })
                      }
                      placeholder="Casamentos"
                      required
                    />
                    <Textarea
                      label="Descrição"
                      name="collection-description"
                      value={collectionForm.description}
                      onChange={(event) =>
                        setCollectionForm({
                          ...collectionForm,
                          description: event.target.value,
                        })
                      }
                      placeholder="Cerimônias íntimas e elopements"
                    />

                    <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface-subtle p-3">
                      <span className="font-sans text-label-md text-on-surface">
                        Capa da coleção
                      </span>
                      {collectionForm.coverImageUrl ? (
                        <div className="flex flex-col gap-2">
                          <div className="relative aspect-[4/3] overflow-hidden rounded-sm border border-border bg-surface">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={collectionForm.coverImageUrl}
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
                            onClick={() =>
                              confirmation.ask({
                                title: "Remover capa da coleção?",
                                description: "A remoção será publicada ao salvar a coleção.",
                                tone: "danger",
                                action: () => setCollectionForm((current) => ({
                                  ...current,
                                  coverImageUrl: "",
                                })),
                              })
                            }
                          >
                            Remover capa
                          </Button>
                        </div>
                      ) : (
                        <p className="font-body text-body-sm text-on-surface-muted">
                          Sem capa definida. Envie uma imagem ou selecione uma
                          foto de ensaio da coleção.
                        </p>
                      )}

                      <label className="flex flex-col gap-1.5">
                        <span className="font-sans text-label-md text-on-surface">
                          Enviar imagem de capa
                        </span>
                        <input
                          type="file"
                          name="collection-cover"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(event) => void handleFiles(event, "collection")}
                          className="min-h-11 w-full cursor-pointer rounded-sm border border-border bg-surface px-3 py-2 font-sans text-body-sm text-on-surface-muted file:mr-3 file:rounded-sm file:border-0 file:bg-soft-highlight file:px-3 file:py-2 file:font-sans file:text-label-md file:text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                      </label>
                      {collectionCoverUploading ? (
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
                          {collectionCoverOptions.length === 0 ? (
                            <p className="font-body text-body-sm text-on-surface-muted">
                              Nenhum ensaio vinculado a esta coleção ainda.
                              Vincule ensaios ao editá-los para usar suas fotos
                              como capa.
                            </p>
                          ) : (
                            <ul className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto pr-1">
                              {collectionCoverOptions.map((image) => {
                                const active =
                                  collectionForm.coverImageUrl === image;
                                return (
                                  <li key={image}>
                                    <button
                                      type="button"
                                      aria-pressed={active}
                                      aria-label="Usar esta foto como capa"
                                      onClick={() =>
                                        setCollectionForm({
                                          ...collectionForm,
                                          coverImageUrl: image,
                                        })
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
                          Depois de salvar, vincule ensaios a esta coleção para
                          também escolher uma foto existente como capa.
                        </p>
                      )}
                    </div>

                    <Input
                      label="Ordem de exibição"
                      name="collection-sort-order"
                      type="number"
                      min={0}
                      value={collectionForm.sortOrder}
                      onChange={(event) =>
                        setCollectionForm({
                          ...collectionForm,
                          sortOrder: event.target.value,
                        })
                      }
                      className="tabular-nums"
                    />
                    <label className="flex min-h-11 items-center gap-2 font-body text-body-md text-on-surface">
                      <input
                        type="checkbox"
                        checked={collectionForm.published}
                        onChange={(event) =>
                          setCollectionForm({
                            ...collectionForm,
                            published: event.target.checked,
                          })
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
                      onClick={startCreatingCollection}
                    >
                      Cancelar edição
                    </Button>
                  ) : null}
                </form>
              </>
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
