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
