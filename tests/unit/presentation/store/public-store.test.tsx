// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicStore } from "@/presentation/components/store/public-store";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("separação entre listagem pública e álbuns privados", () => {
  let container: HTMLDivElement;
  let root: Root;
  const fetchAlbums = vi.fn(async () => Response.json({ items: [], hasPublishedPrivateAlbums: true }));

  beforeEach(async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    fetchAlbums.mockClear();
    vi.stubGlobal("fetch", fetchAlbums);
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();

    await act(async () => root.render(<PublicStore />));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("não mistura álbuns privados nem card de PIN na vitrine pública", async () => {
    expect(container.textContent).not.toContain("Álbum privado");
    expect(container.textContent).not.toContain("Acessar com PIN");
    expect(container.textContent).toContain("Nenhum álbum público está disponível no momento.");
    expect(container.querySelector('input[name="eventName"], input[name="pin"]')).toBeNull();
    expect(container.querySelectorAll("img, video")).toHaveLength(0);
    expect(fetchAlbums).toHaveBeenCalledExactlyOnceWith("/api/store/galleries", expect.anything());
  });

  it("reúne título, busca e carrinho no cabeçalho da listagem", async () => {
    const header = container.querySelector("header")!;
    expect(header.querySelector("h1")?.textContent).toBe("Álbuns de eventos");
    expect(header.querySelector('input[type="search"]')?.getAttribute("aria-label")).toBe("Buscar pelo nome do evento");
    const cart = header.querySelector("button")!;
    expect(cart.textContent).toBe("Carrinho (0)");
    expect(header.textContent).not.toContain("Veja as prévias dos eventos públicos.");
    await act(async () => cart.click());
    expect(container.querySelector("dialog")?.textContent).toContain("Seu carrinho");
  });
});

describe("paginação de fotos do álbum público", () => {
  it.each([undefined, "pub-1"])("pagina e mantém o carrinho com álbum inicial %s", async (initialAlbumId) => {
    const photos = Array.from({ length: 35 }, (_, index) => ({
      photoId: `photo-${index + 1}`,
      mediaType: "PHOTO",
      fileName: `foto-${index + 1}.jpg`,
      width: 100,
      height: 100,
      displayOrder: index,
      previewUrl: index === 1 ? null : "https://r2.example/preview.jpg",
      previewExpiresAt: null,
    }));
    const fetchMock = vi.fn(async (input: string) => {
      const url = String(input);
      if (url === "/api/store/galleries") {
        return Response.json({
          items: [
            {
              galleryId: "pub-1",
              title: "Festa pública",
              status: "READY",
              extraPhotoUnitPriceCents: 3000,
              photoPriceCents: 3000,
              discountMinQuantity: 0,
              discountPercent: 0,
              createdAt: "2026-01-01T00:00:00.000Z",
              coverPreviewUrl: null,
              coverPreviewExpiresAt: null,
            },
          ],
        });
      }
      if (url.startsWith("/api/store/photos?")) {
        const cursor = new URL(url, "https://example.com").searchParams.get("cursor");
        return Response.json({
          galleryId: "pub-1",
          galleryTitle: "Festa pública",
          items: cursor ? photos.slice(30) : photos.slice(0, 30),
          nextCursor: cursor ? null : "photo-30",
        });
      }
      throw new Error("Requisição inesperada: " + url);
    });
    vi.stubGlobal("fetch", fetchMock);

    const localContainer = document.createElement("div");
    document.body.appendChild(localContainer);
    const localRoot = createRoot(localContainer);
    try {
      await act(async () => localRoot.render(<PublicStore initialAlbumId={initialAlbumId} />));
      if (!initialAlbumId) {
        const openButton = Array.from(localContainer.querySelectorAll("button")).find(
          button => button.textContent === "Abrir álbum",
        )!;
        await act(async () => openButton.click());
      }
      expect(fetchMock).toHaveBeenCalledWith("/api/store/photos?galleryId=pub-1&limit=100", expect.anything());
      expect(fetchMock).toHaveBeenCalledWith("/api/store/photos?galleryId=pub-1&limit=100&cursor=photo-30", expect.anything());

      const select = () =>
        localContainer.querySelector<HTMLSelectElement>('select[aria-label="Itens por página"]')!;
      const setPageSize = async (value: string) => {
        await act(async () => {
          const element = select();
          element.value = value;
          element.dispatchEvent(new Event("change", { bubbles: true }));
        });
      };
      const button = (label: string) =>
        Array.from(localContainer.querySelectorAll("button")).find(
          element => element.textContent === label,
        )!;
      const articles = () => localContainer.querySelectorAll("article");
      const header = localContainer.querySelector("header")!;

      expect(header.querySelector("h1")?.textContent).toBe("Festa pública");
      expect(header.querySelector("p")?.textContent).toMatch(/^35 fotos · R\$\s30,00 por foto$/);
      expect(header.querySelector('input[type="search"]')).toBeNull();
      expect(Array.from(select().options).map(option => option.value)).toEqual(["10", "30", "50"]);
      expect(select().value).toBe("30");
      expect(articles()).toHaveLength(30);
      expect(localContainer.textContent).toContain("Página 1 de 2 · 35 foto(s)");
      const thumbnail = articles()[0]!.querySelector("img")!;
      expect(thumbnail.getAttribute("src")).toBe(photos[0]!.previewUrl);
      await act(async () => articles()[0]!.querySelector("button")!.click());
      const lightbox = localContainer.querySelector('[aria-label="Visualização ampliada da fotografia"]');
      expect(lightbox?.querySelector("img")?.getAttribute("src")).toBe(thumbnail.getAttribute("src"));
      await act(async () => lightbox?.querySelector<HTMLButtonElement>('[aria-label="Fechar visualização"]')?.click());
      const unprocessed = articles()[1]!.querySelector("button");
      expect(unprocessed).toMatchObject({ disabled: true, textContent: "Indisponível" });
      await act(async () => unprocessed!.click());
      expect(localContainer.textContent).toContain("Nenhuma foto selecionada");

      await act(async () => button("Próxima").click());
      expect(articles()).toHaveLength(5);
      expect(localContainer.textContent).toContain("Página 2 de 2 · 35 foto(s)");
      const addOnPage2 = Array.from(articles()[0]!.querySelectorAll("button")).find(
        element => element.textContent === "Adicionar",
      )!;
      await act(async () => addOnPage2.click());
      expect(localContainer.textContent).toContain("1 foto selecionada");

      await setPageSize("10");
      expect(articles()).toHaveLength(10);
      expect(localContainer.textContent).toContain("Página 1 de 4 · 35 foto(s)");
      expect(localContainer.textContent).toContain("1 foto selecionada");

      const addOnPage1 = Array.from(articles()[0]!.querySelectorAll("button")).find(
        element => element.textContent === "Adicionar",
      )!;
      await act(async () => addOnPage1.click());
      expect(localContainer.textContent).toContain("2 fotos selecionadas");

      await setPageSize("50");
      expect(articles()).toHaveLength(35);
      expect(localContainer.textContent).toContain("Página 1 de 1 · 35 foto(s)");
      expect(button("Próxima").disabled).toBe(true);
      expect(localContainer.textContent).toContain("2 fotos selecionadas");
      expect(header.textContent).toContain("Carrinho (2)");
      await act(async () => button("← Todos os álbuns").click());
      expect(header.querySelector("h1")?.textContent).toBe("Álbuns de eventos");
      expect(header.querySelector('input[type="search"]')).not.toBeNull();
      expect(header.textContent).toContain("Carrinho (2)");
    } finally {
      await act(async () => localRoot.unmount());
      localContainer.remove();
      vi.unstubAllGlobals();
    }
  });
});
