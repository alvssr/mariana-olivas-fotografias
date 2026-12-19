import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { NotFoundError } from "@/application/errors/application-error";
import { CreatePortfolioItemUseCase } from "@/application/use-cases/admin/create-portfolio-item.use-case";
import { CreateTestimonialUseCase } from "@/application/use-cases/admin/create-testimonial.use-case";
import { DeletePortfolioItemUseCase } from "@/application/use-cases/admin/delete-portfolio-item.use-case";
import { DeleteTestimonialUseCase } from "@/application/use-cases/admin/delete-testimonial.use-case";
import { ListAdminPortfolioUseCase } from "@/application/use-cases/admin/list-admin-portfolio.use-case";
import { ListAdminTestimonialsUseCase } from "@/application/use-cases/admin/list-admin-testimonials.use-case";
import { UpdatePortfolioItemUseCase } from "@/application/use-cases/admin/update-portfolio-item.use-case";
import { UpdateTestimonialUseCase } from "@/application/use-cases/admin/update-testimonial.use-case";
import {
  aPortfolioItem,
  aTestimonial,
  createHarness,
} from "../../../support/in-memory";

function portfolioSetup() {
  const harness = createHarness();
  const deps = {
    portfolio: harness.repositories.portfolio,
    logger: harness.logger,
    idFactory: harness.idFactory,
  };
  return { harness, deps };
}

function testimonialSetup() {
  const harness = createHarness();
  const deps = {
    testimonials: harness.repositories.testimonials,
    logger: harness.logger,
    idFactory: harness.idFactory,
  };
  return { harness, deps };
}

describe("portfólio (admin)", () => {
  it("cria item com todos os campos curatoriais", async () => {
    const { harness, deps } = portfolioSetup();
    const useCase = new CreatePortfolioItemUseCase(deps);

    const output = await useCase.execute({
      title: "  Ensaio editorial  ",
      category: "  Editorial  ",
      imageUrl: "https://cdn.test/ensaio.jpg",
      description: "  Luz natural  ",
      featured: true,
      published: true,
      sortOrder: 2,
    });

    expect(output).toMatchObject({
      title: "Ensaio editorial",
      category: "Editorial",
      imageUrl: "https://cdn.test/ensaio.jpg",
      description: "Luz natural",
      featured: true,
      published: true,
      sortOrder: 2,
    });
    const saved = await harness.repositories.portfolio.findById(output.id);
    expect(saved?.published).toBe(true);
    expect(harness.logger.entries.at(-1)?.message).toBe("admin.portfolio.created");
  });

  it("rejeita criação com campos obrigatórios inválidos", async () => {
    const { harness, deps } = portfolioSetup();
    const useCase = new CreatePortfolioItemUseCase(deps);

    await expect(
      useCase.execute({
        title: "a",
        category: "Editorial",
        imageUrl: "https://cdn.test/ensaio.jpg",
      }),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      useCase.execute({
        title: "Ensaio",
        category: "Editorial",
        imageUrl: "não-é-url",
      }),
    ).rejects.toBeInstanceOf(ZodError);
    expect(await harness.repositories.portfolio.listAll()).toHaveLength(0);
  });

  it("edita item existente", async () => {
    const { harness, deps } = portfolioSetup();
    harness.repositories.portfolio.seed(aPortfolioItem());
    const useCase = new UpdatePortfolioItemUseCase(deps);

    const output = await useCase.execute({
      itemId: "portfolio-1",
      title: "Novo título",
      published: false,
      featured: true,
      sortOrder: 7,
    });

    expect(output).toMatchObject({
      id: "portfolio-1",
      title: "Novo título",
      published: false,
      featured: true,
      sortOrder: 7,
    });
    const saved = await harness.repositories.portfolio.findById("portfolio-1");
    expect(saved?.title).toBe("Novo título");
  });

  it("exige ao menos um campo na edição e item existente", async () => {
    const { harness, deps } = portfolioSetup();
    harness.repositories.portfolio.seed(aPortfolioItem());
    const useCase = new UpdatePortfolioItemUseCase(deps);

    await expect(useCase.execute({ itemId: "portfolio-1" })).rejects.toBeInstanceOf(
      ZodError,
    );
    await expect(
      useCase.execute({ itemId: "inexistente", title: "Título" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("lista todos os itens, inclusive rascunhos, por ordem", async () => {
    const { harness, deps } = portfolioSetup();
    harness.repositories.portfolio.seed(
      aPortfolioItem({ id: "b", sortOrder: 2 }),
      aPortfolioItem({ id: "a", sortOrder: 1 }),
      aPortfolioItem({ id: "rascunho", published: false, sortOrder: 0 }),
    );
    const useCase = new ListAdminPortfolioUseCase(deps);

    const output = await useCase.execute();

    expect(output.items.map((item) => item.id)).toEqual([
      "rascunho",
      "a",
      "b",
    ]);
  });

  it("remove item existente e reporta ausente", async () => {
    const { harness, deps } = portfolioSetup();
    harness.repositories.portfolio.seed(aPortfolioItem());
    const useCase = new DeletePortfolioItemUseCase(deps);

    await expect(useCase.execute({ itemId: "portfolio-1" })).resolves.toEqual({
      id: "portfolio-1",
    });
    expect(await harness.repositories.portfolio.findById("portfolio-1")).toBeNull();
    await expect(useCase.execute({ itemId: "portfolio-1" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("depoimentos (admin)", () => {
  it("cria depoimento com nota, destaque e publicação", async () => {
    const { harness, deps } = testimonialSetup();
    const useCase = new CreateTestimonialUseCase(deps);

    const output = await useCase.execute({
      clientName: "  Camila Ferreira  ",
      content: "  Um ensaio conduzido com muita escuta e cuidado.  ",
      rating: 5,
      featured: true,
      published: true,
      sortOrder: 1,
    });

    expect(output).toMatchObject({
      clientName: "Camila Ferreira",
      content: "Um ensaio conduzido com muita escuta e cuidado.",
      rating: 5,
      featured: true,
      published: true,
      sortOrder: 1,
    });
    expect(
      await harness.repositories.testimonials.findById(output.id),
    ).not.toBeNull();
    expect(harness.logger.entries.at(-1)?.message).toBe(
      "admin.testimonial.created",
    );
  });

  it("omite nota quando não informada e valida conteúdo curto", async () => {
    const { deps } = testimonialSetup();
    const useCase = new CreateTestimonialUseCase(deps);

    const output = await useCase.execute({
      clientName: "Ana",
      content: "Relato suficientemente longo para publicar.",
    });
    expect(output.rating).toBeNull();

    await expect(
      useCase.execute({ clientName: "Ana", content: "curto" }),
    ).rejects.toBeInstanceOf(ZodError);
  });

  it("edita depoimento existente", async () => {
    const { harness, deps } = testimonialSetup();
    harness.repositories.testimonials.seed(aTestimonial());
    const useCase = new UpdateTestimonialUseCase(deps);

    const output = await useCase.execute({
      testimonialId: "testimonial-1",
      clientName: "Ana Souza",
      rating: null,
      published: false,
      sortOrder: 4,
    });

    expect(output).toMatchObject({
      id: "testimonial-1",
      clientName: "Ana Souza",
      rating: null,
      published: false,
      sortOrder: 4,
    });
  });

  it("exige ao menos um campo na edição e depoimento existente", async () => {
    const { harness, deps } = testimonialSetup();
    harness.repositories.testimonials.seed(aTestimonial());
    const useCase = new UpdateTestimonialUseCase(deps);

    await expect(
      useCase.execute({ testimonialId: "testimonial-1" }),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      useCase.execute({ testimonialId: "inexistente", published: true }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("lista depoimentos por ordem, incluindo rascunhos", async () => {
    const { harness, deps } = testimonialSetup();
    harness.repositories.testimonials.seed(
      aTestimonial({ id: "b", sortOrder: 2 }),
      aTestimonial({ id: "a", sortOrder: 1 }),
      aTestimonial({ id: "rascunho", published: false, sortOrder: 0 }),
    );
    const useCase = new ListAdminTestimonialsUseCase(deps);

    const output = await useCase.execute();

    expect(output.items.map((item) => item.id)).toEqual([
      "rascunho",
      "a",
      "b",
    ]);
  });

  it("remove depoimento existente e reporta ausente", async () => {
    const { harness, deps } = testimonialSetup();
    harness.repositories.testimonials.seed(aTestimonial());
    const useCase = new DeleteTestimonialUseCase(deps);

    await expect(
      useCase.execute({ testimonialId: "testimonial-1" }),
    ).resolves.toEqual({ id: "testimonial-1" });
    expect(
      await harness.repositories.testimonials.findById("testimonial-1"),
    ).toBeNull();
    await expect(
      useCase.execute({ testimonialId: "testimonial-1" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
