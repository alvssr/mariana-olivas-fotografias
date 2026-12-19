// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { defaultSiteContent } from "@/application/use-cases/site-content";
import { SiteContentManager } from "@/presentation/components/admin/site-content-manager";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function clickDialogButton(container: HTMLElement, label: string) {
  const dialog = container.querySelector('[role="dialog"]');
  const button = Array.from(dialog!.querySelectorAll("button"))
    .find((element) => element.textContent?.trim() === label);
  button!.click();
}

it.each([
  { scope: "hero", field: "heroImageUrl", preview: "Hero" },
  { scope: "about", field: "aboutImageUrl", preview: "Sobre" },
] as const)("confirma e persiste apenas a foto de $preview", async ({ scope, field, preview }) => {
  let content = defaultSiteContent();
  const url = `/api/media/site/uploads/new-${scope}.jpg`;
  const uploadUrl = "https://uploads.test/photo";
  const file = new File(["photo"], "photo.jpg", { type: "image/jpeg" });
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === "/api/admin/content/uploads") {
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({
        scope,
        files: [{ fileName: file.name, contentType: file.type, sizeBytes: file.size }],
      });
      return Response.json({ uploads: [{ uploadUrl, publicUrl: url }] });
    }
    if (path === uploadUrl) {
      expect(init).toEqual({
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      return new Response();
    }
    if (path === "/api/admin/site-content" && init?.method === "PATCH") {
      expect(JSON.parse(String(init.body))).toEqual({ [field]: url });
      content = { ...content, [scope]: { ...content[scope], imageUrl: url } };
      return Response.json(content);
    }
    if (path === "/api/admin/site-content") {
      expect(init?.cache).toBe("no-store");
      return Response.json(content);
    }
    throw new Error(`Requisição inesperada: ${path}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);

  try {
    await act(async () => root.render(<SiteContentManager />));
    const input = container.querySelector<HTMLInputElement>(`[name="${scope}-image-upload"]`)!;
    expect(input.multiple).toBe(false);
    expect(input.accept).toBe("image/jpeg,image/png,image/webp");
    const selectImage = (...files: File[]) => {
      Object.defineProperty(input, "files", { configurable: true, value: files });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };

    await act(async () => selectImage(file, new File(["other"], "other.jpg", { type: "image/jpeg" })));
    expect(container.textContent).toContain("Selecione uma única imagem por seção.");
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => selectImage(new File(["text"], "doc.txt", { type: "text/plain" })));
    expect(container.textContent).toContain("formato não suportado");
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => selectImage(file));
    await act(async () => clickDialogButton(container, "Cancelar"));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => selectImage(file));
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain(`Atualizar imagem do ${preview}`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      clickDialogButton(container, "Confirmar");
      clickDialogButton(container, "Confirmar");
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const imageSource = () => container.querySelector(`img[alt="Prévia da imagem do ${preview}"]`)?.getAttribute("src");
    expect(imageSource()).toBe(url);

    await act(async () => root.render(null));
    await act(async () => root.render(<SiteContentManager />));
    expect(imageSource()).toBe(url);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it("só envia o PATCH de rodapé após confirmar e preserva o rascunho do Hero", async () => {
  const content = defaultSiteContent();
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    expect(path).toBe("/api/admin/site-content");
    if (init?.method === "PATCH") {
      expect(JSON.parse(String(init.body))).toEqual({
        studioName: content.studio.name,
        studioLocation: content.studio.location,
        studioEmail: content.studio.email,
        instagramHandle: "estudio.luz",
      });
      return Response.json({ ...content, studio: { ...content.studio, instagramHandle: "estudio.luz" } });
    }
    return Response.json(content);
  });
  vi.stubGlobal("fetch", fetchMock);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);

  try {
    await act(async () => root.render(<SiteContentManager />));
    const instagram = container.querySelector<HTMLInputElement>('[name="instagram-handle"]')!;
    const hero = container.querySelector<HTMLInputElement>('[name="hero-title"]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setValue.call(hero, "Rascunho do Hero");
      hero.dispatchEvent(new Event("input", { bubbles: true }));
      setValue.call(instagram, "@estudio.luz");
      instagram.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("https://instagram.com/estudio.luz");

    await act(async () => instagram.form!.requestSubmit());
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain("Salvar rodapé");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => clickDialogButton(container, "Cancelar"));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => instagram.form!.requestSubmit());
    await act(async () => clickDialogButton(container, "Confirmar"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(instagram.value).toBe("estudio.luz");
    expect(hero.value).toBe("Rascunho do Hero");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
