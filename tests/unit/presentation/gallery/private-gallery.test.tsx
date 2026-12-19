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

describe("seleção e download do álbum privado", () => {
  let container: HTMLElement;
  let root: Root;
  let items: ReturnType<typeof media>[];
  let requests: string[];
  let saved: string[];

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    items = [media("foto-1"), media("video-1", "VIDEO"), media("foto-2"), media("video-2", "VIDEO")];
    requests = [];
    saved = [];
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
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

  async function open() {
    await act(async () => root.render(<PrivateGallery galleryId="album" />));
    const pin = container.querySelector<HTMLInputElement>('input[name="pin"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(pin, "Dom007");
      pin.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  }

  it("inicia desmarcado e calcula cotas e excedentes de fotos e vídeos separadamente", async () => {
    await open();
    const hearts = () => Array.from(container.querySelectorAll<HTMLButtonElement>("article button[aria-pressed]"));
    expect(hearts()).toHaveLength(4);
    expect(hearts().every(item => item.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(button("Download em lote (0)").disabled).toBe(true);
    await act(async () => hearts()[1]!.click());
    await act(async () => hearts()[3]!.click());
    expect(container.textContent).toMatch(/Extras: 0 foto\(s\) e 1 vídeo\(s\) = R\$\s*25,00/);
    await act(async () => button("Desmarcar todas").click());
    await act(async () => hearts()[0]!.click());
    await act(async () => hearts()[1]!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })));
    expect(button("Selecionadas (2)")).toBeTruthy();
    expect(container.textContent).toContain("Sem extras");
    await act(async () => button("Selecionadas (2)").click());
    expect(hearts()).toHaveLength(2);
    expect(button("Selecionar todas").disabled).toBe(true);
    await act(async () => button("Desmarcar todas").click());
    expect(hearts()).toHaveLength(0);
    await act(async () => button("Todas (4)").click());
    await act(async () => hearts()[0]!.click());
    await act(async () => hearts()[3]!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })));
    expect(button("Selecionadas (4)")).toBeTruthy();
    expect(container.textContent).toMatch(/Extras: 1 foto\(s\) e 1 vídeo\(s\) = R\$\s*30,00/);
  });

  it("restaura a seleção persistida e baixa somente originais inclusos confirmados ou pagos", async () => {
    items = [
      media("inclusa", "PHOTO", { includedInPackage: true }),
      media("pendente", "PHOTO", { reserved: true }),
      media("pago", "VIDEO", { paid: true }),
      media("escolhida", "PHOTO", { selected: true }),
      media("nova"),
    ];
    await open();
    expect(container.querySelectorAll('article button[aria-pressed="true"]')).toHaveLength(1);
    await act(async () => button("Selecionar todas").click());
    expect(container.querySelectorAll('article button[aria-pressed="true"]')).toHaveLength(2);
    await act(async () => button("Download em lote (2)").click());
    expect(requests).toEqual(["inclusa", "pago"]);
    expect(saved).toEqual(requests);
  });
});
