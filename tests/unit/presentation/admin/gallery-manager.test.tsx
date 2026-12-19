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

function findButton(scope: ParentNode, label: string) {
  return Array.from(scope.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === label,
  );
}

function findButtonContaining(scope: ParentNode, label: string) {
  return Array.from(scope.querySelectorAll("button")).find((button) =>
    button.textContent?.includes(label),
  );
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mountGallery() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<GalleryManager />));
  await flush();
  return {
    container,
    async unmount() {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}

const publicGallery = {
  id: "album",
  title: "Festa",
  type: "PUBLIC_EVENT",
  status: "DRAFT",
  isPrivate: false,
  includedPhotos: 0,
  includedVideos: 0,
  discountMinQuantity: 0,
  discountPercent: 0,
  photoPriceCents: 3000,
  videoPriceCents: 0,
  coverPhotoId: null,
  photoCount: 0,
  videoCount: 0,
};

const publishedPrivateGallery = {
  id: "album",
  title: "Casamento",
  type: "PRIVATE",
  status: "READY",
  isPrivate: true,
  includedPhotos: 10,
  includedVideos: 1,
  discountMinQuantity: 0,
  discountPercent: 0,
  photoPriceCents: 3000,
  videoPriceCents: 1000,
  coverPhotoId: null,
  photoCount: 3,
  videoCount: 0,
};

const mediaItems = [
  { photoId: "m1", mediaType: "PHOTO", fileName: "a.jpg", width: 100, height: 100, previewUrl: null, isCover: false, paid: false, includedInPackage: false, reserved: false },
  { photoId: "m2", mediaType: "PHOTO", fileName: "b.jpg", width: 100, height: 100, previewUrl: null, isCover: false, paid: false, includedInPackage: false, reserved: false },
  { photoId: "m3", mediaType: "PHOTO", fileName: "c.jpg", width: 100, height: 100, previewUrl: null, isCover: true, paid: true, includedInPackage: false, reserved: false },
];

it("persiste a capa após criar o álbum, limpa a fila e mantém um único formulário", async () => {
  const gallery = publicGallery;
  const patch = vi.fn();
  const derivativeBodies: Array<Record<string, unknown>> = [];
  const postBodies: Array<Record<string, unknown>> = [];
  const revoke = vi.fn();
  let created = false;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/admin/galleries" && init?.method === "POST") {
      postBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      created = true;
      return Response.json(gallery);
    }
    if (url === "/api/admin/galleries") {
      return Response.json({ items: created ? [gallery] : [] });
    }
    if (url.endsWith("/uploads")) return Response.json({ uploads: [{ photoId: "photo", uploadUrl: "/put" }] });
    if (url === "/put") return new Response(null, { status: 200 });
    if (url.endsWith("/derivatives")) {
      derivativeBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return Response.json({ processed: 1, skipped: 0, failed: [] });
    }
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
  const view = await mountGallery();
  try {
    expect(view.container.querySelector("#gallery-config-form")).toBeNull();
    await act(async () => findButton(view.container, "+ Nova galeria")!.click());
    const watermark = view.container.querySelector<HTMLInputElement>('input[name="watermark-text"]')!;
    expect(watermark).not.toBeNull();
    await act(async () => setInputValue(watermark, "Estúdio MO"));
    const select = view.container.querySelector("select")!;
    await act(async () => {
      select.value = "PUBLIC_EVENT";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const input = view.container.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { value: [new File(["photo"], "capa.jpg", { type: "image/jpeg" })] });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    await act(async () => view.container.querySelector<HTMLInputElement>('input[type="radio"]')!.click());
    await act(async () => {
      view.container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(postBodies).toHaveLength(0);
    const dialog = view.container.querySelector('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("Tem certeza");
    await act(async () => findButton(dialog, "Confirmar")!.click());
    await flush();
    await flush();

    expect(postBodies).toHaveLength(1);
    expect(derivativeBodies[0]).toMatchObject({
      galleryId: "album",
      photoIds: ["photo"],
      watermarkText: "Estúdio MO",
    });
    expect(patch).toHaveBeenCalledWith({ coverPhotoId: "photo" });
    expect(revoke).toHaveBeenCalledWith("blob:test");
    expect(view.container.textContent).toContain("Fila de envio (0)");
    expect(view.container.querySelectorAll("form")).toHaveLength(1);
    expect(findButton(view.container, "Publicar alterações")).toBeDefined();

    const back = findButton(view.container, "Voltar para criação");
    await act(async () => back!.click());
    expect(view.container.querySelectorAll("form")).toHaveLength(1);
    expect(view.container.querySelector("form")?.textContent).toContain("Nova galeria");
    expect(view.container.querySelector<HTMLInputElement>('input[name="gallery-title"]')?.value).toBe("");
  } finally {
    await view.unmount();
  }
});

describe("valor do vídeo no álbum público", () => {
  it("exibe o campo e envia videoPriceCents sem cota inclusa após confirmação", async () => {
    const posted: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/galleries" && init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return Response.json({ ...publicGallery, id: "novo", title: "Festa" });
      }
      if (url === "/api/admin/galleries") return Response.json({ items: [] });
      if (url.endsWith("/media")) return Response.json({ galleryId: "novo", items: [] });
      throw new Error("Requisição inesperada: " + url);
    });
    vi.stubGlobal("fetch", fetchMock);
    const view = await mountGallery();
    try {
      await act(async () => findButton(view.container, "+ Nova galeria")!.click());
      const title = view.container.querySelector<HTMLInputElement>('input[name="gallery-title"]')!;
      await act(async () => setInputValue(title, "Festa"));
      const select = view.container.querySelector("select")!;
      await act(async () => {
        select.value = "PUBLIC_EVENT";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      const videoPrice = view.container.querySelector<HTMLInputElement>('input[name="video-price"]')!;
      expect(videoPrice).not.toBeNull();
      expect(videoPrice.closest("div")?.textContent).toContain("Valor unitário do vídeo");
      const includedVideos = Array.from(view.container.querySelectorAll("label")).find(label => label.textContent?.includes("Vídeos inclusos"));
      expect(includedVideos).toBeUndefined();
      await act(async () => setInputValue(videoPrice, "12,50"));
      await act(async () => {
        view.container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      expect(posted).toHaveLength(0);
      const dialog = view.container.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain("Festa");
      await act(async () => findButton(dialog, "Confirmar")!.click());
      await flush();
      expect(posted[0]).toMatchObject({
        title: "Festa",
        type: "PUBLIC_EVENT",
        includedVideos: 0,
        includedPhotos: 0,
        videoPriceCents: 1250,
      });
      expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      await view.unmount();
    }
  });
});

describe("seleção manual de álbum e modo de edição", () => {
  it("seleciona o card apenas para resumo e só entra em edição pelo botão Editar", async () => {
    const festa = { ...publicGallery, id: "festa" };
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/admin/galleries") {
        return Response.json({ items: [publishedPrivateGallery, festa] });
      }
      if (url.endsWith("/media")) {
        const galleryId = url.includes("festa") ? "festa" : "album";
        return Response.json({ galleryId, items: [] });
      }
      throw new Error("Requisição inesperada: " + url);
    });
    vi.stubGlobal("fetch", fetchMock);
    const view = await mountGallery();
    try {
      expect(view.container.textContent).toContain("Galeria selecionada");
      expect(view.container.querySelector("h3")?.textContent).toBe("Casamento");
      expect(view.container.querySelector("#gallery-config-form")).toBeNull();
      expect(findButton(view.container, "Editar")).toBeDefined();

      await act(async () => findButtonContaining(view.container, "Festa")!.click());
      expect(view.container.querySelector("h3")?.textContent).toBe("Festa");
      expect(view.container.textContent).toContain("Evento público");
      expect(view.container.querySelector("#gallery-config-form")).toBeNull();
      expect(findButton(view.container, "Editar")).toBeDefined();

      await act(async () => findButton(view.container, "Editar")!.click());
      expect(view.container.querySelector("#gallery-config-form")).not.toBeNull();
      expect(view.container.querySelector("form h3")?.textContent).toBe("Editar álbum");
      expect(view.container.querySelector<HTMLInputElement>('input[name="gallery-title"]')?.value).toBe("Festa");
      expect(findButton(view.container, "Publicar alterações")).toBeDefined();
      expect(findButton(view.container, "Voltar para criação")).toBeDefined();

      await act(async () => findButtonContaining(view.container, "Casamento")!.click());
      expect(view.container.querySelector("h3")?.textContent).toBe("Casamento");
      expect(view.container.querySelector("#gallery-config-form")).toBeNull();
      expect(findButton(view.container, "Editar")).toBeDefined();

      await act(async () => findButton(view.container, "Editar")!.click());
      expect(view.container.querySelector<HTMLInputElement>('input[name="gallery-title"]')?.value).toBe("Casamento");
      await act(async () => findButton(view.container, "Voltar para criação")!.click());
      expect(view.container.querySelector("form h3")?.textContent).toBe("Nova galeria");
      expect(findButton(view.container, "+ Nova galeria")).toBeDefined();
    } finally {
      await view.unmount();
    }
  });
});

describe("exclusão segura de álbum", () => {
  it.each([publishedPrivateGallery, publicGallery])("exige confirmação para excluir álbum $type e remove o card selecionado", async (album) => {
    const ensaio = { ...publishedPrivateGallery, id: "ensaio", title: "Ensaio" };
    const deletes: Array<{ url: string; method?: string }> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/galleries") {
        return Response.json({ items: [album, ensaio] });
      }
      if (url === "/api/admin/galleries/album" && init?.method === "DELETE") {
        deletes.push({ url, method: init.method });
        return Response.json({ id: "album", title: album.title, removedPhotoCount: 0 });
      }
      if (url.endsWith("/media")) {
        const galleryId = url.includes("ensaio") ? "ensaio" : "album";
        return Response.json({ galleryId, items: [] });
      }
      throw new Error("Requisição inesperada: " + url);
    });
    vi.stubGlobal("fetch", fetchMock);
    const view = await mountGallery();
    try {
      await act(async () => findButton(view.container, "Excluir álbum")!.click());
      let dialog = view.container.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain("Tem certeza");
      expect(dialog.textContent).toContain(album.title);
      expect(deletes).toHaveLength(0);

      await act(async () => findButton(dialog, "Cancelar")!.click());
      expect(view.container.querySelector('[role="dialog"]')).toBeNull();
      expect(deletes).toHaveLength(0);
      expect(view.container.textContent).toContain(album.title);

      await act(async () => findButton(view.container, "Excluir álbum")!.click());
      dialog = view.container.querySelector('[role="dialog"]')!;
      await act(async () => findButton(dialog, "Confirmar")!.click());
      await flush();

      expect(deletes).toEqual([{ url: "/api/admin/galleries/album", method: "DELETE" }]);
      const albumCards = Array.from(view.container.querySelectorAll("button[aria-pressed]"));
      expect(albumCards).toHaveLength(1);
      expect(albumCards[0]?.textContent).toContain("Ensaio");
      expect(view.container.querySelector("h3")?.textContent).toBe("Ensaio");
      expect(view.container.textContent).toContain(`Álbum "${album.title}" excluído.`);
    } finally {
      await view.unmount();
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
    const view = await mountGallery();
    const button = (label: string) => findButton(view.container, label);
    const checkboxes = () => Array.from(view.container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    return {
      container: view.container,
      deleted,
      button,
      checkboxes,
      unmount: view.unmount,
    };
  }

  it("concentra remover, marcar e desmarcar todas no topo da seção com modal de confirmação", async () => {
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
      const dialog = view.container.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain("Tem certeza");
      expect(view.deleted).toHaveLength(0);
      await act(async () => findButton(dialog, "Confirmar")!.click());
      await flush();
      await flush();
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

  it("abre o Pré-visualizar em nova aba apontando para a visão do cliente", async () => {
    const view = await mountPublishedGallery();
    try {
      const preview = Array.from(view.container.querySelectorAll("a")).find(anchor => anchor.textContent === "Pré-visualizar")!;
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
    const view = await mountGallery();
    const { container } = view;
    return {
      container,
      select: () => container.querySelector<HTMLSelectElement>('select[aria-label="Itens por página"]')!,
      button: (label: string) => findButton(container, label)!,
      checkboxes: () => Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')),
      async setPageSize(value: string) {
        await act(async () => {
          const element = container.querySelector<HTMLSelectElement>('select[aria-label="Itens por página"]')!;
          element.value = value;
          element.dispatchEvent(new Event("change", { bubbles: true }));
        });
      },
      unmount: view.unmount,
    };
  }

  it("exibe seletor 10/30/50, navega páginas e reinicia na página 1 ao trocar o tamanho", async () => {
    const view = await mountWithMedia(35);
    try {
      expect(Array.from(view.select().options).map(option => option.value)).toEqual(["10", "30", "50"]);
      expect(view.select().value).toBe("30");
      expect(view.checkboxes()).toHaveLength(30);
      expect(view.container.textContent).toContain("Página 1 de 2 · 35 mídia(s)");
      expect(view.button("Anterior").disabled).toBe(true);
      expect(view.button("Próxima").disabled).toBe(false);

      await act(async () => view.button("Próxima").click());
      expect(view.checkboxes()).toHaveLength(5);
      expect(view.container.textContent).toContain("Página 2 de 2 · 35 mídia(s)");
      expect(view.button("Próxima").disabled).toBe(true);
      expect(view.container.textContent).toContain("f35.jpg");

      await view.setPageSize("10");
      expect(view.checkboxes()).toHaveLength(10);
      expect(view.container.textContent).toContain("Página 1 de 4 · 35 mídia(s)");
      expect(view.button("Anterior").disabled).toBe(true);

      await view.setPageSize("50");
      expect(view.checkboxes()).toHaveLength(35);
      expect(view.container.textContent).toContain("Página 1 de 1 · 35 mídia(s)");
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
      expect(view.container.textContent).toContain("f11.jpg");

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
