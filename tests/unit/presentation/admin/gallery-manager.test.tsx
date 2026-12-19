// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { GalleryManager } from "@/presentation/components/admin/gallery-manager";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const publicGallery = {
  id: "album", title: "Festa", type: "PUBLIC_EVENT", status: "DRAFT", isPrivate: false,
  includedPhotos: 0, includedVideos: 0, discountMinQuantity: 0, discountPercent: 0,
  photoPriceCents: 3000, videoPriceCents: 0, coverPhotoId: null, photoCount: 0, videoCount: 0,
};

const publishedPrivateGallery = {
  id: "album", title: "Casamento", type: "PRIVATE", status: "READY", isPrivate: true,
  includedPhotos: 10, includedVideos: 1, discountMinQuantity: 0, discountPercent: 0,
  photoPriceCents: 3000, videoPriceCents: 1000, coverPhotoId: null, photoCount: 3, videoCount: 0,
};

const mediaItems = [
  { photoId: "m1", mediaType: "PHOTO", fileName: "a.jpg", width: 100, height: 100, previewUrl: null, isCover: false, paid: false, includedInPackage: false, reserved: false },
  { photoId: "m2", mediaType: "PHOTO", fileName: "b.jpg", width: 100, height: 100, previewUrl: null, isCover: false, paid: false, includedInPackage: false, reserved: false },
  { photoId: "m3", mediaType: "PHOTO", fileName: "c.jpg", width: 100, height: 100, previewUrl: null, isCover: true, paid: true, includedInPackage: false, reserved: false },
];

it("persiste a capa após criar o álbum, limpa a fila e mantém um único formulário", async () => {
  const gallery = publicGallery;
  const patch = vi.fn();
  const revoke = vi.fn();
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/admin/galleries" && init?.method === "POST") return Response.json(gallery);
    if (url === "/api/admin/galleries") return Response.json({ items: [] });
    if (url.endsWith("/uploads")) return Response.json({ uploads: [{ photoId: "photo", uploadUrl: "/put" }] });
    if (url === "/put") return new Response(null, { status: 200 });
    if (url.endsWith("/derivatives")) return Response.json({ processed: 1, failed: [] });
    if (url.endsWith("/media")) return Response.json({ galleryId: gallery.id, items: [] });
    if (url.endsWith("/album") && init?.method === "PATCH") {
      patch(JSON.parse(String(init.body)));
      return Response.json(gallery);
    }
    throw new Error("Requisição inesperada: " + url);
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("createImageBitmap", async () => ({ width: 100, height: 100, close() {} }));
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL() { return "blob:test"; }
    static revokeObjectURL = revoke;
  });
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<GalleryManager />));
    const select = container.querySelector("select")!;
    await act(async () => {
      select.value = "PUBLIC_EVENT";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { value: [new File(["photo"], "capa.jpg", { type: "image/jpeg" })] });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    await act(async () => container.querySelector<HTMLInputElement>('input[type="radio"]')!.click());
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(patch).toHaveBeenCalledWith({ coverPhotoId: "photo" });
    expect(revoke).toHaveBeenCalledWith("blob:test");
    expect(container.textContent).toContain("Arquivos selecionados (0)");
    expect(container.querySelectorAll("form")).toHaveLength(1);
    const back = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Voltar ao modo criação");
    await act(async () => back!.click());
    expect(container.querySelectorAll("form")).toHaveLength(1);
    expect(container.querySelector("form")?.textContent).toContain("Criar galeria");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

describe("valor do vídeo no álbum público", () => {
  it("exibe o campo e envia videoPriceCents sem cota inclusa", async () => {
    const posted: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/galleries" && init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return Response.json({ ...publicGallery, id: "novo" });
      }
      if (url === "/api/admin/galleries") return Response.json({ items: [] });
      if (url.endsWith("/media")) return Response.json({ galleryId: "novo", items: [] });
      throw new Error("Requisição inesperada: " + url);
    });
    vi.stubGlobal("fetch", fetchMock);
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      await act(async () => root.render(<GalleryManager />));
      const select = container.querySelector("select")!;
      await act(async () => {
        select.value = "PUBLIC_EVENT";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      const videoPrice = container.querySelector<HTMLInputElement>('input[name="video-price"]')!;
      expect(videoPrice).not.toBeNull();
      expect(videoPrice.closest("div")?.textContent).toContain("Valor unitário do vídeo");
      const includedVideos = Array.from(container.querySelectorAll("label")).find(label => label.textContent?.includes("Vídeos inclusos"));
      expect(includedVideos).toBeUndefined();
      await act(async () => setInputValue(videoPrice, "12,50"));
      await act(async () => {
        container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      expect(posted[0]).toMatchObject({
        type: "PUBLIC_EVENT",
        includedVideos: 0,
        includedPhotos: 0,
        videoPriceCents: 1250,
      });
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  });
});

describe("barra superior de mídias do álbum", () => {
  async function mountPublishedGallery() {
    const deleted: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/galleries") return Response.json({ items: [publishedPrivateGallery] });
      if (url.endsWith("/media") && init?.method === "DELETE") {
        deleted.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return Response.json({ galleryId: "album", removedCount: 2 });
      }
      if (url.endsWith("/media")) return Response.json({ galleryId: "album", items: mediaItems });
      throw new Error("Requisição inesperada: " + url);
    });
    vi.stubGlobal("fetch", fetchMock);
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () => root.render(<GalleryManager />));
    const galleryButton = Array.from(container.querySelectorAll("button")).find(button => button.textContent?.includes("Casamento"))!;
    await act(async () => galleryButton.click());
    const heading = Array.from(container.querySelectorAll("h3")).find(element => element.textContent === "Mídias do álbum")!;
    const toolbar = heading.parentElement!;
    const card = toolbar.parentElement!;
    const button = (label: string) => Array.from(toolbar.querySelectorAll("button")).find(element => element.textContent === label);
    const checkboxes = () => Array.from(card.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    return {
      container,
      deleted,
      toolbar,
      card,
      button,
      checkboxes,
      async unmount() {
        await act(async () => root.unmount());
        vi.unstubAllGlobals();
      },
    };
  }

  it("concentra remover, marcar e desmarcar todas no topo da seção", async () => {
    const view = await mountPublishedGallery();
    try {
      expect(view.button("Marcar todas")).toBeDefined();
      expect(view.button("Desmarcar todas")).toBeDefined();
      expect(view.button("Remover selecionadas (0)")).toBeDefined();
      const removal = view.button("Remover selecionadas (0)")!;
      const firstMediaCheckbox = view.checkboxes()[0]!;
      expect(removal.compareDocumentPosition(firstMediaCheckbox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

      await act(async () => view.button("Marcar todas")!.click());
      expect(view.checkboxes().map(box => box.checked)).toEqual([true, true, false]);
      expect(view.checkboxes()[2]!.disabled).toBe(true);
      expect(view.button("Remover selecionadas (2)")!.disabled).toBe(false);

      await act(async () => view.button("Remover selecionadas (2)")!.click());
      expect(view.deleted).toEqual([{ photoIds: ["m1", "m2"] }]);
      expect(view.button("Remover selecionadas (0)")).toBeDefined();

      await act(async () => view.button("Marcar todas")!.click());
      expect(view.checkboxes()[0]!.checked).toBe(true);
      await act(async () => view.button("Desmarcar todas")!.click());
      expect(view.checkboxes().every(box => !box.checked)).toBe(true);
      expect(view.button("Remover selecionadas (0)")!.disabled).toBe(true);
    } finally {
      await view.unmount();
    }
  });

  it("abre o Preview em nova aba apontando para a visão do cliente", async () => {
    const view = await mountPublishedGallery();
    try {
      const preview = Array.from(view.container.querySelectorAll("a")).find(anchor => anchor.textContent === "Preview")!;
      expect(preview).toBeDefined();
      expect(preview.getAttribute("href")).toBe("/galeria/album");
      expect(preview.getAttribute("target")).toBe("_blank");
      expect(preview.getAttribute("rel")).toBe("noopener noreferrer");
    } finally {
      await view.unmount();
    }
  });
});

describe("paginação de mídias do álbum", () => {
  async function mountWithMedia(total: number) {
    const media = Array.from({ length: total }, (_, index) => ({
      photoId: `m${index + 1}`,
      mediaType: "PHOTO",
      fileName: `f${index + 1}.jpg`,
      width: 100,
      height: 100,
      previewUrl: null,
      isCover: index === 0,
      paid: false,
      includedInPackage: false,
      reserved: false,
    }));
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/admin/galleries") return Response.json({ items: [publishedPrivateGallery] });
      if (url.endsWith("/media")) return Response.json({ galleryId: "album", items: media });
      throw new Error("Requisição inesperada: " + url);
    });
    vi.stubGlobal("fetch", fetchMock);
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () => root.render(<GalleryManager />));
    const galleryButton = Array.from(container.querySelectorAll("button")).find(button => button.textContent?.includes("Casamento"))!;
    await act(async () => galleryButton.click());
    const heading = Array.from(container.querySelectorAll("h3")).find(element => element.textContent === "Mídias do álbum")!;
    const card = heading.parentElement!.parentElement!;
    const select = () => card.querySelector<HTMLSelectElement>('select[aria-label="Itens por página"]')!;
    const button = (label: string) =>
      Array.from(card.querySelectorAll("button")).find(element => element.textContent === label)!;
    const checkboxes = () => Array.from(card.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    return {
      container,
      card,
      select,
      button,
      checkboxes,
      async setPageSize(value: string) {
        await act(async () => {
          const element = select();
          element.value = value;
          element.dispatchEvent(new Event("change", { bubbles: true }));
        });
      },
      async unmount() {
        await act(async () => root.unmount());
        vi.unstubAllGlobals();
      },
    };
  }

  it("exibe seletor 10/30/50, navega páginas e reinicia na página 1 ao trocar o tamanho", async () => {
    const view = await mountWithMedia(35);
    try {
      expect(Array.from(view.select().options).map(option => option.value)).toEqual(["10", "30", "50"]);
      expect(view.select().value).toBe("30");
      expect(view.checkboxes()).toHaveLength(30);
      expect(view.card.textContent).toContain("Página 1 de 2 · 35 mídia(s)");
      expect(view.button("Anterior").disabled).toBe(true);
      expect(view.button("Próxima").disabled).toBe(false);

      await act(async () => view.button("Próxima").click());
      expect(view.checkboxes()).toHaveLength(5);
      expect(view.card.textContent).toContain("Página 2 de 2 · 35 mídia(s)");
      expect(view.button("Próxima").disabled).toBe(true);
      expect(view.card.textContent).toContain("f35.jpg");

      await view.setPageSize("10");
      expect(view.checkboxes()).toHaveLength(10);
      expect(view.card.textContent).toContain("Página 1 de 4 · 35 mídia(s)");
      expect(view.button("Anterior").disabled).toBe(true);

      await view.setPageSize("50");
      expect(view.checkboxes()).toHaveLength(35);
      expect(view.card.textContent).toContain("Página 1 de 1 · 35 mídia(s)");
      expect(view.button("Próxima").disabled).toBe(true);
    } finally {
      await view.unmount();
    }
  });

  it("mantém seleção e ações em lote previsíveis entre páginas", async () => {
    const view = await mountWithMedia(35);
    try {
      await view.setPageSize("10");
      await act(async () => view.button("Próxima").click());
      expect(view.card.textContent).toContain("f11.jpg");

      const secondPageBoxes = view.checkboxes();
      await act(async () => secondPageBoxes[0]!.click());
      await act(async () => secondPageBoxes[1]!.click());
      expect(view.button("Remover selecionadas (2)").disabled).toBe(false);

      await act(async () => view.button("Anterior").click());
      expect(view.button("Remover selecionadas (2)").disabled).toBe(false);
      expect(view.checkboxes().every(box => !box.checked)).toBe(true);

      await act(async () => view.button("Próxima").click());
      expect(view.checkboxes()[0]!.checked).toBe(true);
      expect(view.checkboxes()[1]!.checked).toBe(true);

      await act(async () => view.button("Marcar todas").click());
      expect(view.button("Remover selecionadas (35)")).toBeDefined();
      expect(view.checkboxes().every(box => box.checked)).toBe(true);

      await act(async () => view.button("Desmarcar todas").click());
      expect(view.button("Remover selecionadas (0)").disabled).toBe(true);
      expect(view.checkboxes().every(box => !box.checked)).toBe(true);
    } finally {
      await view.unmount();
    }
  });
});
