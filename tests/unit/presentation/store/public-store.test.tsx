// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicStore } from "@/presentation/components/store/public-store";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("card de álbum privado na vitrine", () => {
  let container: HTMLDivElement;
  let root: Root;
  const coverUrl = "https://r2.test/preview-capa.jpg";
  const fetchAlbums = vi.fn(async () => Response.json({
    items: [
      {
        galleryId: "album-com-capa",
        isPrivate: true,
        title: "Ensaio ao entardecer",
        coverUrl,
      },
      {
        galleryId: "album-sem-capa",
        isPrivate: true,
        title: "Ensaio no estúdio",
        coverUrl: null,
      },
    ],
  }));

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

  it("mostra o título real, a capa desfocada e apenas o acesso por PIN", async () => {
    const card = container.querySelector("article")!;
    const cover = card.querySelector("img")!;
    expect(card.querySelector("h2")?.textContent).toBe("Ensaio ao entardecer");
    expect(card.textContent).toContain("Álbum privado");
    expect(cover.getAttribute("src")).toBe(coverUrl);
    expect(Array.from(cover.classList)).toEqual(expect.arrayContaining(["blur-md", "scale-105"]));
    expect(cover.parentElement?.classList.contains("overflow-hidden")).toBe(true);
    expect(cover.nextElementSibling?.classList.contains("bg-on-surface/15")).toBe(true);
    expect(container.querySelectorAll("img, video")).toHaveLength(1);
    expect(card.querySelector("a")).toBeNull();

    const access = card.querySelector("button")!;
    expect(access.textContent).toBe("Acessar com PIN");
    await act(async () => access.click());
    expect(container.querySelector('dialog input[name="pin"]')).not.toBeNull();
    expect(container.querySelector('dialog input[name="eventName"]')).toBeNull();
    expect(fetchAlbums).toHaveBeenCalledExactlyOnceWith("/api/store/galleries", expect.anything());
  });

  it("mantém título e acesso por PIN no card sem capa", () => {
    const card = container.querySelectorAll("article")[1]!;
    expect(card.querySelector("h2")?.textContent).toBe("Ensaio no estúdio");
    expect(card.textContent).toContain("Capa indisponível");
    expect(card.querySelector("img")).toBeNull();
    expect(card.querySelector("button")?.textContent).toBe("Acessar com PIN");
  });
});

describe("paginação de fotos do álbum público", () => {
  it("pagina em 10, 30 e 50 por página, reinicia ao trocar tamanho e mantém o carrinho", async () => {
    const photos = Array.from({ length: 35 }, (_, index) => ({
      photoId: `photo-${index + 1}`,
      mediaType: "PHOTO",
      fileName: `foto-${index + 1}.jpg`,
      width: 100,
      height: 100,
      displayOrder: index,
      previewUrl: null,
      previewExpiresAt: null,
    }));
    const fetchMock = vi.fn(async (input: string) => {
      const url = String(input);
      if (url === "/api/store/galleries") {
        return Response.json({
          items: [
            {
              isPrivate: false,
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
        return Response.json({
          galleryId: "pub-1",
          galleryTitle: "Festa pública",
          items: photos,
          nextCursor: null,
        });
      }
      throw new Error("Requisição inesperada: " + url);
    });
    vi.stubGlobal("fetch", fetchMock);

    const localContainer = document.createElement("div");
    document.body.appendChild(localContainer);
    const localRoot = createRoot(localContainer);
    try {
      await act(async () => localRoot.render(<PublicStore />));
      const openButton = Array.from(localContainer.querySelectorAll("button")).find(
        button => button.textContent === "Abrir álbum",
      )!;
      await act(async () => openButton.click());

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

      expect(Array.from(select().options).map(option => option.value)).toEqual(["10", "30", "50"]);
      expect(select().value).toBe("30");
      expect(articles()).toHaveLength(30);
      expect(localContainer.textContent).toContain("Página 1 de 2 · 35 foto(s)");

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
    } finally {
      await act(async () => localRoot.unmount());
      localContainer.remove();
      vi.unstubAllGlobals();
    }
  });
});
