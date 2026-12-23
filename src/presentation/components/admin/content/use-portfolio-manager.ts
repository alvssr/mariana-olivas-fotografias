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
import { useConfirmDialog } from "../../ui/confirm-dialog";
import { AdminHttpError, HTTP_UNAUTHORIZED } from "@/presentation/http/admin-client";
import {
  ContentUploadError,
  isValidContentImageFile,
  uploadContentImages,
  validateContentImageFiles,
} from "./content-upload";
import {
  addImagesToPortfolio,
  collectionFormFromItem,
  emptyCollectionForm,
  emptyPortfolioForm,
  portfolioFormFromItem,
  removeImageFromPortfolio,
  validateCollectionForm,
  validatePortfolioForm,
  type CollectionFormState,
  type PortfolioFormState,
} from "./content-manager-helpers";
import {
  createPortfolioCollection,
  createPortfolioItem,
  deletePortfolioCollection,
  deletePortfolioItem,
  fetchPortfolioWorkspace,
  updatePortfolioCollection,
  updatePortfolioItem,
} from "./portfolio-manager-api";

export type PortfolioPanel = "item" | "collection";

/**
 * Orquestra o CRUD de ensaios e coleções do portfólio, uploads de imagens
 * e confirmações de exclusão/remoção no painel administrativo.
 */
export function usePortfolioManager() {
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
  const [panel, setPanel] = useState<PortfolioPanel>("item");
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

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPortfolioWorkspace();
      setItems(data.items);
      setCollections(data.collections);
    } catch (cause) {
      if (
        cause instanceof AdminHttpError &&
        cause.status === HTTP_UNAUTHORIZED
      ) {
        handleUnauthorized();
        return;
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "Falha de conexão ao carregar o portfólio.",
      );
    } finally {
      setLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const data = await fetchPortfolioWorkspace();
        if (!active) return;
        setItems(data.items);
        setCollections(data.collections);
      } catch (cause) {
        if (!active) return;
        if (
          cause instanceof AdminHttpError &&
          cause.status === HTTP_UNAUTHORIZED
        ) {
          handleUnauthorized();
          return;
        }
        setError(
          cause instanceof Error
            ? cause.message
            : "Falha de conexão ao carregar o portfólio.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [handleUnauthorized]);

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
        const coverUrl = urls[0];
        if (coverUrl) {
          setCollectionForm((current) => ({
            ...current,
            coverImageUrl: coverUrl,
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

  async function performSaveItem(
    payload: Record<string, unknown>,
    targetEditingId: string | null,
  ) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = targetEditingId
        ? await updatePortfolioItem(targetEditingId, payload)
        : await createPortfolioItem(payload);
      setNotice(
        targetEditingId
          ? `Item "${saved.title}" atualizado.`
          : `Item "${saved.title}" criado no portfólio.`,
      );
      setEditingId(null);
      setForm(emptyPortfolioForm);
      await loadWorkspace();
    } catch (cause) {
      if (cause instanceof AdminHttpError) {
        if (cause.status === HTTP_UNAUTHORIZED) {
          handleUnauthorized();
          return;
        }
        setError(cause.message);
        return;
      }
      setError("Falha de conexão ao salvar o item do portfólio.");
    } finally {
      setSaving(false);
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

  async function performRemoveItem(item: AdminPortfolioItem) {
    setDeletingId(item.id);
    setError(null);
    setNotice(null);
    try {
      await deletePortfolioItem(item.id);
      if (editingId === item.id) startCreatingItem();
      setNotice(`Item "${item.title}" excluído.`);
      await loadWorkspace();
    } catch (cause) {
      if (cause instanceof AdminHttpError) {
        if (cause.status === HTTP_UNAUTHORIZED) {
          handleUnauthorized();
          return;
        }
        setError(cause.message);
        return;
      }
      setError("Falha de conexão ao excluir o item do portfólio.");
    } finally {
      setDeletingId(null);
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

  async function performSaveCollection(
    payload: Record<string, unknown>,
    targetEditingId: string | null,
  ) {
    setSavingCollection(true);
    setError(null);
    setNotice(null);
    try {
      const saved = targetEditingId
        ? await updatePortfolioCollection(targetEditingId, payload)
        : await createPortfolioCollection(payload);
      setNotice(
        targetEditingId
          ? `Coleção "${saved.name}" atualizada.`
          : `Coleção "${saved.name}" criada.`,
      );
      setEditingCollectionId(null);
      setCollectionForm(emptyCollectionForm);
      await loadWorkspace();
    } catch (cause) {
      if (cause instanceof AdminHttpError) {
        if (cause.status === HTTP_UNAUTHORIZED) {
          handleUnauthorized();
          return;
        }
        setError(cause.message);
        return;
      }
      setError("Falha de conexão ao salvar a coleção.");
    } finally {
      setSavingCollection(false);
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

  async function performRemoveCollection(collection: AdminPortfolioCollection) {
    setDeletingCollectionId(collection.id);
    setError(null);
    setNotice(null);
    try {
      await deletePortfolioCollection(collection.id);
      if (editingCollectionId === collection.id) startCreatingCollection();
      setNotice(`Coleção "${collection.name}" excluída.`);
      await loadWorkspace();
    } catch (cause) {
      if (cause instanceof AdminHttpError) {
        if (cause.status === HTTP_UNAUTHORIZED) {
          handleUnauthorized();
          return;
        }
        setError(cause.message);
        return;
      }
      setError("Falha de conexão ao excluir a coleção.");
    } finally {
      setDeletingCollectionId(null);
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

  function confirmRemovePortfolioImage(url: string) {
    confirmation.ask({
      title: "Remover imagem do ensaio?",
      description: "A remoção será publicada ao salvar o ensaio.",
      tone: "danger",
      action: () =>
        setForm((current) => removeImageFromPortfolio(current, url)),
    });
  }

  function confirmRemoveCollectionCover() {
    confirmation.ask({
      title: "Remover capa da coleção?",
      description: "A remoção será publicada ao salvar a coleção.",
      tone: "danger",
      action: () =>
        setCollectionForm((current) => ({ ...current, coverImageUrl: "" })),
    });
  }

  return {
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
  };
}
