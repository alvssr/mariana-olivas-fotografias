// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { defaultSiteContent } from "@/application/use-cases/site-content";
import { SiteContentManager } from "@/presentation/components/admin/content/site-content-manager";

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
  { scope: "hero", preview: "Hero" },
  { scope: "about", preview: "Sobre" },
] as const)("envia uma imagem do $preview e atualiza apenas a prévia", async ({ scope, preview }) => {
  const content = defaultSiteContent();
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
    if (path === "/api/admin/site-content") {
      expect(init).toEqual({ cache: "no-store" });
      return Response.json(content);
    }
    throw new Error(`Requisição inesperada: ${path}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);

  try {
    await act(async () => root.render(<SiteContentManager />));
    const form = container.querySelector("form");
    expect(form?.dataset.dirty).toBe("false");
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
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const imageSource = () => container.querySelector(`img[alt="Prévia da imagem do ${preview}"]`)?.getAttribute("src");
    expect(imageSource()).toBe(url);
    expect(form?.dataset.dirty).toBe("true");

    await act(async () => root.render(null));
    await act(async () => root.render(<SiteContentManager />));
    expect(imageSource()).toBe(content[scope].imageUrl);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it("salva Hero, Sobre e Rodapé em um único PATCH após confirmar", async () => {
  const content = defaultSiteContent();
  router.refresh.mockClear();
  const imageUrl = (scope: string) => `/api/media/site/uploads/${scope}.jpg`;
  const updated = {
    ...content,
    hero: {
      ...content.hero, title: "Hero atualizado", imageUrl: imageUrl("hero"),
      framing: { focusX: 30, focusY: 70, zoom: 2, fitMode: "contain" },
    },
    about: {
      ...content.about, description: "Sobre atualizado", imageUrl: imageUrl("about"),
      framing: { focusX: 50, focusY: 50, zoom: 1, fitMode: "contain" },
    },
    studio: { ...content.studio, name: "Estúdio Luz", instagramHandle: "estudio.luz" },
  };
  let finishSave!: (response: Response) => void;
  const saveResponse = new Promise<Response>((resolve) => { finishSave = resolve; });
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === "/api/admin/content/uploads") {
      const { scope } = JSON.parse(String(init?.body));
      return Response.json({
        uploads: [{ uploadUrl: `https://uploads.test/${scope}`, publicUrl: imageUrl(scope) }],
      });
    }
    if (path.startsWith("https://uploads.test/")) return new Response();
    expect(path).toBe("/api/admin/site-content");
    if (init?.method === "PATCH") {
      expect(JSON.parse(String(init.body))).toMatchObject({
        heroImageUrl: updated.hero.imageUrl,
        heroTitle: updated.hero.title,
        heroImageFraming: updated.hero.framing,
        aboutImageUrl: updated.about.imageUrl,
        aboutDescription: updated.about.description,
        aboutImageFraming: updated.about.framing,
        studioName: updated.studio.name,
        studioLocation: content.studio.location,
        studioEmail: content.studio.email,
        instagramHandle: "estudio.luz",
      });
      return saveResponse;
    }
    return Response.json(content);
  });
  vi.stubGlobal("fetch", fetchMock);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);

  try {
    await act(async () => root.render(<SiteContentManager />));
    const form = container.querySelector("form");
    await act(async () => changeValue("studio-name", "Estúdio provisório"));
    expect(form?.dataset.dirty).toBe("true");
    await act(async () => changeValue("studio-name", content.studio.name));
    expect(form?.dataset.dirty).toBe("false");

    for (const scope of ["hero", "about"] as const) {
      const photo = getPreview(scope);
      const frame = photo.parentElement!;
      const editor = frame.parentElement!;
      const button = (label: string) => Array.from(editor.querySelectorAll("button"))
        .find((element) => element.textContent?.trim() === label)!;
      const ratio = editor.querySelector("select")!;
      expect(ratio.value).toBe(scope);
      Object.defineProperties(photo, {
        naturalWidth: { value: 600 },
        naturalHeight: { value: 600 },
      });
      await act(async () => photo.dispatchEvent(new Event("load")));
      await act(async () => {
        ratio.value = "original";
        ratio.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(frame.style.aspectRatio).toBe("1 / 1");
      await act(async () => {
        ratio.value = scope;
        ratio.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await act(async () => button("Ajustar à área").click());
      await act(async () => button("Retrato").click());
      expect(photo.style.objectPosition).toBe("50% 30%");
      await act(async () => changeValue(scope + "-image-focusY", "50"));
      await act(async () => changeValue(scope + "-image-zoom", "2"));
      expect(photo.style.transform).toBe("scale(2)");
      expect(editor.querySelector("output")?.textContent).toBe("2,0x");

      vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 240));
      frame.setPointerCapture = vi.fn();
      function pointer(type: string, x: number, y: number) {
        const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
        Object.defineProperty(event, "pointerId", { value: 1 });
        frame.dispatchEvent(event);
      }
      await act(async () => pointer("pointerdown", 100, 100));
      await act(async () => pointer("pointermove", 136, 52));
      expect(photo.style.objectPosition).toBe("30% 70%");
      expect(container.querySelector<HTMLInputElement>('[name="' + scope + '-image-focusX"]')?.value).toBe("30");
      await act(async () => pointer("pointerup", 136, 52));
      await act(async () => pointer("pointermove", 200, 200));
      expect(photo.style.objectPosition).toBe("30% 70%");

      const input = container.querySelector<HTMLInputElement>('[name="' + scope + '-image-upload"]')!;
      const file = new File(["photo"], scope + ".jpg", { type: "image/jpeg" });
      await act(async () => {
        Object.defineProperty(input, "files", { value: [file] });
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await act(async () => clickDialogButton(container, "Confirmar"));
      expect(getPreview(scope).style.objectPosition).toBe("30% 70%");
      expect(getPreview(scope).style.transform).toBe("scale(2)");
    }

    function getPreview(scope: "hero" | "about") {
      const label = scope === "hero" ? "Hero" : "Sobre";
      return container.querySelector<HTMLImageElement>('img[alt="Prévia da imagem do ' + label + '"]')!;
    }

    const aboutEditor = getPreview("about").parentElement!.parentElement!;
    const reset = Array.from(aboutEditor.querySelectorAll("button"))
      .find((button) => button.textContent?.trim() === "Resetar 1x / Centro")!;
    await act(async () => reset.click());
    expect(getPreview("about").style.objectPosition).toBe("50% 50%");
    expect(getPreview("about").style.transform).toBe("scale(1)");
    expect(getPreview("about").style.objectFit).toBe("contain");

    function changeValue(name: string, value: string) {
      const field = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!;
      const setValue = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!;
      setValue.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }

    const instagram = container.querySelector<HTMLInputElement>('[name="instagram-handle"]')!;
    const submitButtons = container.querySelectorAll<HTMLButtonElement>('button[type="submit"]');
    expect(submitButtons).toHaveLength(1);
    const [submit] = submitButtons;
    const patches = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH");

    await act(async () => {
      changeValue("hero-title", " Hero atualizado ");
      changeValue("about-description", "Sobre atualizado");
      changeValue("studio-name", "Estúdio Luz");
      changeValue("instagram-handle", "@estudio.luz");
    });
    expect(container.textContent).toContain("https://instagram.com/estudio.luz");

    await act(async () => submit.click());
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain("Salvar conteúdo da vitrine");
    expect(patches()).toHaveLength(0);
    await act(async () => clickDialogButton(container, "Cancelar"));
    expect(patches()).toHaveLength(0);

    await act(async () => submit.click());
    await act(async () => {
      clickDialogButton(container, "Confirmar");
      clickDialogButton(container, "Confirmar");
    });
    expect(patches()).toHaveLength(1);
    expect(submit.disabled).toBe(true);
    expect(container.querySelector<HTMLFieldSetElement>("fieldset")?.disabled).toBe(true);

    await act(async () => finishSave(Response.json(updated)));
    expect(patches()).toHaveLength(1);
    expect(submit.disabled).toBe(false);
    expect(form?.dataset.dirty).toBe("false");
    expect(instagram.value).toBe("estudio.luz");
    expect(container.querySelector<HTMLInputElement>('[name="hero-title"]')?.value).toBe(updated.hero.title);
    expect(container.querySelector<HTMLTextAreaElement>('[name="about-description"]')?.value).toBe(updated.about.description);
    expect(container.querySelector('img[alt="Prévia da imagem do Hero"]')?.getAttribute("src")).toBe(updated.hero.imageUrl);
    expect(container.querySelector('img[alt="Prévia da imagem do Sobre"]')?.getAttribute("src")).toBe(updated.about.imageUrl);
    expect(getPreview("hero").style.objectPosition).toBe("30% 70%");
    expect(getPreview("about").style.objectPosition).toBe("50% 50%");
    expect(router.refresh).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
