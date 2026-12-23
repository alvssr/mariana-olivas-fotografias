// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AdminPortfolioCollection,
  AdminPortfolioItem,
} from "@/application/dtos/content";
import { PortfolioManager } from "@/presentation/components/admin/content/portfolio-manager";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const createdAt = "2026-01-01T00:00:00.000Z";

function anItem(overrides: Partial<AdminPortfolioItem> = {}): AdminPortfolioItem {
  return {
    id: "item-1",
    title: "Ensaio",
    category: "Casamentos",
    imageUrl: "/api/media/portfolio/a.jpg",
    images: ["/api/media/portfolio/a.jpg"],
    collectionId: "col-1",
    description: "",
    featured: false,
    published: true,
    sortOrder: 0,
    createdAt,
    ...overrides,
  };
}

function aCollection(
  overrides: Partial<AdminPortfolioCollection> = {},
): AdminPortfolioCollection {
  return {
    id: "col-1",
    name: "Casamentos",
    description: "Cerimônias íntimas",
    coverImageUrl: null,
    sortOrder: 0,
    published: true,
    createdAt,
    ...overrides,
  };
}

function findButton(scope: ParentNode, label: string) {
  return Array.from(scope.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === label,
  );
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mountPortfolio() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<PortfolioManager />));
  await flush();
  return {
    container,
    async unmount() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  router.replace.mockClear();
  router.refresh.mockClear();
});

describe("PortfolioManager", () => {
  it("cria coleção após confirmação, envia capa e remove capa com diálogo", async () => {
    const items = [anItem()];
    let collections = [aCollection()];
    const collectionBodies: Array<Record<string, unknown>> = [];
    const uploadBodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/portfolio") {
        return Response.json({ items });
      }
      if (url === "/api/admin/portfolio/collections") {
        if (init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          collectionBodies.push(body);
          const created = aCollection({
            id: "col-2",
            name: String(body.name),
            coverImageUrl: null,
          });
          collections = [...collections, created];
          return Response.json(created);
        }
        return Response.json({ items: collections });
      }
      if (url === "/api/admin/content/uploads" && init?.method === "POST") {
        uploadBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return Response.json({
          uploads: [
            {
              uploadUrl: "https://uploads.test/cover",
              publicUrl: "/api/media/portfolio/cover.jpg",
            },
          ],
        });
      }
      if (url === "https://uploads.test/cover") return new Response();
      throw new Error(`Requisição inesperada: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const view = await mountPortfolio();
    try {
      expect(view.container.textContent).toContain("Ensaio");
      expect(view.container.textContent).toContain("Casamentos");

      await act(async () => findButton(view.container, "Nova coleção")!.click());
      expect(view.container.querySelector("aside h2")?.textContent).toBe(
        "Nova coleção",
      );
      const nameInput = view.container.querySelector<HTMLInputElement>(
        'input[name="collection-name"]',
      )!;
      await act(async () => setInputValue(nameInput, "Gastronomia"));
      await act(async () => {
        view.container
          .querySelector("aside form")!
          .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      expect(collectionBodies).toHaveLength(0);
      const saveDialog = view.container.querySelector('[role="dialog"]')!;
      expect(saveDialog.textContent).toContain("Salvar coleção do portfólio?");
      await act(async () => findButton(saveDialog, "Confirmar")!.click());
      await flush();
      await flush();
      expect(collectionBodies[0]).toMatchObject({
        name: "Gastronomia",
        coverImageUrl: null,
      });
      expect(view.container.textContent).toContain('Coleção "Gastronomia" criada.');

      const gastronomiaCard = Array.from(view.container.querySelectorAll("li")).find(
        (item) => item.textContent?.includes("Gastronomia"),
      )!;
      await act(async () => findButton(gastronomiaCard, "Editar")!.click());
      expect(view.container.querySelector("aside h2")?.textContent).toBe(
        "Editar coleção",
      );
      const coverInput = view.container.querySelector<HTMLInputElement>(
        'input[name="collection-cover"]',
      )!;
      Object.defineProperty(coverInput, "files", {
        configurable: true,
        value: [new File(["cover"], "capa.jpg", { type: "image/jpeg" })],
      });
      await act(async () => coverInput.dispatchEvent(new Event("change", { bubbles: true })));
      await flush();
      await flush();
      expect(uploadBodies[0]).toMatchObject({ scope: "collection" });
      expect(
        view.container.querySelector<HTMLImageElement>('img[alt="Capa da coleção"]')
          ?.getAttribute("src"),
      ).toBe("/api/media/portfolio/cover.jpg");

      await act(async () => findButton(view.container, "Remover capa")!.click());
      const coverDialog = view.container.querySelector('[role="dialog"]')!;
      expect(coverDialog.textContent).toContain("Remover capa da coleção?");
      await act(async () => findButton(coverDialog, "Confirmar")!.click());
      await flush();
      expect(view.container.textContent).toContain("Sem capa definida.");
    } finally {
      await view.unmount();
    }
  });

  it("envia imagens do ensaio, cria item confirmado e exclui item com diálogo", async () => {
    let items: AdminPortfolioItem[] = [];
    const collections = [aCollection()];
    const postBodies: Array<Record<string, unknown>> = [];
    const deletes: string[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/portfolio") {
        if (init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          postBodies.push(body);
          const created = anItem({
            id: "item-new",
            title: String(body.title),
            category: String(body.category),
            imageUrl: "/api/media/portfolio/new.jpg",
            images: ["/api/media/portfolio/new.jpg"],
            collectionId: null,
          });
          items = [created];
          return Response.json(created);
        }
        return Response.json({ items });
      }
      if (url === "/api/admin/portfolio/collections") {
        return Response.json({ items: collections });
      }
      if (url === "/api/admin/content/uploads" && init?.method === "POST") {
        return Response.json({
          uploads: [
            {
              uploadUrl: "https://uploads.test/photo",
              publicUrl: "/api/media/portfolio/new.jpg",
            },
          ],
        });
      }
      if (url === "https://uploads.test/photo") return new Response();
      if (url === "/api/admin/portfolio/item-new" && init?.method === "DELETE") {
        deletes.push(url);
        items = [];
        return Response.json({ id: "item-new" });
      }
      throw new Error(`Requisição inesperada: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const view = await mountPortfolio();
    try {
      const fileInput = view.container.querySelector<HTMLInputElement>(
        'input[name="portfolio-images"]',
      )!;
      Object.defineProperty(fileInput, "files", {
        configurable: true,
        value: [new File(["photo"], "ensaio.jpg", { type: "image/jpeg" })],
      });
      await act(async () => fileInput.dispatchEvent(new Event("change", { bubbles: true })));
      await flush();
      await flush();
      expect(view.container.textContent).toContain(
        "1 imagem(ns) enviada(s) para o ensaio.",
      );
      expect(view.container.querySelector<HTMLImageElement>('img[alt="Imagem 1 de ensaio"]')).not.toBeNull();

      await act(async () => setInputValue(
        view.container.querySelector<HTMLInputElement>('input[name="portfolio-title"]')!,
        "Editorial Praia",
      ));
      await act(async () => setInputValue(
        view.container.querySelector<HTMLInputElement>('input[name="portfolio-category"]')!,
        "Praia",
      ));
      await act(async () => {
        view.container
          .querySelector("aside form")!
          .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      const saveDialog = view.container.querySelector('[role="dialog"]')!;
      expect(saveDialog.textContent).toContain("Salvar item do portfólio?");
      await act(async () => findButton(saveDialog, "Confirmar")!.click());
      await flush();
      await flush();
      expect(postBodies[0]).toMatchObject({
        title: "Editorial Praia",
        category: "Praia",
        images: ["/api/media/portfolio/new.jpg"],
        imageUrl: "/api/media/portfolio/new.jpg",
        collectionId: null,
      });
      expect(view.container.textContent).toContain('Item "Editorial Praia" criado no portfólio.');

      await act(async () => findButton(view.container, "Excluir")!.click());
      const deleteDialog = view.container.querySelector('[role="dialog"]')!;
      expect(deleteDialog.textContent).toContain("Excluir item do portfólio?");
      await act(async () => findButton(deleteDialog, "Confirmar")!.click());
      await flush();
      await flush();
      expect(deletes).toEqual(["/api/admin/portfolio/item-new"]);
      expect(view.container.textContent).toContain('Item "Editorial Praia" excluído.');
    } finally {
      await view.unmount();
    }
  });
});
