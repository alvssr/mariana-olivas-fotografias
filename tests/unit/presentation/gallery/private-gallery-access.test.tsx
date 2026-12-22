// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrivateGalleryAccess } from "@/presentation/components/gallery/private-gallery-access";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("next/image", () => ({
  default: ({ alt, src, onError }: { alt: string; src: string; onError?: () => void }) => (
    <span role="img" aria-label={alt} data-src={src} onError={onError} />
  ),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const galleryProps = {
  galleryId: "album",
  coverUrl: null,
  fallbackCover: { imageUrl: "https://images.unsplash.com/photo-1", imageAlt: "Foto de capa" },
  studioName: "Mariana Olivas Fotografias",
  studioEmail: "contato@marianaolivas.com.br",
  emailAvailable: false,
};

describe("acesso à galeria privada em /galeria/[id]", () => {
  let container: HTMLDivElement;
  let root: Root;
  let unlockBodies: Array<Record<string, unknown>>;
  let unlockStatus: number;
  let unlockedGalleryId: string;

  beforeEach(async () => {
    unlockBodies = [];
    unlockStatus = 200;
    unlockedGalleryId = "album";
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
      const path = String(input);
      if (path === "/api/galleries/unlock") {
        unlockBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        if (unlockStatus !== 200) {
          return Response.json({ message: "PIN incorreto." }, { status: unlockStatus });
        }
        return Response.json({ galleryId: unlockedGalleryId, unlocked: true, remainingAttempts: 4 });
      }
      if (path.includes("/details?")) {
        return Response.json({
          galleryId: "album", title: "Casamento Camila e Henrique", type: "PRIVATE",
          status: "DELIVERED", isPrivate: true, includedPhotos: 0, includedVideos: 0,
          remainingIncludedPhotos: 0, remainingIncludedVideos: 0,
          photoPriceCents: 500, videoPriceCents: 2500, extraPhotoUnitPriceCents: 500,
          items: [], nextCursor: null, deliveryOnly: false,
        });
      }
      throw new Error("Requisição inesperada: " + path);
    }));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<PrivateGalleryAccess {...galleryProps} />));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  function submit() {
    return act(async () =>
      container.querySelector("form")!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      ),
    );
  }

  it("exibe o layout dividido com os links de apoio do estúdio", () => {
    const hrefs = Array.from(container.querySelectorAll("a")).map((link) => link.getAttribute("href"));
    expect(hrefs).not.toContain("/galeria");
    expect(hrefs).toContain("/admin/login");
    const contactLink = container.querySelector<HTMLAnchorElement>('a[href^="mailto:"]');
    expect(contactLink?.getAttribute("href")).toBe("mailto:contato@marianaolivas.com.br");
    expect(contactLink?.textContent?.trim()).toBe("Falar com o estúdio");
    expect(contactLink?.previousElementSibling?.textContent?.trim()).toBe("Precisa recuperar seu PIN?");
    expect(Array.from(container.querySelectorAll("form input"), (input) => input.getAttribute("name"))).toEqual(["pin"]);
    expect(container.textContent).toContain("Acesse sua Galeria Privada");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("usa o WhatsApp configurado sem incluir o PIN nem o identificador do álbum na mensagem", async () => {
    await act(async () => root.render(
      <PrivateGalleryAccess {...galleryProps} studioWhatsApp="+55 (11) 91234-5678" />,
    ));
    const link = container.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]')!;
    expect(link.textContent?.trim()).toBe("Falar com o estúdio");
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
    await act(async () => {
      setInputValue(container.querySelector<HTMLInputElement>('input[name="pin"]')!, "PRIVATE6");
    });
    const url = new URL(link.href);
    expect(url.pathname).toBe("/5511912345678");
    expect([...url.searchParams.keys()]).toEqual(["text"]);
    expect(url.searchParams.get("text")).toBe(
      "Olá! Preciso recuperar o PIN do meu Álbum Exclusivo.",
    );
    expect(url.href).not.toContain("PRIVATE6");
  });

  it("mostra e oculta o PIN sem alterar o valor ou enviar o formulário", async () => {
    const pin = container.querySelector<HTMLInputElement>('input[name="pin"]')!;
    const toggle = container.querySelector<HTMLButtonElement>('button[aria-controls="pin"]')!;
    await act(async () => setInputValue(pin, "Dom007"));
    expect(pin.type).toBe("password");
    expect(toggle.getAttribute("aria-label")).toContain("Mostrar");

    await act(async () => toggle.click());
    expect(pin.type).toBe("text");
    expect(toggle.getAttribute("aria-label")).toContain("Ocultar");
    await act(async () => toggle.click());
    expect(pin.type).toBe("password");
    expect(pin.value).toBe("Dom007");
    expect(unlockBodies).toHaveLength(0);
  });

  it("valida o PIN e abre apenas o álbum do link, sem consultar a vitrine", async () => {
    await submit();
    expect(container.textContent).toContain("Informe o PIN enviado pelo estúdio.");
    expect(unlockBodies).toHaveLength(0);

    const pin = container.querySelector<HTMLInputElement>('input[name="pin"]')!;
    await act(async () => setInputValue(pin, "Dom007"));
    await submit();

    expect(unlockBodies).toEqual([{ galleryId: "album", pin: "Dom007" }]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining("/details?galleryId=album"), expect.anything());
    expect(container.textContent).toContain("Casamento Camila e Henrique");
  });

  it("exibe a mensagem de erro quando o PIN é rejeitado", async () => {
    unlockStatus = 403;
    await act(async () =>
      setInputValue(container.querySelector<HTMLInputElement>('input[name="pin"]')!, "Errado"),
    );
    await submit();

    expect(container.textContent).toContain("PIN incorreto.");
    expect(container.querySelector('input[name="pin"]')).not.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("recusa uma resposta de desbloqueio para um álbum diferente", async () => {
    unlockedGalleryId = "outro-album";
    await act(async () => setInputValue(container.querySelector<HTMLInputElement>('input[name="pin"]')!, "Dom007"));
    await submit();

    expect(container.textContent).toContain("Resposta inesperada ao validar o PIN.");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
