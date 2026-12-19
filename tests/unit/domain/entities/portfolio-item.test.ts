import { describe, expect, it } from "vitest";
import { PortfolioItem } from "@/domain/entities/portfolio-item";
import { ValidationError } from "@/domain/errors/domain-error";

const base = {
  id: "portfolio-1",
  title: "Casamento ao ar livre",
  category: "Casamentos",
  imageUrl: "https://cdn.example.com/photo.jpg",
  createdAt: new Date("2026-01-01T10:00:00.000Z"),
};

describe("PortfolioItem", () => {
  it("cria item com defaults seguros (não publicado, não destacado)", () => {
    const item = PortfolioItem.create(base);
    expect(item.id).toBe("portfolio-1");
    expect(item.published).toBe(false);
    expect(item.featured).toBe(false);
    expect(item.description).toBe("");
  });

  it("normaliza descrição", () => {
    const item = PortfolioItem.create({ ...base, description: "  Editorial  " });
    expect(item.description).toBe("Editorial");
  });

  it("publica e despublica", () => {
    const item = PortfolioItem.create(base);
    item.publish();
    expect(item.published).toBe(true);
    item.unpublish();
    expect(item.published).toBe(false);
  });

  it("destaca e remove destaque", () => {
    const item = PortfolioItem.create(base);
    item.markFeatured();
    expect(item.featured).toBe(true);
    item.unmarkFeatured();
    expect(item.featured).toBe(false);
  });

  it("rejeita campos obrigatórios vazios", () => {
    expect(() => PortfolioItem.create({ ...base, title: "   " })).toThrow(
      ValidationError,
    );
    expect(() => PortfolioItem.create({ ...base, category: "" })).toThrow(
      ValidationError,
    );
    expect(() => PortfolioItem.create({ ...base, imageUrl: "" })).toThrow(
      ValidationError,
    );
  });

  it("rejeita data inválida", () => {
    expect(() =>
      PortfolioItem.create({ ...base, createdAt: new Date("invalida") }),
    ).toThrow(ValidationError);
  });

  it("não expõe referência mutável da data", () => {
    const item = PortfolioItem.create(base);
    const date = item.createdAt;
    date.setFullYear(1999);
    expect(item.createdAt.getUTCFullYear()).toBe(2026);
  });

  it("usa ordem zero por padrão e rejeita ordem negativa", () => {
    expect(PortfolioItem.create(base).sortOrder).toBe(0);
    expect(() => PortfolioItem.create({ ...base, sortOrder: -1 })).toThrow(
      ValidationError,
    );
  });

  it("atualiza metadados curatoriais preservando identidade e histórico", () => {
    const item = PortfolioItem.create(base);
    item.updateDetails({
      title: "  Novo título  ",
      category: "Gestantes",
      imageUrl: "https://cdn.example.com/new.jpg",
      description: "  Nova descrição  ",
      featured: true,
      published: true,
      sortOrder: 3,
    });

    expect(item.id).toBe("portfolio-1");
    expect(item.title).toBe("Novo título");
    expect(item.category).toBe("Gestantes");
    expect(item.imageUrl).toBe("https://cdn.example.com/new.jpg");
    expect(item.description).toBe("Nova descrição");
    expect(item.featured).toBe(true);
    expect(item.published).toBe(true);
    expect(item.sortOrder).toBe(3);
    expect(item.createdAt).toEqual(base.createdAt);
  });

  it("rejeita edição com campos obrigatórios vazios", () => {
    const item = PortfolioItem.create(base);
    expect(() => item.updateDetails({ title: "  " })).toThrow(ValidationError);
    expect(() => item.updateDetails({ category: "" })).toThrow(ValidationError);
    expect(() => item.updateDetails({ imageUrl: "" })).toThrow(ValidationError);
    expect(() => item.updateDetails({ sortOrder: -2 })).toThrow(ValidationError);
  });

  it("cria ensaio com múltiplas imagens ordenadas e valida a capa", () => {
    const item = PortfolioItem.create({
      ...base,
      images: [
        "https://cdn.example.com/a.jpg",
        "https://cdn.example.com/b.jpg",
        "https://cdn.example.com/a.jpg",
      ],
      imageUrl: "https://cdn.example.com/b.jpg",
      collectionId: "  collection-1  ",
    });
    expect(item.images).toEqual([
      "https://cdn.example.com/a.jpg",
      "https://cdn.example.com/b.jpg",
    ]);
    expect(item.imageUrl).toBe("https://cdn.example.com/b.jpg");
    expect(item.collectionId).toBe("collection-1");

    expect(() =>
      PortfolioItem.create({
        ...base,
        images: ["https://cdn.example.com/a.jpg"],
        imageUrl: "https://cdn.example.com/fora.jpg",
      }),
    ).toThrow(ValidationError);
    expect(() =>
      PortfolioItem.create({ ...base, images: [] }),
    ).not.toThrow();
  });

  it("reordena, remove imagens e escolhe nova capa ao editar", () => {
    const item = PortfolioItem.create({
      ...base,
      imageUrl: "https://cdn.example.com/a.jpg",
      images: [
        "https://cdn.example.com/a.jpg",
        "https://cdn.example.com/b.jpg",
        "https://cdn.example.com/c.jpg",
      ],
    });
    item.updateDetails({
      images: [
        "https://cdn.example.com/c.jpg",
        "https://cdn.example.com/a.jpg",
        "https://cdn.example.com/b.jpg",
      ],
      imageUrl: "https://cdn.example.com/c.jpg",
    });
    expect(item.images).toEqual([
      "https://cdn.example.com/c.jpg",
      "https://cdn.example.com/a.jpg",
      "https://cdn.example.com/b.jpg",
    ]);
    expect(item.imageUrl).toBe("https://cdn.example.com/c.jpg");

    item.updateDetails({
      images: ["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"],
    });
    expect(item.imageUrl).toBe("https://cdn.example.com/a.jpg");

    expect(() =>
      item.updateDetails({
        images: ["https://cdn.example.com/a.jpg"],
        imageUrl: "https://cdn.example.com/inexistente.jpg",
      }),
    ).toThrow(ValidationError);

    item.updateDetails({ collectionId: null });
    expect(item.collectionId).toBeNull();
  });
});
