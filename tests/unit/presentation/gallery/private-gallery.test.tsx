// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrivateGallery } from "@/presentation/components/gallery/private-gallery";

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

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    items = [media("foto-1"), media("video-1", "VIDEO"), media("foto-2"), media("video-2", "VIDEO")];
    requests = [];
    checkoutBodies = [];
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
        includedPhotos: 1, remainingIncludedPhotos: 1, includedVideos: 1, remainingIncludedVideos: 1,
        photoPriceCents: 500, videoPriceCents: 2500, extraPhotoUnitPriceCents: 500, items, nextCursor: null,
      });
      if (path.endsWith("/checkout")) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        checkoutBodies.push(body);
        return Response.json({
          galleryId: "album", selectedPhotos: items.length, includedPhotos: items.length,
          extraPhotos: 0, selectedVideos: 0, includedVideos: 0, extraVideos: 0,
          amountCents: 0, requiresPayment: false, orderId: null, transactionId: null,
          externalId: null, duplicate: false,
        });
      }
      if (path.endsWith("/download")) {
        const body = JSON.parse(String(init?.body));
        expect(body).toMatchObject({ galleryId: "album", pin: "Dom007" });
        requests.push(body.photoId);
        return Response.json({ url: "https://storage.example/original", expiresInSeconds: 120, expiresAt: "2027-01-01T00:00:00.000Z" });
      }
      if (path === "https://storage.example/original") return new Response("original");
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
    await act(async () => root.render(<PrivateGallery galleryId="album" />));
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

  async function fillPaymentFields() {
    const phone = container.querySelector<HTMLInputElement>('input[name="payerPhone"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(phone, "11912345678");
      phone.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const documentField = container.querySelector<HTMLInputElement>('input[name="payerDocument"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(documentField, "12345678901");
      documentField.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("abre sem pré-seleção por cota e sem download em lote para itens não baixados", async () => {
    items = [
      media("marcada-por-cota", "PHOTO", { selected: true, includedInPackage: true }),
      media("paga", "VIDEO", { paid: true }),
      media("nova"),
    ];
    await open();

    expect(container.querySelectorAll('article button[aria-pressed="true"]')).toHaveLength(0);
    expect(button("Download em lote (0)").disabled).toBe(true);
    expect(Array.from(container.querySelectorAll("article button")).some(item => item.textContent === "Baixar")).toBe(false);
  });

  it("permite selecionar além da cota, cobrando os acréscimos excedentes", async () => {
    await open();
    const hearts = () => Array.from(container.querySelectorAll<HTMLButtonElement>("article button[aria-pressed]"));
    for (const heart of hearts()) {
      await act(async () => heart.click());
    }

    expect(button("Selecionadas (4)")).toBeTruthy();
    expect(container.textContent).toMatch(/Extras: 1 foto\(s\) e 1 vídeo\(s\)/);
    expect(container.textContent).toMatch(/R\$\s*30,00/);

    await act(async () => button("Finalizar seleção").click());
    const dialog = container.querySelector('[role="dialog"][aria-label="Finalizar seleção"]')!;
    expect(dialog.textContent).toContain("Forma de pagamento");
    expect(dialog.querySelector('input[name="payerPhone"]')).not.toBeNull();
    expect(dialog.querySelector('input[name="payerDocument"]')).not.toBeNull();

    await fillPaymentFields();
    await act(async () => button("Pagar").click());
    expect(checkoutBodies[0]).toMatchObject({
      galleryId: "album",
      paymentMethod: "PIX",
      cpfCnpj: "12345678901",
      phone: expect.stringContaining("91234"),
    });
    expect(checkoutBodies[0]!.photoIds).toHaveLength(4);
    expect(button("Download em lote (4)").disabled).toBe(false);
  });

  it("persiste marcadas e download habilitado apenas após baixar, mantendo o restante selecionável", async () => {
    items = [
      media("baixada", "PHOTO", { selected: true, includedInPackage: true }),
      media("restante", "PHOTO", { selected: true, includedInPackage: true }),
    ];
    await open();
    expect(container.querySelectorAll('article button[aria-pressed="true"]')).toHaveLength(0);

    await act(async () => button("Selecionar todas").click());
    await act(async () => button("Finalizar seleção").click());
    await fillPaymentFields();
    await act(async () => button("Pagar").click());

    const downloadButton = Array.from(article("baixada").querySelectorAll("button")).find(item => item.textContent === "Baixar")!;
    await act(async () => downloadButton.click());
    expect(requests).toEqual(["baixada"]);
    expect(JSON.parse(window.localStorage.getItem(DOWNLOADED_KEY)!)).toEqual(["baixada"]);

    await reopen();

    expect(button("Selecionadas (1)")).toBeTruthy();
    expect(button("Download em lote (1)").disabled).toBe(false);
    expect(Array.from(article("baixada").querySelectorAll("button")).some(item => item.textContent === "Baixar")).toBe(true);
    const untouched = article("restante").querySelector<HTMLButtonElement>("button[aria-pressed]")!;
    expect(untouched.getAttribute("aria-pressed")).toBe("false");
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
