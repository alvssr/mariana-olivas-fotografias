import { describe, expect, it } from "vitest";
import {
  instagramLinkPreview,
  siteContentFormFromContent,
  validateStudioDetailsForm,
  validateSiteContentForm,
} from "@/presentation/components/admin/content/site-content-form";

const baseForm = {
  heroImageUrl: "",
  heroImageAlt: "",
  heroKicker: "",
  heroTitle: "",
  heroDescription: "",
  heroPrimaryCtaLabel: "",
  heroSecondaryCtaLabel: "",
  aboutImageUrl: "",
  aboutImageAlt: "",
  aboutDescription: "",
};

describe("formulário de Sobre e Hero", () => {
  it("converte o conteúdo resolvido para o formulário", () => {
    const form = siteContentFormFromContent({
      hero: {
        imageUrl: "/api/media/site/uploads/hero.jpg",
        imageAlt: "Hero alt",
        kicker: "Kicker",
        title: "Título",
        description: "Descrição",
        primaryCtaLabel: "CTA 1",
        secondaryCtaLabel: "CTA 2",
      },
      about: {
        imageUrl: "/api/media/site/uploads/sobre.jpg",
        imageAlt: "Sobre alt",
        description: "Sobre",
      },
      studio: {
        name: "Estúdio Luz",
        location: "Cuiabá, MT",
        email: "oi@estudioluz.com.br",
        instagramHandle: "estudio.luz",
      },
      updatedAt: "2026-05-01T12:00:00.000Z",
    });

    expect(form).toEqual({
      heroImageUrl: "/api/media/site/uploads/hero.jpg",
      heroImageAlt: "Hero alt",
      heroKicker: "Kicker",
      heroTitle: "Título",
      heroDescription: "Descrição",
      heroPrimaryCtaLabel: "CTA 1",
      heroSecondaryCtaLabel: "CTA 2",
      aboutImageUrl: "/api/media/site/uploads/sobre.jpg",
      aboutImageAlt: "Sobre alt",
      aboutDescription: "Sobre",
    });
  });

  it("normaliza o payload e converte imagem vazia em null (fallback)", () => {
    const validated = validateSiteContentForm({
      ...baseForm,
      heroImageUrl: "  /api/media/site/uploads/hero.jpg  ",
      heroKicker: "  São Paulo  ",
      heroTitle: "  Título  ",
      heroPrimaryCtaLabel: "  Solicitar  ",
      aboutImageUrl: "   ",
      aboutDescription: "  Sobre editado  ",
    });

    expect(validated).toMatchObject({
      payload: {
        heroImageUrl: "/api/media/site/uploads/hero.jpg",
        heroKicker: "São Paulo",
        heroTitle: "Título",
        heroPrimaryCtaLabel: "Solicitar",
        aboutImageUrl: null,
        aboutDescription: "Sobre editado",
      },
    });
  });

  it("rejeita URLs inválidas e textos acima do limite", () => {
    expect(
      validateSiteContentForm({ ...baseForm, heroImageUrl: "ftp://cdn.test/a.jpg" }),
    ).toMatchObject({ error: expect.stringContaining("Hero") });
    expect(
      validateSiteContentForm({
        ...baseForm,
        aboutImageUrl: "/api/media/site/../secret.jpg",
      }),
    ).toMatchObject({ error: expect.stringContaining("Sobre") });
    expect(
      validateSiteContentForm({ ...baseForm, heroTitle: "x".repeat(301) }),
    ).toMatchObject({ error: expect.stringContaining("título") });
  });
});

it("normaliza os dados do estúdio e usa o mesmo usuário na prévia do link", () => {
  const form = {
    studioName: "  Estúdio Luz  ",
    studioLocation: "Cuiabá, MT",
    studioEmail: "oi@estudioluz.com.br",
    instagramHandle: " @estudio.luz ",
  };
  expect(validateStudioDetailsForm(form)).toEqual({
    payload: { ...form, studioName: "Estúdio Luz", instagramHandle: "estudio.luz" },
  });
  expect(instagramLinkPreview(form.instagramHandle)).toBe("https://instagram.com/estudio.luz");
  expect(instagramLinkPreview("")).toBe("https://instagram.com/marianaolivasfoto");
  expect(instagramLinkPreview("https://example.com")).toBeNull();
});
