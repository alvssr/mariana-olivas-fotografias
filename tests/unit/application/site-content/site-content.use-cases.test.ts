import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { updateSiteContentInputSchema } from "@/application/dtos/site-content";
import { SITE_CONTENT_LIMITS } from "@/domain/entities/site-content";
import { GetAdminSiteContentUseCase } from "@/application/use-cases/site-content/get-admin-site-content.use-case";
import { GetPublicSiteContentUseCase } from "@/application/use-cases/site-content/get-public-site-content.use-case";
import { UpdateSiteContentUseCase } from "@/application/use-cases/site-content/update-site-content.use-case";
import { DEFAULT_SITE_CONTENT } from "@/application/use-cases/site-content/site-content-defaults";
import { aSiteContent, createHarness } from "../../../support/in-memory";

function setup() {
  const harness = createHarness();
  const deps = {
    siteContent: harness.repositories.siteContent,
    logger: harness.logger,
    now: harness.now,
  };
  return { harness, deps };
}

describe("conteúdo da vitrine (Hero e Sobre)", () => {
  it("usa fallback com os valores atuais quando nada foi editado", async () => {
    const { deps } = setup();
    const useCase = new GetPublicSiteContentUseCase(deps);

    expect(await useCase.execute()).toEqual({
      hero: {
        imageUrl: DEFAULT_SITE_CONTENT.hero.imageUrl,
        imageAlt: DEFAULT_SITE_CONTENT.hero.imageAlt,
        kicker: DEFAULT_SITE_CONTENT.hero.kicker,
        title: DEFAULT_SITE_CONTENT.hero.title,
        description: DEFAULT_SITE_CONTENT.hero.description,
        primaryCtaLabel: DEFAULT_SITE_CONTENT.hero.primaryCtaLabel,
        secondaryCtaLabel: DEFAULT_SITE_CONTENT.hero.secondaryCtaLabel,
      },
      about: {
        imageUrl: DEFAULT_SITE_CONTENT.about.imageUrl,
        imageAlt: DEFAULT_SITE_CONTENT.about.imageAlt,
        description: DEFAULT_SITE_CONTENT.about.description,
      },
      studio: DEFAULT_SITE_CONTENT.studio,
      updatedAt: null,
    });
  });

  it("persiste Hero e Sobre e reflete na vitrine pública e no admin", async () => {
    const { harness, deps } = setup();
    const update = new UpdateSiteContentUseCase(deps);

    const saved = await update.execute({
      heroImageUrl: "  /api/media/site/uploads/hero.jpg  ",
      heroImageAlt: "  Casal ao entardecer  ",
      heroKicker: "  Cuiabá · Mato Grosso  ",
      heroTitle: "  Luz natural que permanece  ",
      heroDescription: "  Ensaio editorial sem pressa.  ",
      heroPrimaryCtaLabel: "  Pedir orçamento  ",
      heroSecondaryCtaLabel: "  Ver portfólio  ",
      aboutImageUrl: "/api/media/site/uploads/sobre.jpg",
      aboutImageAlt: "Retrato da fotógrafa no estúdio",
      aboutDescription:
        "  Primeiro parágrafo do Sobre.\n\nSegundo parágrafo do Sobre.  ",
    });

    expect(saved).toEqual({
      hero: {
        imageUrl: "/api/media/site/uploads/hero.jpg",
        imageAlt: "Casal ao entardecer",
        kicker: "Cuiabá · Mato Grosso",
        title: "Luz natural que permanece",
        description: "Ensaio editorial sem pressa.",
        primaryCtaLabel: "Pedir orçamento",
        secondaryCtaLabel: "Ver portfólio",
      },
      about: {
        imageUrl: "/api/media/site/uploads/sobre.jpg",
        imageAlt: "Retrato da fotógrafa no estúdio",
        description: "Primeiro parágrafo do Sobre.\n\nSegundo parágrafo do Sobre.",
      },
      studio: DEFAULT_SITE_CONTENT.studio,
      updatedAt: harness.now().toISOString(),
    });

    const stored = await harness.repositories.siteContent.get();
    expect(stored?.heroTitle).toBe("Luz natural que permanece");
    expect(stored?.aboutDescription).toContain("Segundo parágrafo");
    expect(harness.logger.has("info", "admin.site-content.updated")).toBe(true);

    const publicView = await new GetPublicSiteContentUseCase(deps).execute();
    const adminView = await new GetAdminSiteContentUseCase(deps).execute();
    expect(publicView).toEqual(saved);
    expect(adminView).toEqual(saved);
  });

  it("mantém campos não enviados e aplica fallback quando um campo fica vazio", async () => {
    const { harness, deps } = setup();
    harness.repositories.siteContent.seed(
      aSiteContent({
        heroTitle: "Título customizado",
        heroKicker: "Kicker customizado",
        aboutDescription: "Descrição customizada",
      }),
    );
    const update = new UpdateSiteContentUseCase(deps);

    const partial = await update.execute({ heroTitle: "Novo título" });
    expect(partial.hero.title).toBe("Novo título");
    expect(partial.hero.kicker).toBe("Kicker customizado");
    expect(partial.about.description).toBe("Descrição customizada");

    const cleared = await update.execute({
      heroImageUrl: null,
      aboutImageUrl: "",
      heroTitle: "   ",
    });
    expect(cleared.hero.title).toBe(DEFAULT_SITE_CONTENT.hero.title);
    expect(cleared.hero.imageUrl).toBe(DEFAULT_SITE_CONTENT.hero.imageUrl);
    expect(cleared.about.imageUrl).toBe(DEFAULT_SITE_CONTENT.about.imageUrl);
  });

  it.each(["estudio.foto", "  @estudio.foto  "])("normaliza o Instagram %s", (instagramHandle) => {
    expect(updateSiteContentInputSchema.parse({ instagramHandle })).toEqual({
      instagramHandle: "estudio.foto",
    });
  });

  it.each([
    { studioName: "x".repeat(SITE_CONTENT_LIMITS.studioName + 1) },
    { studioLocation: "x".repeat(SITE_CONTENT_LIMITS.studioLocation + 1) },
    { studioEmail: "sem-arroba" },
    { instagramHandle: "x".repeat(SITE_CONTENT_LIMITS.instagramHandle + 1) },
    { instagramHandle: "@@estudio" },
    { instagramHandle: "@" },
    { instagramHandle: "estudio/redirect" },
    { instagramHandle: ".." },
  ])("rejeita dados do estúdio inválidos %j", (input) => {
    expect(updateSiteContentInputSchema.safeParse(input).success).toBe(false);
  });

  it("aplica fallback por campo após limpar uma personalização", async () => {
    const { deps } = setup();
    const update = new UpdateSiteContentUseCase(deps);
    await update.execute({ studioName: "Estúdio novo", studioEmail: "foto@example.com" });

    const saved = await update.execute({ studioEmail: "  " });

    expect(saved.studio).toEqual({ ...DEFAULT_SITE_CONTENT.studio, name: "Estúdio novo" });
  });

  it("rejeita payload vazio, URLs inválidas e textos acima do limite", async () => {
    const { harness, deps } = setup();
    const update = new UpdateSiteContentUseCase(deps);

    await expect(update.execute({})).rejects.toBeInstanceOf(ZodError);
    await expect(
      update.execute({ heroImageUrl: "ftp://cdn.test/hero.jpg" }),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      update.execute({ aboutDescription: "x".repeat(2001) }),
    ).rejects.toBeInstanceOf(ZodError);
    expect(await harness.repositories.siteContent.get()).toBeNull();
  });
});
