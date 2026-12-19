// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { GalleryManager } from "@/presentation/components/admin/gallery-manager";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("persiste a capa após criar o álbum, limpa a fila e mantém um único formulário", async () => {
  const gallery = {
    id: "album", title: "Festa", type: "PUBLIC_EVENT", status: "DRAFT", isPrivate: false,
    includedPhotos: 0, includedVideos: 0, discountMinQuantity: 0, discountPercent: 0,
    photoPriceCents: 3000, videoPriceCents: 0, coverPhotoId: null, photoCount: 0, videoCount: 0,
  };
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
