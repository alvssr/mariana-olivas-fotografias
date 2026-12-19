import { describe, expect, it } from "vitest";
import {
  emptyPortfolioForm,
  emptyTestimonialForm,
  portfolioFormFromItem,
  testimonialFormFromItem,
  validatePortfolioForm,
  validateTestimonialForm,
} from "@/presentation/components/admin/content-manager-helpers";

describe("formulário de portfólio", () => {
  it("normaliza o payload válido", () => {
    const result = validatePortfolioForm({
      ...emptyPortfolioForm,
      title: "  Ensaio editorial  ",
      category: "  Editorial  ",
      imageUrl: "  https://cdn.test/ensaio.jpg  ",
      description: "  Luz natural  ",
      featured: true,
      published: false,
      sortOrder: "3",
    });

    expect(result).toMatchObject({
      payload: {
        title: "Ensaio editorial",
        category: "Editorial",
        imageUrl: "https://cdn.test/ensaio.jpg",
        description: "Luz natural",
        featured: true,
        published: false,
        sortOrder: 3,
      },
    });
  });

  it("exige título, categoria e URL http(s) válida", () => {
    expect(
      validatePortfolioForm({ ...emptyPortfolioForm, title: "a", category: "Editorial", imageUrl: "https://cdn.test/a.jpg" }),
    ).toMatchObject({ error: expect.stringContaining("título") });
    expect(
      validatePortfolioForm({ ...emptyPortfolioForm, title: "Ensaio", category: "", imageUrl: "https://cdn.test/a.jpg" }),
    ).toMatchObject({ error: expect.stringContaining("categoria") });
    expect(
      validatePortfolioForm({ ...emptyPortfolioForm, title: "Ensaio", category: "Editorial", imageUrl: "ftp://cdn.test/a.jpg" }),
    ).toMatchObject({ error: expect.stringContaining("URL") });
  });

  it("rejeita ordem negativa ou fracionária", () => {
    const base = {
      ...emptyPortfolioForm,
      title: "Ensaio",
      category: "Editorial",
      imageUrl: "https://cdn.test/a.jpg",
    };
    expect(validatePortfolioForm({ ...base, sortOrder: "-1" })).toMatchObject({
      error: expect.stringContaining("ordem"),
    });
    expect(validatePortfolioForm({ ...base, sortOrder: "1.5" })).toMatchObject({
      error: expect.stringContaining("ordem"),
    });
  });

  it("converte um item existente de volta ao formulário", () => {
    expect(
      portfolioFormFromItem({
        id: "portfolio-1",
        title: "Ensaio",
        category: "Editorial",
        imageUrl: "https://cdn.test/a.jpg",
        description: "Descrição",
        featured: true,
        published: false,
        sortOrder: 4,
        createdAt: "2026-01-01T10:00:00.000Z",
      }),
    ).toEqual({
      title: "Ensaio",
      category: "Editorial",
      imageUrl: "https://cdn.test/a.jpg",
      description: "Descrição",
      featured: true,
      published: false,
      sortOrder: "4",
    });
  });
});

describe("formulário de depoimentos", () => {
  it("normaliza o payload válido com nota", () => {
    const result = validateTestimonialForm({
      ...emptyTestimonialForm,
      clientName: "  Camila  ",
      content: "  Um ensaio cheio de cuidado e escuta.  ",
      rating: "5",
      featured: true,
      published: true,
      sortOrder: "2",
    });

    expect(result).toMatchObject({
      payload: {
        clientName: "Camila",
        content: "Um ensaio cheio de cuidado e escuta.",
        rating: 5,
        featured: true,
        published: true,
        sortOrder: 2,
      },
    });
  });

  it("envia nota nula quando o campo fica vazio", () => {
    const result = validateTestimonialForm({
      ...emptyTestimonialForm,
      clientName: "Camila",
      content: "Relato suficientemente longo.",
      rating: "",
    });
    expect(result).toMatchObject({ payload: { rating: null } });
  });

  it("exige nome e conteúdo mínimo", () => {
    expect(
      validateTestimonialForm({ ...emptyTestimonialForm, clientName: "A", content: "Relato suficientemente longo." }),
    ).toMatchObject({ error: expect.stringContaining("nome") });
    expect(
      validateTestimonialForm({ ...emptyTestimonialForm, clientName: "Ana", content: "curto" }),
    ).toMatchObject({ error: expect.stringContaining("10 caracteres") });
  });

  it("rejeita nota fora de 1 a 5 e ordem inválida", () => {
    const base = {
      ...emptyTestimonialForm,
      clientName: "Ana",
      content: "Relato suficientemente longo.",
    };
    expect(validateTestimonialForm({ ...base, rating: "6" })).toMatchObject({
      error: expect.stringContaining("nota"),
    });
    expect(validateTestimonialForm({ ...base, rating: "2.5" })).toMatchObject({
      error: expect.stringContaining("nota"),
    });
    expect(validateTestimonialForm({ ...base, sortOrder: "-3" })).toMatchObject({
      error: expect.stringContaining("ordem"),
    });
  });

  it("converte um depoimento existente de volta ao formulário", () => {
    expect(
      testimonialFormFromItem({
        id: "testimonial-1",
        clientName: "Camila",
        content: "Relato suficientemente longo.",
        rating: null,
        featured: false,
        published: true,
        sortOrder: 1,
        createdAt: "2026-01-01T10:00:00.000Z",
      }),
    ).toEqual({
      clientName: "Camila",
      content: "Relato suficientemente longo.",
      rating: "",
      featured: false,
      published: true,
      sortOrder: "1",
    });
  });
});
