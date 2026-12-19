"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { AdminPortfolioItem } from "@/application/dtos/content";
import { Alert } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import {
  emptyPortfolioForm,
  portfolioFormFromItem,
  validatePortfolioForm,
  type PortfolioFormState,
} from "./content-manager-helpers";

async function errorMessage(response: Response, fallback: string) {
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
  } | null;
  return payload?.message ?? fallback;
}

export function PortfolioManager() {
  const router = useRouter();
  const [items, setItems] = useState<AdminPortfolioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PortfolioFormState>(emptyPortfolioForm);

  const handleUnauthorized = useCallback(() => {
    router.replace("/admin/login");
    router.refresh();
  }, [router]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/portfolio", {
        cache: "no-store",
      });
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(response, "Não foi possível carregar o portfólio."),
        );
        return;
      }
      const payload = (await response.json()) as {
        items: AdminPortfolioItem[];
      };
      setItems(payload.items);
    } catch {
      setError("Falha de conexão ao carregar o portfólio.");
    } finally {
      setLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const response = await fetch("/api/admin/portfolio", {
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
            "Não foi possível carregar o portfólio.",
          );
          if (active) {
            setError(message);
            setLoading(false);
          }
          return;
        }
        const payload = (await response.json()) as {
          items: AdminPortfolioItem[];
        };
        if (active) {
          setItems(payload.items);
          setLoading(false);
        }
      } catch {
        if (active) {
          setError("Falha de conexão ao carregar o portfólio.");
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
    setForm(emptyPortfolioForm);
    setError(null);
  }

  function edit(item: AdminPortfolioItem) {
    setEditingId(item.id);
    setForm(portfolioFormFromItem(item));
    setError(null);
    setNotice(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validated = validatePortfolioForm(form);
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
          ? `/api/admin/portfolio/${encodeURIComponent(editingId)}`
          : "/api/admin/portfolio",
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
        setError(await errorMessage(response, "Não foi possível salvar o item."));
        return;
      }
      const saved = (await response.json()) as AdminPortfolioItem;
      setNotice(
        editingId
          ? `Item "${saved.title}" atualizado.`
          : `Item "${saved.title}" criado no portfólio.`,
      );
      setEditingId(null);
      setForm(emptyPortfolioForm);
      await loadItems();
    } catch {
      setError("Falha de conexão ao salvar o item do portfólio.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: AdminPortfolioItem) {
    if (
      !window.confirm(
        `Excluir "${item.title}" do portfólio? Esta ação não pode ser desfeita.`,
      )
    ) {
      return;
    }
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
      if (editingId === item.id) startCreating();
      setNotice(`Item "${item.title}" excluído.`);
      await loadItems();
    } catch {
      setError("Falha de conexão ao excluir o item do portfólio.");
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
                  Itens do portfólio
                </h2>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Curadoria da vitrine pública por categoria.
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
                {editingId ? "Editar item" : "Novo item"}
              </h2>
              <p className="mt-1 font-body text-body-sm text-on-surface-muted">
                {editingId
                  ? "Altere os campos e salve para atualizar a vitrine."
                  : "Preencha os campos para publicar um novo ensaio."}
              </p>
            </header>

            <form className="flex flex-col gap-gutter-md" onSubmit={save}>
              <fieldset
                disabled={saving}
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
                <Input
                  label="URL da imagem"
                  name="portfolio-image-url"
                  type="url"
                  value={form.imageUrl}
                  onChange={(event) =>
                    setForm({ ...form, imageUrl: event.target.value })
                  }
                  placeholder="https://cdn.exemplo.com/ensaio.jpg"
                  hint="Informe uma URL pública (http/https) da imagem do ensaio."
                  required
                />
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
                        setForm({ ...form, published: event.target.checked })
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
