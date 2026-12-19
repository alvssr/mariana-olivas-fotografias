import { describe, expect, it } from "vitest";
import { PortfolioCollection } from "@/domain/entities/portfolio-collection";
import { ValidationError } from "@/domain/errors/domain-error";

const base = {
  id: "collection-1",
  name: "Casamentos",
  createdAt: new Date("2026-01-01T10:00:00.000Z"),
};

describe("PortfolioCollection", () => {
  it("cria coleção com defaults seguros", () => {
    const collection = PortfolioCollection.create(base);
    expect(collection.name).toBe("Casamentos");
    expect(collection.description).toBe("");
    expect(collection.coverImageUrl).toBeNull();
    expect(collection.published).toBe(false);
    expect(collection.sortOrder).toBe(0);
  });

  it("normaliza nome, descrição e capa opcional", () => {
    const collection = PortfolioCollection.create({
      ...base,
      name: "  Gestações  ",
      description: "  Luz natural  ",
      coverImageUrl: "  /api/media/portfolio/uploads/capa.jpg  ",
      published: true,
      sortOrder: 2,
    });
    expect(collection.name).toBe("Gestações");
    expect(collection.description).toBe("Luz natural");
    expect(collection.coverImageUrl).toBe("/api/media/portfolio/uploads/capa.jpg");
    expect(collection.published).toBe(true);
    expect(collection.sortOrder).toBe(2);
  });

  it("rejeita nome vazio e ordem inválida", () => {
    expect(() => PortfolioCollection.create({ ...base, name: "  " })).toThrow(
      ValidationError,
    );
    expect(() => PortfolioCollection.create({ ...base, sortOrder: -1 })).toThrow(
      ValidationError,
    );
  });

  it("edita dados, publica, despublica e limpa a capa", () => {
    const collection = PortfolioCollection.create({
      ...base,
      coverImageUrl: "https://cdn.test/capa.jpg",
    });
    collection.updateDetails({
      name: "Editoriais",
      description: "  Nova descrição  ",
      coverImageUrl: "   ",
      sortOrder: 4,
      published: true,
    });
    expect(collection.name).toBe("Editoriais");
    expect(collection.description).toBe("Nova descrição");
    expect(collection.coverImageUrl).toBeNull();
    expect(collection.sortOrder).toBe(4);
    expect(collection.published).toBe(true);
    collection.unpublish();
    expect(collection.published).toBe(false);
    expect(() => collection.updateDetails({ name: "" })).toThrow(ValidationError);
  });
});
