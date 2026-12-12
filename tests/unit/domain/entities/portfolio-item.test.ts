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
});
