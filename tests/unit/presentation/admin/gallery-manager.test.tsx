// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { MAX_PHOTO_UPLOAD_BYTES } from "@/application/shared/photo-upload-limits";
import { GalleryManager } from "@/presentation/components/admin/gallery/gallery-manager";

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
    const createdPin = view.container.querySelector<HTMLInputElement>('input[name="gallery-pin"]')!;
    expect(createdPin.readOnly).toBe(false);
    expect(createdPin.value).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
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
    expect(derivativeBodies[0]).toEqual({
      galleryId: "album",
      photoIds: ["photo"],
    });
    expect(patch).toHaveBeenCalledWith({ coverPhotoId: "photo" });
    expect(revoke).toHaveBeenCalledWith("blob:test");
    expect(view.container.textContent).toContain("Fila de envio (0)");
    expect(view.container.querySelectorAll("form")).toHaveLength(1);
    expect(findButton(view.container, "Publicar galeria")).toBeDefined();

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
      expect(findButton(view.container, "Publicar galeria")).toBeDefined();
      expect(findButton(view.container, "Voltar para criação")).toBeDefined();

      await act(async () => findButtonContaining(view.container, "Casamento")!.click());
      expect(view.container.querySelector("h3")?.textContent).toBe("Casamento");
      expect(view.container.querySelector("#gallery-config-form")).toBeNull();
      expect(findButton(view.container, "Editar")).toBeDefined();

      await act(async () => findButton(view.container, "Editar")!.click());
      expect(view.container.querySelector<HTMLInputElement>('input[name="gallery-title"]')?.value).toBe("Casamento");
      const pinInput = view.container.querySelector<HTMLInputElement>('input[name="gallery-pin"]')!;
      expect(pinInput.readOnly).toBe(false);
      expect(pinInput.value).toBe("");
      expect(pinInput.closest("div")?.textContent).toContain(
        "Deixe em branco para manter o PIN atual",
      );
      await act(async () => findButton(view.container, "Regenerar PIN")!.click());
      expect(pinInput.value).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
      const originalPin = pinInput.value;
      await act(async () => findButton(view.container, "Regenerar PIN")!.click());
      expect(pinInput.value).not.toBe(originalPin);
      await act(async () => setInputValue(pinInput, "a-b!c123"));
      expect(pinInput.value).toBe("abc123");
      await act(async () => findButton(view.container, "Voltar para criação")!.click());
      expect(view.container.querySelector("form h3")?.textContent).toBe("Nova galeria");
      expect(findButton(view.container, "+ Nova galeria")).toBeDefined();
    } finally {
      await view.unmount();
    }
  });

  it("omite o PIN ao salvar edição sem alteração e envia o PIN apenas quando regenerado", async () => {
    const patches: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/galleries") {
        return Response.json({ items: [publishedPrivateGallery] });
      }
      if (url.endsWith("/media")) {
        return Response.json({ galleryId: "album", items: [] });
      }
      if (url === "/api/admin/galleries/album" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        patches.push(body);
        return Response.json(publishedPrivateGallery);
      }
      throw new Error("Requisição inesperada: " + url);
    });
    vi.stubGlobal("fetch", fetchMock);
    const view = await mountGallery();
    try {
      await act(async () => findButton(view.container, "Editar")!.click());
      await act(async () => findButton(view.container, "Salvar configurações")!.click());
      let dialog = view.container.querySelector('[role="dialog"]')!;
      await act(async () => findButton(dialog, "Confirmar")!.click());
      await flush();
      await flush();
      expect(patches).toHaveLength(1);
      expect(patches[0]).not.toHaveProperty("pin");

      await act(async () => findButton(view.container, "Regenerar PIN")!.click());
      const pinInput = view.container.querySelector<HTMLInputElement>('input[name="gallery-pin"]')!;
      const generatedPin = pinInput.value;
      expect(generatedPin).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
      await act(async () => findButton(view.container, "Salvar configurações")!.click());
      dialog = view.container.querySelector('[role="dialog"]')!;
      await act(async () => findButton(dialog, "Confirmar")!.click());
      await flush();
      await flush();
      expect(patches).toHaveLength(2);
      expect(patches[1]).toMatchObject({ pin: generatedPin });
    } finally {
      await view.unmount();
    }
  });
});

describe("exclusão segura de álbum", () => {
  it.each([publishedPrivateGallery, publicGallery])("exige confirmação para excluir álbum $type e remove o card selecionado", async (album) => {
    const ensaio = { ...publishedPrivateGallery, id: "ensaio", title: "Ensaio" };
    const deletes: unknown[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/galleries") {
        return Response.json({ items: [album, ensaio] });
      }
      if (url === "/api/admin/galleries/album" && init?.method === "DELETE") {
        deletes.push(JSON.parse(String(init.body)));
        return Response.json({ id: "album", title: album.title, removedPhotoCount: 0 });
      }
      if (url === "/api/admin/galleries/album") {
        return Response.json({ id: "album", title: album.title, linkedOrderCount: 2, removedPhotoCount: 3, retainedPhotoCount: 1 });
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
      expect(dialog.textContent).toContain("2 pedido(s) vinculado(s)");
      expect(dialog.textContent).toContain("1 protegidas");
      expect(dialog.textContent).toContain(album.title);
      expect(deletes).toHaveLength(0);

      await act(async () => findButton(dialog, "Cancelar")!.click());
      expect(view.container.querySelector('[role="dialog"]')).toBeNull();
      expect(deletes).toHaveLength(0);
      expect(view.container.textContent).toContain(album.title);

      await act(async () => findButton(view.container, "Excluir álbum")!.click());
      dialog = view.container.querySelector('[role="dialog"]')!;
      await act(async () => findButton(dialog, "Excluir e arquivar")!.click());
      await flush();

      expect(deletes).toEqual([{ confirmedOrderCount: 2 }]);
      const albumCards = Array.from(view.container.querySelectorAll("button[aria-pressed]"));
      expect(albumCards).toHaveLength(1);
      expect(albumCards[0]?.textContent).toContain("Ensaio");
      expect(view.container.querySelector("h3")?.textContent).toBe("Ensaio");
      expect(view.container.textContent).toContain(`Álbum "${album.title}" arquivado.`);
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

});

it("publica o evento diretamente no status de compra e copia o link do álbum", async () => {
  const publish = vi.fn();
  const clipboard = vi.fn(async () => {});
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText: clipboard } }));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/admin/galleries") return Response.json({ items: [publicGallery] });
    if (url.endsWith("/media")) return Response.json({ galleryId: "album", items: [] });
    if (url.endsWith("/status")) {
      publish(JSON.parse(String(init?.body)));
      return Response.json({ id: "album", status: "DELIVERED" });
    }
    throw new Error("Requisição inesperada: " + url);
  }));
  const view = await mountGallery();
  try {
    expect(findButton(view.container, "Gerar link")?.disabled).toBe(true);
    await act(async () => findButton(view.container, "Publicar galeria")!.click());
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    expect(publish).toHaveBeenCalledExactlyOnceWith({ status: "DELIVERED" });
    await act(async () => findButton(view.container, "Gerar link")!.click());
    expect(clipboard).toHaveBeenCalledExactlyOnceWith(`${location.origin}/galeria?album=album`);
    expect(
      Array.from(view.container.querySelectorAll('[role="status"]')).some(
        (node) => node.textContent === "Link copiado para a área de transferência.",
      ),
    ).toBe(true);
  } finally {
    await view.unmount();
  }
});

it("copia o link do álbum privado diretamente sem abrir modal", async () => {
  const clipboard = vi.fn(async () => {});
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText: clipboard } }));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/admin/galleries") return Response.json({ items: [publishedPrivateGallery] });
    if (url.endsWith("/media")) return Response.json({ galleryId: "album", items: [] });
    throw new Error("Requisição inesperada: " + url);
  }));
  const view = await mountGallery();
  try {
    await act(async () => findButton(view.container, "Gerar link")!.click());
    expect(clipboard).toHaveBeenCalledExactlyOnceWith(`${location.origin}/galeria/album`);
    expect(view.container.querySelector("dialog")).toBeNull();
    expect(
      Array.from(view.container.querySelectorAll('[role="status"]')).some(
        (node) => node.textContent === "Link copiado para a área de transferência.",
      ),
    ).toBe(true);
  } finally {
    await view.unmount();
  }
});

it("aceita arquivos soltos no card durante o envio e preserva o progresso e as retentativas", async () => {
  const tickets = Promise.withResolvers<Response>();
  const put = Promise.withResolvers<Response>();
  const derivatives = Promise.withResolvers<Response>();
  const process = vi.fn<(body: string) => Promise<Response>>()
    .mockReturnValueOnce(derivatives.promise)
    .mockResolvedValueOnce(Response.json({ processed: 1, skipped: 0, failed: [] }));
  const send = vi.fn((url: string) => url === "/put/1" ? put.promise : new Response());
  vi.stubGlobal("createImageBitmap", async () => ({ width: 100, height: 100, close() {} }));
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL() { return "blob:test"; }
    static revokeObjectURL() {}
  });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/admin/galleries") return Response.json({ items: [publicGallery] });
    if (url.endsWith("/album")) return Response.json(publicGallery);
    if (url.endsWith("/media")) return Response.json({ galleryId: "album", items: [] });
    if (url.endsWith("/uploads")) return tickets.promise;
    if (url.startsWith("/put/")) return send(url);
    if (url.endsWith("/derivatives")) return process(String(init?.body));
    throw new Error("Requisição inesperada: " + url);
  }));
  const view = await mountGallery();
  const { container } = view;
  const progress = () => container.querySelector<HTMLProgressElement>('[role="progressbar"]')!;
  try {
    await act(async () => findButton(container, "Editar")!.click());
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", {
      value: ["a.jpg", "b.jpg"].map((name) => new File(["photo"], name, { type: "image/jpeg" })),
    });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    expect(progress().getAttribute("aria-valuetext")).toContain("0/2 concluídas · 0%");
    await act(async () => findButton(container, "Salvar configurações")!.click());
    const dialog = container.querySelector('[role="dialog"]')!;
    await act(async () => findButton(dialog, "Confirmar")!.click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(progress().getAttribute("aria-valuetext")).toContain("Preparando arquivos");
    await act(async () => tickets.resolve(Response.json({
      uploads: [{ photoId: "p1", uploadUrl: "/put/1" }, { photoId: "p2", uploadUrl: "/put/2" }],
    })));
    expect(progress().getAttribute("aria-valuetext")).toContain("Enviando arquivos");
    expect(findButton(container, "Tentar novamente")).toBeUndefined();

    await act(async () => put.resolve(new Response()));
    expect(progress().getAttribute("aria-valuetext")).toContain("Processando prévias");

    const card = container.querySelector<HTMLElement>('[aria-label="Enviar mídias em lote"]')!;
    const heading = card.querySelector("h2")!;
    const oversized = new File(["photo"], "enorme.webp", { type: "image/webp" });
    Object.defineProperty(oversized, "size", { value: MAX_PHOTO_UPLOAD_BYTES + 1 });
    const dataTransfer = {
      types: ["Files"],
      files: [
        new File(["photo"], "nova.PNG", { type: "image/png" }),
        new File(["photo"], "errada.txt", { type: "image/jpeg" }),
        oversized,
      ],
      dropEffect: "none",
    };
    async function drag(type: string, target: HTMLElement) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
      await act(async () => target.dispatchEvent(event));
      return event.defaultPrevented;
    }

    expect(await drag("dragenter", card)).toBe(true);
    expect(card.dataset.dragging).toBe("true");
    await drag("dragenter", heading);
    await drag("dragleave", card);
    expect(card.dataset.dragging).toBe("true");
    expect(await drag("dragover", heading)).toBe(true);
    expect(dataTransfer.dropEffect).toBe("copy");
    expect(await drag("drop", heading)).toBe(true);
    expect(card.dataset.dragging).toBe("false");
    expect(progress().getAttribute("aria-valuetext")).toBe("0/3 concluídas · 0% · Processando prévias");
    expect(container.querySelector('img[alt="nova.PNG"]')).not.toBeNull();
    expect(container.querySelector('img[alt="errada.txt"], img[alt="enorme.webp"]')).toBeNull();
    expect(container.textContent).toContain("errada.txt (formato não suportado), enorme.webp (acima de 50 MB)");

    await act(async () => derivatives.resolve(Response.json({
      processed: 1,
      skipped: 0,
      failed: [{ photoId: "p2", reason: "Falha na prévia" }],
    })));
    expect(progress().getAttribute("aria-valuetext")).toBe("1/3 concluídas · 33% · 1 arquivo(s) com falha");
    const retry = findButton(container, "Tentar novamente")!;
    expect(retry.parentElement?.textContent).toContain("b.jpg");
    await act(async () => retry.click());
    expect(progress().getAttribute("aria-valuetext")).toBe("2/3 concluídas · 66% · Aguardando envio");
    expect(container.querySelector('img[alt="nova.PNG"]')).not.toBeNull();
    expect(process.mock.calls.map(([body]) => JSON.parse(body))).toEqual([
      expect.objectContaining({ photoIds: ["p1", "p2"] }),
      expect.objectContaining({ photoIds: ["p2"] }),
    ]);
    expect(send.mock.calls).toEqual([["/put/1"], ["/put/2"]]);
    expect(findButton(container, "Tentar novamente")).toBeUndefined();
  } finally {
    await view.unmount();
  }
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
