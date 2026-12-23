"use client";

import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import type {
  AdminPortfolioItem,
  AdminTestimonial,
} from "@/application/dtos/content";
import { Alert } from "../../ui/alert";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { cn } from "../../ui/cn";
import { ConfirmDialog, useConfirmDialog } from "../../ui/confirm-dialog";
import { Input } from "../../ui/input";
import { Spinner } from "../../ui/spinner";
import { Textarea } from "../../ui/textarea";
import {
  emptyTestimonialForm,
  testimonialFormFromItem,
  validateTestimonialForm,
  type TestimonialFormState,
} from "./content-manager-helpers";
import {
  ContentUploadError,
  uploadContentImages,
  validateContentImageFiles,
} from "./content-upload";

async function errorMessage(response: Response, fallback: string) {
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
  } | null;
  return payload?.message ?? fallback;
}

const RATING_OPTIONS = [
  { value: "", label: "Sem nota" },
  { value: "5", label: "5 · Excelente" },
  { value: "4", label: "4 · Muito bom" },
  { value: "3", label: "3 · Bom" },
  { value: "2", label: "2 · Regular" },
  { value: "1", label: "1 · Ruim" },
];

export function TestimonialManager() {
  const router = useRouter();
  const [items, setItems] = useState<AdminTestimonial[]>([]);
  const [portfolioItems, setPortfolioItems] = useState<AdminPortfolioItem[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] =
    useState<TestimonialFormState>(emptyTestimonialForm);
  const confirmation = useConfirmDialog();

  const busy = saving || uploading || deletingId !== null || confirmation.loading;

  const handleUnauthorized = useCallback(() => {
    router.replace("/admin/login");
    router.refresh();
  }, [router]);

  const fetchWorkspace = useCallback(async () => {
    const [testimonialsResponse, portfolioResponse] = await Promise.all([
      fetch("/api/admin/testimonials", { cache: "no-store" }),
      fetch("/api/admin/portfolio", { cache: "no-store" }),
    ]);
    if (
      testimonialsResponse.status === 401 ||
      portfolioResponse.status === 401
    ) {
      handleUnauthorized();
      return null;
    }
    if (!testimonialsResponse.ok) {
      throw new Error(
        await errorMessage(
          testimonialsResponse,
          "Não foi possível carregar os depoimentos.",
        ),
      );
    }
    const testimonialsPayload = (await testimonialsResponse.json()) as {
      items: AdminTestimonial[];
    };
    const portfolioPayload = portfolioResponse.ok
      ? ((await portfolioResponse.json()) as { items: AdminPortfolioItem[] })
      : { items: [] };
    return {
      items: testimonialsPayload.items,
      portfolioItems: portfolioPayload.items,
    };
  }, [handleUnauthorized]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWorkspace();
      if (!data) return;
      setItems(data.items);
      setPortfolioItems(data.portfolioItems);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Falha de conexão ao carregar os depoimentos.",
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
        setPortfolioItems(data.portfolioItems);
        setLoading(false);
      } catch (cause) {
        if (!active) return;
        setError(
          cause instanceof Error
            ? cause.message
            : "Falha de conexão ao carregar os depoimentos.",
        );
        setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [fetchWorkspace]);

  function startCreating() {
    setEditingId(null);
    setForm(emptyTestimonialForm);
    setError(null);
  }

  function edit(item: AdminTestimonial) {
    setEditingId(item.id);
    setForm(testimonialFormFromItem(item));
    setError(null);
    setNotice(null);
  }

  async function handleReferenceUpload(event: ChangeEvent<HTMLInputElement>) {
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
    const file = files[0];
    if (!file || rejected.length > 0) return;
    setNotice(null);
    setUploading(true);
    try {
      const urls = await uploadContentImages("testimonial", [file]);
      if (urls[0]) {
        setForm((current) => ({ ...current, imageUrl: urls[0]! }));
      }
    } catch (cause) {
      if (cause instanceof ContentUploadError && cause.status === 401) {
        handleUnauthorized();
      } else {
        setError(
          cause instanceof Error
            ? cause.message
            : "Não foi possível enviar a imagem de referência.",
        );
      }
    } finally {
      setUploading(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validated = validateTestimonialForm(form);
    if (!("payload" in validated)) {
      setError(validated.error);
      return;
    }
    const payload = validated.payload;
    if (!payload) return;
    const targetEditingId = editingId;
    const actionLabel = targetEditingId
      ? `salvar as alterações do depoimento de "${payload.clientName}"`
      : `criar o depoimento de "${payload.clientName}"`;
    confirmation.ask({
      title: "Salvar depoimento?",
      description: `Tem certeza que deseja ${actionLabel}?`,
      tone: "primary",
      action: () => performSave(payload, targetEditingId),
    });
  }

  async function performSave(
    payload: Record<string, unknown>,
    targetEditingId: string | null,
  ) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        targetEditingId
          ? `/api/admin/testimonials/${encodeURIComponent(targetEditingId)}`
          : "/api/admin/testimonials",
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
          await errorMessage(response, "Não foi possível salvar o depoimento."),
        );
        return;
      }
      const saved = (await response.json()) as AdminTestimonial;
      setNotice(
        targetEditingId
          ? `Depoimento de "${saved.clientName}" atualizado.`
          : `Depoimento de "${saved.clientName}" criado.`,
      );
      setEditingId(null);
      setForm(emptyTestimonialForm);
      await loadItems();
    } catch {
      setError("Falha de conexão ao salvar o depoimento.");
    } finally {
      setSaving(false);
    }
  }

  function remove(item: AdminTestimonial) {
    confirmation.ask({
      title: "Excluir depoimento?",
      description: `Tem certeza que deseja excluir o depoimento de "${item.clientName}"? Esta ação não pode ser desfeita.`,
      tone: "danger",
      action: () => performRemove(item),
    });
  }

  async function performRemove(item: AdminTestimonial) {
    setDeletingId(item.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/admin/testimonials/${encodeURIComponent(item.id)}`,
        { method: "DELETE" },
      );
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(response, "Não foi possível excluir o depoimento."),
        );
        return;
      }
      if (editingId === item.id) startCreating();
      setNotice(`Depoimento de "${item.clientName}" excluído.`);
      await loadItems();
    } catch {
      setError("Falha de conexão ao excluir o depoimento.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1320px] p-5 md:p-8">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      <div className="mt-gutter-md grid grid-cols-1 items-start gap-gutter-xl lg:grid-cols-12">
        <section className="flex flex-col gap-gutter-md lg:col-span-8">
          <Card className="flex flex-col gap-gutter-md p-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-border pb-gutter-sm">
              <div>
                <h2 className="font-title text-title-md text-on-surface">
                  Depoimentos cadastrados
                </h2>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Curadoria dos relatos exibidos com consentimento do cliente.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={loading}
                onClick={() => void loadItems()}
              >
                Atualizar
              </Button>
            </div>

            {loading && items.length === 0 ? (
              <div className="flex items-center gap-3 font-body text-body-md text-on-surface-muted">
                <Spinner />
                Carregando depoimentos...
              </div>
            ) : items.length === 0 ? (
              <p className="font-body text-body-md text-on-surface-muted">
                Nenhum depoimento cadastrado. Crie o primeiro no formulário ao
                lado.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageUrl}
                          alt={`Imagem de referência de ${item.clientName}`}
                          className="h-14 w-14 shrink-0 rounded-sm border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-sm border border-dashed border-border bg-surface-subtle text-center font-body text-[10px] text-on-surface-muted">
                          Sem imagem
                        </div>
                      )}
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="font-title text-title-md text-on-surface">
                          {item.clientName}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={item.published ? "primary" : "soft"}>
                            {item.published ? "Publicado" : "Rascunho"}
                          </Badge>
                          {item.featured ? <Badge>Destaque</Badge> : null}
                          {item.rating !== null ? (
                            <Badge tone="muted">{item.rating}/5</Badge>
                          ) : null}
                          <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                            ordem {item.sortOrder}
                          </span>
                        </div>
                        <p className="line-clamp-3 font-body text-body-sm text-on-surface-muted">
                          {item.content}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => edit(item)}
                      >
                        Editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        loading={deletingId === item.id}
                        disabled={busy}
                        onClick={() => void remove(item)}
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
            <header className="border-b border-border pb-gutter-md">
              <h2 className="font-headline text-headline-md text-on-surface">
                {editingId ? "Editar depoimento" : "Novo depoimento"}
              </h2>
              <p className="mt-1 font-body text-body-sm text-on-surface-muted">
                {editingId
                  ? "Altere os campos e salve para atualizar o depoimento."
                  : "Registre o relato de um cliente com curadoria editorial."}
              </p>
            </header>

            <form className="flex flex-col gap-gutter-md" onSubmit={save}>
              <fieldset
                disabled={busy}
                className="flex flex-col gap-gutter-md"
              >
                <Input
                  label="Nome do cliente"
                  name="testimonial-client-name"
                  value={form.clientName}
                  onChange={(event) =>
                    setForm({ ...form, clientName: event.target.value })
                  }
                  placeholder="Camila & Henrique"
                  required
                />
                <Textarea
                  label="Depoimento"
                  name="testimonial-content"
                  value={form.content}
                  onChange={(event) =>
                    setForm({ ...form, content: event.target.value })
                  }
                  placeholder="Relato do cliente sobre o ensaio ou casamento."
                  hint="Mínimo de 10 caracteres. Publique apenas com consentimento."
                  required
                />
                <label className="flex flex-col gap-1.5">
                  <span className="font-sans text-label-md text-on-surface">
                    Avaliação
                  </span>
                  <select
                    value={form.rating}
                    onChange={(event) =>
                      setForm({ ...form, rating: event.target.value })
                    }
                    className="min-h-11 w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    {RATING_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-col gap-3 rounded-sm border border-border bg-surface-subtle p-3">
                  <span className="font-sans text-label-md text-on-surface">
                    Imagem de referência
                  </span>
                  {form.imageUrl ? (
                    <div className="flex flex-col gap-2">
                      <div className="relative aspect-[4/3] overflow-hidden rounded-sm border border-border bg-surface">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={form.imageUrl}
                          alt="Imagem de referência do depoimento"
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
                            title: "Remover imagem do depoimento?",
                            description: "A remoção será publicada ao salvar o depoimento.",
                            tone: "danger",
                            action: () => setForm((current) => ({ ...current, imageUrl: "" })),
                          })
                        }
                      >
                        Remover imagem
                      </Button>
                    </div>
                  ) : (
                    <p className="font-body text-body-sm text-on-surface-muted">
                      Sem imagem de referência. O depoimento publicado será
                      exibido sem foto na página inicial.
                    </p>
                  )}

                  <label className="flex flex-col gap-1.5">
                    <span className="font-sans text-label-md text-on-surface">
                      {form.imageUrl ? "Substituir imagem" : "Enviar imagem"}
                    </span>
                    <input
                      type="file"
                      name="testimonial-image"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => void handleReferenceUpload(event)}
                      className="min-h-11 w-full cursor-pointer rounded-sm border border-border bg-surface px-3 py-2 font-sans text-body-sm text-on-surface-muted file:mr-3 file:rounded-sm file:border-0 file:bg-soft-highlight file:px-3 file:py-2 file:font-sans file:text-label-md file:text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </label>
                  {uploading ? (
                    <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
                      <Spinner />
                      Enviando imagem...
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-2">
                    <span className="font-sans text-label-md text-on-surface">
                      Ou selecione a capa de um ensaio do portfólio
                    </span>
                    {portfolioItems.length === 0 ? (
                      <p className="font-body text-body-sm text-on-surface-muted">
                        Nenhum ensaio cadastrado no portfólio ainda.
                      </p>
                    ) : (
                      <ul className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto pr-1">
                        {portfolioItems.map((portfolioItem) => {
                          const active =
                            form.imageUrl === portfolioItem.imageUrl;
                          return (
                            <li key={portfolioItem.id}>
                              <button
                                type="button"
                                aria-pressed={active}
                                aria-label={`Usar a capa do ensaio ${portfolioItem.title}`}
                                onClick={() =>
                                  setForm({
                                    ...form,
                                    imageUrl: portfolioItem.imageUrl,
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
                                  src={portfolioItem.imageUrl}
                                  alt={portfolioItem.title}
                                  className="h-full w-full object-cover"
                                />
                                {active ? (
                                  <Badge className="absolute left-1 top-1">
                                    Selecionada
                                  </Badge>
                                ) : null}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>

                <Input
                  label="Ordem de exibição"
                  name="testimonial-sort-order"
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
                    Destacar depoimento
                  </label>
                  <label className="flex min-h-11 items-center gap-2 font-body text-body-md text-on-surface">
                    <input
                      type="checkbox"
                      checked={form.published}
                      onChange={(event) =>
                        setForm({ ...form, published: event.target.checked })
                      }
                    />
                    Publicado (visível ao público)
                  </label>
                </div>
              </fieldset>
              <Button type="submit" fullWidth loading={saving}>
                {editingId ? "Salvar alterações" : "Criar depoimento"}
              </Button>
              {editingId ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={startCreating}
                >
                  Cancelar edição
                </Button>
              ) : null}
            </form>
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
