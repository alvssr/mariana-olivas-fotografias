"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { AdminTestimonial } from "@/application/dtos/content";
import { Alert } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import {
  emptyTestimonialForm,
  testimonialFormFromItem,
  validateTestimonialForm,
  type TestimonialFormState,
} from "./content-manager-helpers";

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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] =
    useState<TestimonialFormState>(emptyTestimonialForm);

  const handleUnauthorized = useCallback(() => {
    router.replace("/admin/login");
    router.refresh();
  }, [router]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/testimonials", {
        cache: "no-store",
      });
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(
            response,
            "Não foi possível carregar os depoimentos.",
          ),
        );
        return;
      }
      const payload = (await response.json()) as {
        items: AdminTestimonial[];
      };
      setItems(payload.items);
    } catch {
      setError("Falha de conexão ao carregar os depoimentos.");
    } finally {
      setLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const response = await fetch("/api/admin/testimonials", {
          cache: "no-store",
        });
        if (!active) return;
        if (response.status === 401) {
          router.replace("/admin/login");
          router.refresh();
          return;
        }
        if (!response.ok) {
          const message = await errorMessage(
            response,
            "Não foi possível carregar os depoimentos.",
          );
          if (active) {
            setError(message);
            setLoading(false);
          }
          return;
        }
        const payload = (await response.json()) as {
          items: AdminTestimonial[];
        };
        if (active) {
          setItems(payload.items);
          setLoading(false);
        }
      } catch {
        if (active) {
          setError("Falha de conexão ao carregar os depoimentos.");
          setLoading(false);
        }
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [router]);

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

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validated = validateTestimonialForm(form);
    if (!("payload" in validated)) {
      setError(validated.error);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        editingId
          ? `/api/admin/testimonials/${encodeURIComponent(editingId)}`
          : "/api/admin/testimonials",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(validated.payload),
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
        editingId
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

  async function remove(item: AdminTestimonial) {
    if (
      !window.confirm(
        `Excluir o depoimento de "${item.clientName}"? Esta ação não pode ser desfeita.`,
      )
    ) {
      return;
    }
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
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={saving || deletingId !== null}
                        onClick={() => edit(item)}
                      >
                        Editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        loading={deletingId === item.id}
                        disabled={saving || deletingId !== null}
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
                disabled={saving}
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
                    className="w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    {RATING_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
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
                  disabled={saving}
                  onClick={startCreating}
                >
                  Cancelar edição
                </Button>
              ) : null}
            </form>
          </Card>
        </aside>
      </div>
    </div>
  );
}
