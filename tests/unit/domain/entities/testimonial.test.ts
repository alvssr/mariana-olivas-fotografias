import { describe, expect, it } from "vitest";
import {
  MIN_TESTIMONIAL_LENGTH,
  Testimonial,
} from "@/domain/entities/testimonial";
import { ValidationError } from "@/domain/errors/domain-error";

const base = {
  id: "testimonial-1",
  clientName: "Camila Ferreira",
  content: "Um ensaio conduzido com muita escuta e cuidado.",
  createdAt: new Date("2026-01-01T10:00:00.000Z"),
};

describe("Testimonial", () => {
  it("cria depoimento com defaults seguros", () => {
    const testimonial = Testimonial.create(base);
    expect(testimonial.id).toBe("testimonial-1");
    expect(testimonial.rating).toBeNull();
    expect(testimonial.featured).toBe(false);
    expect(testimonial.published).toBe(false);
    expect(testimonial.sortOrder).toBe(0);
  });

  it("normaliza nome e conteúdo", () => {
    const testimonial = Testimonial.create({
      ...base,
      clientName: "  Camila  ",
      content: "  Um ensaio cheio de cuidado e escuta.  ",
    });
    expect(testimonial.clientName).toBe("Camila");
    expect(testimonial.content).toBe("Um ensaio cheio de cuidado e escuta.");
  });

  it("rejeita conteúdo curto e nota fora de 1 a 5", () => {
    expect(() =>
      Testimonial.create({ ...base, content: "curto" }),
    ).toThrow(ValidationError);
    expect(() => Testimonial.create({ ...base, rating: 0 })).toThrow(
      ValidationError,
    );
    expect(() => Testimonial.create({ ...base, rating: 6 })).toThrow(
      ValidationError,
    );
    expect(() => Testimonial.create({ ...base, rating: 2.5 })).toThrow(
      ValidationError,
    );
  });

  it("aceita exatamente o tamanho mínimo de conteúdo", () => {
    const testimonial = Testimonial.create({
      ...base,
      content: "x".repeat(MIN_TESTIMONIAL_LENGTH),
    });
    expect(testimonial.content).toHaveLength(MIN_TESTIMONIAL_LENGTH);
  });

  it("publica, despublica e edita campos curatoriais", () => {
    const testimonial = Testimonial.create(base);
    testimonial.publish();
    expect(testimonial.published).toBe(true);
    testimonial.unpublish();
    expect(testimonial.published).toBe(false);

    testimonial.updateDetails({
      clientName: "  Ana  ",
      content: "  Relato atualizado com detalhes do ensaio.  ",
      rating: 4,
      featured: true,
      published: true,
      sortOrder: 2,
    });
    expect(testimonial.clientName).toBe("Ana");
    expect(testimonial.content).toBe("Relato atualizado com detalhes do ensaio.");
    expect(testimonial.rating).toBe(4);
    expect(testimonial.featured).toBe(true);
    expect(testimonial.published).toBe(true);
    expect(testimonial.sortOrder).toBe(2);
    expect(testimonial.createdAt).toEqual(base.createdAt);
  });

  it("permite limpar a nota e rejeita edição inválida", () => {
    const testimonial = Testimonial.create({ ...base, rating: 5 });
    testimonial.updateDetails({ rating: null });
    expect(testimonial.rating).toBeNull();
    expect(() => testimonial.updateDetails({ content: "curto" })).toThrow(
      ValidationError,
    );
    expect(() => testimonial.updateDetails({ sortOrder: -1 })).toThrow(
      ValidationError,
    );
  });

  it("não expõe referência mutável da data", () => {
    const testimonial = Testimonial.create(base);
    const date = testimonial.createdAt;
    date.setFullYear(1999);
    expect(testimonial.createdAt.getUTCFullYear()).toBe(2026);
  });

  it("guarda, normaliza e limpa a imagem de referência", () => {
    const testimonial = Testimonial.create({
      ...base,
      imageUrl: "  /api/media/testimonials/uploads/ref.jpg  ",
    });
    expect(testimonial.imageUrl).toBe("/api/media/testimonials/uploads/ref.jpg");

    testimonial.updateDetails({ imageUrl: "https://cdn.test/ref.jpg" });
    expect(testimonial.imageUrl).toBe("https://cdn.test/ref.jpg");

    testimonial.updateDetails({ imageUrl: "   " });
    expect(testimonial.imageUrl).toBeNull();
  });
});
