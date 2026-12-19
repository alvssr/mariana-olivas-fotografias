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
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === "/api/admin/content/uploads") {
      expect(JSON.parse(String(init?.body))).toMatchObject({ scope });
      return Response.json({ uploads: [{ uploadUrl, publicUrl: url }] });
    }
    if (path === uploadUrl && init?.method === "PUT") return new Response();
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
    Object.defineProperty(input, "files", {
      value: [new File(["photo"], "photo.jpg", { type: "image/jpeg" })],
    });
    const selectImage = () => input.dispatchEvent(new Event("change", { bubbles: true }));

    await act(async () => selectImage());
    await act(async () => clickDialogButton(container, "Cancelar"));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => selectImage());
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
