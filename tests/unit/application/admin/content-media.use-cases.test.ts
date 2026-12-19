import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import {
  InvalidUploadError,
  NotFoundError,
} from "@/application/errors/application-error";
import { CreatePortfolioCollectionUseCase } from "@/application/use-cases/admin/create-portfolio-collection.use-case";
import { CreatePortfolioItemUseCase } from "@/application/use-cases/admin/create-portfolio-item.use-case";
import { DeletePortfolioCollectionUseCase } from "@/application/use-cases/admin/delete-portfolio-collection.use-case";
import { ListAdminPortfolioCollectionsUseCase } from "@/application/use-cases/admin/list-admin-portfolio-collections.use-case";
import { RequestContentImageUploadUseCase } from "@/application/use-cases/admin/request-content-image-upload.use-case";
import { UpdatePortfolioCollectionUseCase } from "@/application/use-cases/admin/update-portfolio-collection.use-case";
import { UpdatePortfolioItemUseCase } from "@/application/use-cases/admin/update-portfolio-item.use-case";
import { ListPublishedPortfolioUseCase } from "@/application/use-cases/portfolio/list-published-portfolio.use-case";
import { ListPublishedPortfolioCollectionsUseCase } from "@/application/use-cases/portfolio/list-published-portfolio-collections.use-case";
import { ListPublishedTestimonialsUseCase } from "@/application/use-cases/testimonials/list-published-testimonials.use-case";
import {
  aPortfolioCollection,
  aPortfolioItem,
  aTestimonial,
  createHarness,
} from "../../../support/in-memory";

function setup() {
  const harness = createHarness();
  const deps = {
    portfolio: harness.repositories.portfolio,
    portfolioCollections: harness.repositories.portfolioCollections,
    testimonials: harness.repositories.testimonials,
    storage: harness.storage,
    logger: harness.logger,
    idFactory: harness.idFactory,
  };
  return { harness, deps };
}

describe("portfólio com múltiplas imagens (admin)", () => {
  it("cria ensaio com galeria de imagens, capa explícita e coleção", async () => {
    const { harness, deps } = setup();
    harness.repositories.portfolioCollections.seed(aPortfolioCollection());
    const useCase = new CreatePortfolioItemUseCase(deps);

    const output = await useCase.execute({
      title: "Ensaio de casamento",
      category: "Casamentos",
      imageUrl: "https://cdn.test/b.jpg",
      images: [
        "https://cdn.test/a.jpg",
        "https://cdn.test/b.jpg",
      ],
      collectionId: "collection-1",
      description: "Luz natural",
      published: true,
    });

    expect(output).toMatchObject({
      imageUrl: "https://cdn.test/b.jpg",
      images: ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg"],
      collectionId: "collection-1",
    });
    const saved = await harness.repositories.portfolio.findById(output.id);
    expect(saved?.images).toEqual([
      "https://cdn.test/a.jpg",
      "https://cdn.test/b.jpg",
    ]);
  });

  it("rejeita capa fora da galeria e coleção inexistente", async () => {
    const { deps } = setup();
    const useCase = new CreatePortfolioItemUseCase(deps);

    await expect(
      useCase.execute({
        title: "Ensaio",
        category: "Casamentos",
        imageUrl: "https://cdn.test/capa.jpg",
        images: ["https://cdn.test/a.jpg"],
      }),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      useCase.execute({
        title: "Ensaio",
        category: "Casamentos",
        images: ["https://cdn.test/a.jpg"],
        collectionId: "inexistente",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("reordena, remove imagens e troca a capa na edição", async () => {
    const { harness, deps } = setup();
    harness.repositories.portfolio.seed(
      aPortfolioItem({
        id: "portfolio-1",
        imageUrl: "https://cdn.test/a.jpg",
        images: [
          "https://cdn.test/a.jpg",
          "https://cdn.test/b.jpg",
          "https://cdn.test/c.jpg",
        ],
      }),
    );
    const useCase = new UpdatePortfolioItemUseCase(deps);

    const output = await useCase.execute({
      itemId: "portfolio-1",
      imageUrl: "https://cdn.test/c.jpg",
      images: [
        "https://cdn.test/c.jpg",
        "https://cdn.test/a.jpg",
        "https://cdn.test/b.jpg",
      ],
      collectionId: null,
    });
    expect(output).toMatchObject({
      imageUrl: "https://cdn.test/c.jpg",
      images: [
        "https://cdn.test/c.jpg",
        "https://cdn.test/a.jpg",
        "https://cdn.test/b.jpg",
      ],
      collectionId: null,
    });

    const removed = await useCase.execute({
      itemId: "portfolio-1",
      images: ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg"],
    });
    expect(removed.imageUrl).toBe("https://cdn.test/a.jpg");
    expect(removed.images).toEqual([
      "https://cdn.test/a.jpg",
      "https://cdn.test/b.jpg",
    ]);
  });
});

describe("coleções do portfólio (admin)", () => {
  it("cria, edita, lista e exclui coleção desvinculando ensaios", async () => {
    const { harness, deps } = setup();
    const create = new CreatePortfolioCollectionUseCase(deps);
    const created = await create.execute({
      name: "  Gastronomia  ",
      description: "  Ensaios de cozinha autoral  ",
      coverImageUrl: "/api/media/portfolio/uploads/capa.jpg",
      published: true,
      sortOrder: 1,
    });
    expect(created).toMatchObject({
      name: "Gastronomia",
      description: "Ensaios de cozinha autoral",
      coverImageUrl: "/api/media/portfolio/uploads/capa.jpg",
      published: true,
      sortOrder: 1,
    });

    const update = new UpdatePortfolioCollectionUseCase(deps);
    const updated = await update.execute({
      collectionId: created.id,
      name: "Gastronomia Autoral",
      coverImageUrl: null,
      sortOrder: 3,
    });
    expect(updated).toMatchObject({
      id: created.id,
      name: "Gastronomia Autoral",
      coverImageUrl: null,
      sortOrder: 3,
    });

    const list = new ListAdminPortfolioCollectionsUseCase(deps);
    expect((await list.execute()).items).toHaveLength(1);

    harness.repositories.portfolio.seed(
      aPortfolioItem({ id: "portfolio-1", collectionId: created.id }),
    );
    const remove = new DeletePortfolioCollectionUseCase(deps);
    await expect(
      remove.execute({ collectionId: created.id }),
    ).resolves.toEqual({ id: created.id });
    expect(
      await harness.repositories.portfolioCollections.findById(created.id),
    ).toBeNull();
    const detached = await harness.repositories.portfolio.findById(
      "portfolio-1",
    );
    expect(detached?.collectionId).toBeNull();

    await expect(
      remove.execute({ collectionId: created.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejeita nome curto e atualização sem campos", async () => {
    const { deps } = setup();
    const create = new CreatePortfolioCollectionUseCase(deps);
    await expect(create.execute({ name: "A" })).rejects.toBeInstanceOf(
      ZodError,
    );
    const update = new UpdatePortfolioCollectionUseCase(deps);
    await expect(
      update.execute({ collectionId: "inexistente" }),
    ).rejects.toBeInstanceOf(ZodError);
  });
});

describe("upload de imagens editoriais", () => {
  it("gera tickets assinados com caminho público interno", async () => {
    const { harness, deps } = setup();
    const upload = new RequestContentImageUploadUseCase(deps);

    const output = await upload.execute({
      scope: "portfolio",
      files: [
        {
          fileName: "Ensaio Casamento.jpg",
          contentType: "image/jpeg",
          sizeBytes: 2048,
        },
      ],
    });

    expect(output.uploads).toHaveLength(1);
    const [ticket] = output.uploads;
    expect(ticket?.key).toMatch(/^portfolio\/uploads\/content-image-\d+-Ensaio_Casamento\.jpg$/);
    expect(ticket?.publicUrl).toBe(`/api/media/${ticket?.key}`);
    expect(ticket?.uploadUrl).toContain(ticket?.key);
    expect(harness.storage.uploads[0]?.key).toBe(ticket?.key);
  });

  it("separa prefixo de depoimentos e rejeita formato não suportado", async () => {
    const { deps } = setup();
    const upload = new RequestContentImageUploadUseCase(deps);

    const output = await upload.execute({
      scope: "testimonial",
      files: [
        { fileName: "ref.webp", contentType: "image/webp" },
      ],
    });
    expect(output.uploads[0]?.key).toMatch(/^testimonials\/uploads\//);

    const siteUpload = await upload.execute({
      scope: "hero",
      files: [{ fileName: "hero..jpg", contentType: "image/jpeg" }],
    });
    expect(siteUpload.uploads[0]?.key).toMatch(/^site\/uploads\/[^/]+-hero\.jpg$/);

    await expect(
      upload.execute({
        scope: "portfolio",
        files: [{ fileName: "arquivo.pdf", contentType: "application/pdf" }],
      }),
    ).rejects.toBeInstanceOf(InvalidUploadError);
  });
});

describe("vitrine pública de portfólio e depoimentos", () => {
  it("lista ensaios publicados com imagens e coleções com capa explícita ou fallback", async () => {
    const { harness, deps } = setup();
    harness.repositories.portfolioCollections.seed(
      aPortfolioCollection({
        id: "collection-a",
        name: "Casamentos",
        coverImageUrl: "https://cdn.test/capa-a.jpg",
        sortOrder: 1,
      }),
      aPortfolioCollection({
        id: "collection-b",
        name: "Gestações",
        coverImageUrl: null,
        sortOrder: 2,
      }),
      aPortfolioCollection({
        id: "collection-draft",
        name: "Rascunho",
        published: false,
      }),
    );
    harness.repositories.portfolio.seed(
      aPortfolioItem({
        id: "portfolio-a",
        collectionId: "collection-a",
        imageUrl: "https://cdn.test/a-cover.jpg",
        images: [
          "https://cdn.test/a-cover.jpg",
          "https://cdn.test/a-2.jpg",
        ],
      }),
      aPortfolioItem({
        id: "portfolio-b",
        collectionId: "collection-b",
        imageUrl: "https://cdn.test/b-cover.jpg",
        images: ["https://cdn.test/b-cover.jpg"],
      }),
      aPortfolioItem({
        id: "portfolio-b-draft",
        collectionId: "collection-b",
        published: false,
        imageUrl: "https://cdn.test/b-draft.jpg",
      }),
    );

    const list = new ListPublishedPortfolioUseCase(deps);
    const output = await list.execute({ limit: 10 });

    expect(output.items.map((item) => item.id)).toEqual([
      "portfolio-a",
      "portfolio-b",
    ]);
    expect(output.items[0]?.images).toEqual([
      "https://cdn.test/a-cover.jpg",
      "https://cdn.test/a-2.jpg",
    ]);
    expect(output.collections).toEqual([
      {
        id: "collection-a",
        name: "Casamentos",
        description: "Cerimônias íntimas e elopements",
        coverImageUrl: "https://cdn.test/capa-a.jpg",
        itemCount: 1,
        sortOrder: 1,
      },
      {
        id: "collection-b",
        name: "Gestações",
        description: "Cerimônias íntimas e elopements",
        coverImageUrl: "https://cdn.test/b-cover.jpg",
        itemCount: 1,
        sortOrder: 2,
      },
    ]);

    const filtered = await list.execute({
      collectionId: "collection-b",
      limit: 10,
    });
    expect(filtered.items.map((item) => item.id)).toEqual(["portfolio-b"]);

    const collections = new ListPublishedPortfolioCollectionsUseCase(deps);
    expect((await collections.execute()).items).toHaveLength(2);
  });

  it("lista somente depoimentos publicados, respeitando ordem e limite", async () => {
    const { harness, deps } = setup();
    harness.repositories.testimonials.seed(
      aTestimonial({
        id: "t-b",
        sortOrder: 2,
        imageUrl: "/api/media/testimonials/uploads/ref.jpg",
      }),
      aTestimonial({
        id: "t-a",
        sortOrder: 1,
        imageUrl: null,
      }),
      aTestimonial({
        id: "t-draft",
        sortOrder: 0,
        published: false,
        imageUrl: "https://cdn.test/draft.jpg",
      }),
    );

    const list = new ListPublishedTestimonialsUseCase(deps);
    const output = await list.execute({ limit: 1 });
    expect(output.items).toHaveLength(1);
    expect(output.items[0]).toMatchObject({
      id: "t-a",
      imageUrl: null,
    });

    const all = await list.execute({ limit: 10 });
    expect(all.items.map((item) => item.id)).toEqual(["t-a", "t-b"]);
    expect(all.items[1]?.imageUrl).toBe(
      "/api/media/testimonials/uploads/ref.jpg",
    );
  });
});
