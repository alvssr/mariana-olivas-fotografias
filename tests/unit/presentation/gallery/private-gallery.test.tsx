// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrivateGallery } from "@/presentation/components/gallery/private-gallery";
import type { CartOrderOutput } from "@/application/dtos/cart";
import type { CartAlbum } from "@/application/use-cases/billing/estimate-cart-album";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function media(photoId: string, mediaType = "PHOTO", flags = {}) {
  return {
    photoId, fileName: photoId, mediaType, height: 10, width: 10, displayOrder: 0,
    previewUrl: null, previewExpiresAt: null, paid: false, selected: false,
    includedInPackage: false, reserved: false, ...flags,
  };
}

const DOWNLOADED_KEY = "mo-gallery-downloaded:album";

describe("seleção e download do álbum privado", () => {
  let container: HTMLElement;
  let root: Root;
  let items: ReturnType<typeof media>[];
  let requests: string[];
  let checkoutBodies: Array<Record<string, unknown>>;
  let storageStatus: number;
  let deliveryOnly: boolean;
  const addToCart = vi.fn<(group: CartAlbum) => void>();

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    items = [media("foto-1"), media("video-1", "VIDEO"), media("foto-2"), media("video-2", "VIDEO")];
    requests = [];
    checkoutBodies = [];
    storageStatus = 200;
    deliveryOnly = false;
    addToCart.mockClear();
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL() { return "blob:original"; }
      static revokeObjectURL() {}
    });
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const path = String(input);
      if (path.endsWith("/unlock")) return Response.json({ galleryId: "album", unlocked: true, remainingAttempts: 5 });
      if (path.includes("/details?")) return Response.json({
        galleryId: "album", title: "Evento", type: "PRIVATE", status: "DELIVERED", isPrivate: true,
        includedPhotos: 1, includedVideos: 1,
        remainingIncludedPhotos: Number(!items.some(item => item.mediaType === "PHOTO" && item.includedInPackage)),
        remainingIncludedVideos: Number(!items.some(item => item.mediaType === "VIDEO" && item.includedInPackage)),
        photoPriceCents: 500, videoPriceCents: 2500, extraPhotoUnitPriceCents: 500, items, nextCursor: null, deliveryOnly,
      });
      if (path.endsWith("/checkout")) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        checkoutBodies.push(body);
        const selected = new Set(body.photoIds as string[]);
        let remainingPhotos = Number(!items.some(item => item.mediaType === "PHOTO" && item.includedInPackage));
        let remainingVideos = Number(!items.some(item => item.mediaType === "VIDEO" && item.includedInPackage));
        let includedPhotos = 0;
        let includedVideos = 0;
        let extraPhotos = 0;
        let extraVideos = 0;
        items = items.map(item => {
          if (!selected.has(item.photoId)) return item;
          if (item.mediaType === "PHOTO") {
            if (remainingPhotos-- > 0) {
              includedPhotos++;
              return { ...item, includedInPackage: true };
            }
            extraPhotos++;
          } else {
            if (remainingVideos-- > 0) {
              includedVideos++;
              return { ...item, includedInPackage: true };
            }
            extraVideos++;
          }
          return { ...item, reserved: true };
        });
        const requiresPayment = extraPhotos + extraVideos > 0;
        return Response.json({
          galleryId: "album",
          selectedPhotos: includedPhotos + extraPhotos, includedPhotos, extraPhotos,
          selectedVideos: includedVideos + extraVideos, includedVideos, extraVideos,
          amountCents: extraPhotos * 500 + extraVideos * 2500,
          requiresPayment, orderId: requiresPayment ? "pedido" : null,
          transactionId: requiresPayment ? "transacao" : null,
          externalId: requiresPayment ? "cobranca" : null, duplicate: false,
        });
      }
      if (path.endsWith("/download")) {
        const body = JSON.parse(String(init?.body));
        expect(body).toMatchObject({ galleryId: "album", pin: "Dom007" });
        requests.push(body.photoId);
        return Response.json({ url: "https://storage.example/original", expiresInSeconds: 120, expiresAt: "2027-01-01T00:00:00.000Z" });
      }
      if (path === "https://storage.example/original") return new Response("original", { status: storageStatus });
      throw new Error(path);
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function button(label: string) {
    const match = Array.from(container.querySelectorAll("button")).find(item => item.textContent?.startsWith(label));
    if (!match) throw new Error("Botão ausente: " + label);
    return match;
  }

  function article(fileName: string) {
    const match = Array.from(container.querySelectorAll("article")).find(item => item.textContent?.includes(fileName));
    if (!match) throw new Error("Mídia ausente: " + fileName);
    return match;
  }

  async function open() {
    await act(async () => root.render(<PrivateGallery galleryId="album" onAddToCart={addToCart} />));
    const pin = container.querySelector<HTMLInputElement>('input[name="pin"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(pin, "Dom007");
      pin.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  }

  async function reopen() {
    await act(async () => root.unmount());
    root = createRoot(container);
    await open();
  }

  it("mantém a entrega de originais do álbum encerrado após o PIN", async () => {
    deliveryOnly = true;
    items = [media("foto-paga", "PHOTO", { paid: true })];
    await open();
    expect(container.textContent).toContain("Álbum encerrado");
    expect(container.textContent).not.toContain("Finalizar seleção");
    await act(async () => button("Baixar original").click());
    expect(requests).toEqual(["foto-paga"]);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
  });

  it("ignora o histórico legado e libera só as mídias adquiridas no servidor", async () => {
    items = [
      media("inclusa", "PHOTO", { selected: true, includedInPackage: true }),
      media("paga", "VIDEO", { paid: true }),
      media("pendente", "PHOTO", { reserved: true }),
      media("nova"),
    ];
    window.localStorage.setItem(DOWNLOADED_KEY, JSON.stringify(["pendente", "nova"]));
    await open();

    expect(container.querySelectorAll('article button[aria-pressed="true"]')).toHaveLength(0);
    expect(button("Download em lote (2)").disabled).toBe(false);
    expect(article("inclusa").textContent).toContain("Baixar");
    expect(article("paga").textContent).toContain("Baixar");
    expect(article("pendente").textContent).not.toContain("Baixada");
    expect(article("pendente").textContent).not.toContain("Baixar");
    expect(article("nova").textContent).not.toContain("Baixar");
  });

  it("envia extras ao carrinho e atualiza a grade automaticamente após confirmação", async () => {
    await open();
    const hearts = () => Array.from(container.querySelectorAll<HTMLButtonElement>("article button[aria-pressed]"));
    for (const heart of hearts()) {
      await act(async () => heart.click());
    }

    expect(button("Selecionadas (4)")).toBeTruthy();
    expect(container.textContent).toMatch(/Extras: 1 foto\(s\) e 1 vídeo\(s\)/);
    expect(container.textContent).toMatch(/R\$\s*30,00/);

    await act(async () => button("Adicionar seleção ao carrinho").click());
    expect(addToCart).toHaveBeenCalledWith(expect.objectContaining({
      albumId: "album", kind: "PRIVATE_EXTRA", pin: "Dom007",
      remainingPhotos: 1, remainingVideos: 1,
    }));
    expect(addToCart.mock.calls[0]?.[0].items).toHaveLength(4);
    expect(checkoutBodies).toHaveLength(0);

    const receipt: CartOrderOutput = {
      orderId: "pedido", duplicate: false, status: "PENDING", canResend: false,
      groups: [{
        albumId: "album", title: "Álbum privado", kind: "PRIVATE_EXTRA",
        photoCount: 1, videoCount: 1, subtotalCents: 3000, discountCents: 0, totalCents: 3000, publicPhotos: [],
      }],
    };
    items = items.map((item) => ({
      ...item, includedInPackage: item.photoId.endsWith("1"), reserved: item.photoId.endsWith("2"),
    }));
    await act(async () => {
      root.render(<PrivateGallery galleryId="album" onAddToCart={addToCart} cartOrder={receipt} />);
    });
    expect(button("Download em lote (2)").disabled).toBe(false);
    expect(article("foto-1").textContent).toContain("Baixar");
    expect(article("foto-2").textContent).not.toContain("Baixar");
    expect(article("video-2").textContent).not.toContain("Baixar");
    expect(container.textContent).not.toContain("Pedido registrado");

    items = items.map(item => item.reserved ? { ...item, paid: true, reserved: false } : item);
    items.push(media("foto-nova"));
    await act(async () => {
      root.render(<PrivateGallery galleryId="album" onAddToCart={addToCart} cartOrder={{ ...receipt, status: "PAID" }} />);
    });
    expect(button("Download em lote (4)").disabled).toBe(false);
    expect(article("foto-2").textContent).toContain("Baixar");

    await act(async () => button("Selecionar todas").click());
    expect(button("Selecionadas (1)")).toBeTruthy();
    await act(async () => button("Adicionar seleção ao carrinho").click());
    expect(addToCart.mock.calls[1]?.[0].items.map(({ photoId }) => photoId)).toEqual(["foto-nova"]);
  });

  it("confirma uma seleção inteiramente incluída sem enviar para o carrinho", async () => {
    await open();
    await act(async () => article("foto-1").querySelector<HTMLButtonElement>("button[aria-pressed]")!.click());
    await act(async () => button("Finalizar seleção").click());
    await act(async () => button("Confirmar seleção").click());
    expect(checkoutBodies[0]?.photoIds).toEqual(["foto-1"]);
    expect(addToCart).not.toHaveBeenCalled();
    expect(article("foto-1").textContent).toContain("Baixar");
  });

  it("marca o download concluído somente em memória após a transferência do storage", async () => {
    items = [media("original", "PHOTO", { includedInPackage: true }), media("nova")];
    await open();

    storageStatus = 503;
    await act(async () => button("Baixar").click());
    expect(container.textContent).toContain("Falha no download: original");
    expect(window.localStorage.getItem(DOWNLOADED_KEY)).toBeNull();
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();

    storageStatus = 200;
    await act(async () => button("Baixar").click());
    expect(requests).toEqual(["original", "original"]);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(DOWNLOADED_KEY)).toBeNull();
    expect(article("original").textContent).toContain("Baixada");

    await reopen();

    expect(article("original").textContent).not.toContain("Baixada");
    expect(button("Selecionadas (0)")).toBeTruthy();
    expect(button("Download em lote (1)").disabled).toBe(false);
    expect(article("nova").querySelector("button[aria-pressed]")?.getAttribute("aria-pressed")).toBe("false");
  });

  it("fecha o lightbox quando a mídia aberta é desmarcada no filtro de selecionadas", async () => {
    items = ["primeira", "segunda"].map(id => media(id, "PHOTO", {
      previewUrl: `https://storage.example/${id}`,
    }));
    await open();
    await act(async () => button("Selecionar todas").click());
    await act(async () => button("Selecionadas (2)").click());
    await act(async () => article("primeira").querySelector<HTMLButtonElement>('[aria-label="Ampliar foto primeira"]')!.click());
    const lightbox = container.querySelector('[aria-label="Visualização ampliada da fotografia"]')!;
    expect(lightbox.textContent).toContain("primeira");
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" })));
    expect(lightbox.textContent).toContain("segunda");
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" })));
    expect(lightbox.textContent).toContain("primeira");
    const toggle = Array.from(lightbox.querySelectorAll("button")).find(item => item.textContent === "Selecionada")!;
    await act(async () => toggle.click());
    expect(container.querySelector('[aria-label="Visualização ampliada da fotografia"]')).toBeNull();
    expect(article("segunda")).toBeTruthy();
  });

  it("pagina mídias em 10, 30 e 50 por página e reinicia na página 1 ao trocar o tamanho", async () => {
    items = Array.from({ length: 35 }, (_, index) => media(`foto-${index + 1}`));
    await open();
    const select = () => container.querySelector<HTMLSelectElement>('select[aria-label="Itens por página"]')!;
    const setPageSize = async (value: string) => {
      await act(async () => {
        const element = select();
        element.value = value;
        element.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };
    const articles = () => container.querySelectorAll("article");

    expect(Array.from(select().options).map(option => option.value)).toEqual(["10", "30", "50"]);
    expect(select().value).toBe("30");
    expect(articles()).toHaveLength(30);
    expect(container.textContent).toContain("Página 1 de 2 · 35 mídia(s)");
    expect(button("Anterior").disabled).toBe(true);

    await act(async () => button("Próxima").click());
    expect(articles()).toHaveLength(5);
    expect(container.textContent).toContain("Página 2 de 2 · 35 mídia(s)");
    expect(container.textContent).toContain("foto-35");
    expect(button("Próxima").disabled).toBe(true);

    await setPageSize("10");
    expect(articles()).toHaveLength(10);
    expect(container.textContent).toContain("Página 1 de 4 · 35 mídia(s)");

    await act(async () => button("Próxima").click());
    expect(container.textContent).toContain("Página 2 de 4 · 35 mídia(s)");
    expect(container.textContent).toContain("foto-11");

    await setPageSize("50");
    expect(articles()).toHaveLength(35);
    expect(container.textContent).toContain("Página 1 de 1 · 35 mídia(s)");
    expect(button("Próxima").disabled).toBe(true);
  });

  it("mantém seleção em lote e Shift + clique previsíveis entre páginas e filtros", async () => {
    items = Array.from({ length: 25 }, (_, index) => media(`foto-${index + 1}`));
    await open();
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="Itens por página"]')!;
    await act(async () => {
      select.value = "10";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const selectionButton = (fileName: string) =>
      article(fileName).querySelector<HTMLButtonElement>("button[aria-pressed]")!;

    await act(async () => selectionButton("foto-1").click());
    await act(async () => {
      selectionButton("foto-3").dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }),
      );
    });
    expect(button("Selecionadas (3)")).toBeTruthy();

    await act(async () => button("Próxima").click());
    expect(container.textContent).toContain("Página 2 de 3 · 25 mídia(s)");
    await act(async () => {
      selectionButton("foto-11").dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }),
      );
    });
    // A âncora do Shift + clique é reiniciada ao trocar de página.
    expect(button("Selecionadas (4)")).toBeTruthy();

    await act(async () => button("Selecionar todas").click());
    expect(button("Selecionadas (25)")).toBeTruthy();

    await act(async () => button("Selecionadas (25)").click());
    expect(container.textContent).toContain("Página 1 de 3 · 25 mídia(s)");
    expect(container.textContent).toContain("foto-1");

    await act(async () => button("Desmarcar todas").click());
    expect(container.textContent).toContain("Você ainda não selecionou nenhuma foto.");
  });
});
