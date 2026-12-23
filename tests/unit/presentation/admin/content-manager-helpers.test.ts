import { describe, expect, it } from "vitest";
import {
  addImagesToPortfolio,
  collectionFormFromItem,
  emptyCollectionForm,
  emptyPortfolioForm,
  emptyTestimonialForm,
  isValidContentImageUrl,
  moveImageInPortfolio,
  portfolioFormFromItem,
  removeImageFromPortfolio,
  setCoverImageInPortfolio,
  testimonialFormFromItem,
  validateCollectionForm,
  validatePortfolioForm,
  validateTestimonialForm,
} from "@/presentation/components/admin/content/content-manager-helpers";

describe("formulário de portfólio", () => {
  it("normaliza o payload válido com múltiplas imagens e coleção", () => {
    const result = validatePortfolioForm({
      ...emptyPortfolioForm,
      title: "  Ensaio editorial  ",
      category: "  Editorial  ",
      imageUrl: "  /api/media/portfolio/uploads/capa.jpg  ",
      images: [
        "https://cdn.test/ensaio.jpg",
        "/api/media/portfolio/uploads/capa.jpg",
      ],
      collectionId: "collection-1",
      description: "  Luz natural  ",
      featured: true,
      published: false,
      sortOrder: "3",
    });

    expect(result).toMatchObject({
      payload: {
        title: "Ensaio editorial",
        category: "Editorial",
        imageUrl: "/api/media/portfolio/uploads/capa.jpg",
        images: [
          "https://cdn.test/ensaio.jpg",
          "/api/media/portfolio/uploads/capa.jpg",
        ],
        collectionId: "collection-1",
        description: "Luz natural",
        featured: true,
        published: false,
        sortOrder: 3,
      },
    });
  });

  it("usa a primeira imagem como capa quando nenhuma capa é indicada", () => {
    const result = validatePortfolioForm({
      ...emptyPortfolioForm,
      title: "Ensaio",
      category: "Editorial",
      images: [
        "https://cdn.test/primeira.jpg",
        "https://cdn.test/segunda.jpg",
      ],
      imageUrl: "",
    });
    expect(result).toMatchObject({
      payload: {
        imageUrl: "https://cdn.test/primeira.jpg",
        images: [
          "https://cdn.test/primeira.jpg",
          "https://cdn.test/segunda.jpg",
        ],
        collectionId: null,
      },
    });
  });

  it("exige título, categoria, imagens e URLs válidas", () => {
    expect(
      validatePortfolioForm({
        ...emptyPortfolioForm,
        title: "a",
        category: "Editorial",
        images: ["https://cdn.test/a.jpg"],
      }),
    ).toMatchObject({ error: expect.stringContaining("título") });
    expect(
      validatePortfolioForm({
        ...emptyPortfolioForm,
        title: "Ensaio",
        category: "",
        images: ["https://cdn.test/a.jpg"],
      }),
    ).toMatchObject({ error: expect.stringContaining("categoria") });
    expect(
      validatePortfolioForm({
        ...emptyPortfolioForm,
        title: "Ensaio",
        category: "Editorial",
        images: [],
      }),
    ).toMatchObject({ error: expect.stringContaining("imagem") });
    expect(
      validatePortfolioForm({
        ...emptyPortfolioForm,
        title: "Ensaio",
        category: "Editorial",
        images: ["ftp://cdn.test/a.jpg"],
      }),
    ).toMatchObject({ error: expect.stringContaining("inválida") });
    expect(
      validatePortfolioForm({
        ...emptyPortfolioForm,
        title: "Ensaio",
        category: "Editorial",
        images: ["https://cdn.test/a.jpg"],
        imageUrl: "https://cdn.test/outra.jpg",
      }),
    ).toMatchObject({ error: expect.stringContaining("capa") });
  });

  it("rejeita ordem negativa, fracionária ou acima do limite da aplicação", () => {
    const base = {
      ...emptyPortfolioForm,
      title: "Ensaio",
      category: "Editorial",
      images: ["https://cdn.test/a.jpg"],
    };
    expect(validatePortfolioForm({ ...base, sortOrder: "-1" })).toMatchObject({
      error: expect.stringContaining("ordem"),
    });
    expect(validatePortfolioForm({ ...base, sortOrder: "1.5" })).toMatchObject({
      error: expect.stringContaining("ordem"),
    });
    expect(validatePortfolioForm({ ...base, sortOrder: "100001" })).toHaveProperty("error");
    expect(validatePortfolioForm({ ...base, sortOrder: "100000" })).toMatchObject({
      payload: { sortOrder: 100000 },
    });
    expect(isValidContentImageUrl(`https://cdn.test/${"a".repeat(2048)}`)).toBe(false);
  });

  it("adiciona, remove, reordena e define capa sem duplicar imagens", () => {
    let form = addImagesToPortfolio(emptyPortfolioForm, [
      "https://cdn.test/a.jpg",
      "https://cdn.test/b.jpg",
      "https://cdn.test/a.jpg",
    ]);
    expect(form.images).toEqual([
      "https://cdn.test/a.jpg",
      "https://cdn.test/b.jpg",
    ]);
    expect(form.imageUrl).toBe("https://cdn.test/a.jpg");

    form = setCoverImageInPortfolio(form, "https://cdn.test/b.jpg");
    expect(form.imageUrl).toBe("https://cdn.test/b.jpg");

    form = moveImageInPortfolio(form, 1, -1);
    expect(form.images).toEqual([
      "https://cdn.test/b.jpg",
      "https://cdn.test/a.jpg",
    ]);
    expect(form.imageUrl).toBe("https://cdn.test/b.jpg");

    form = removeImageFromPortfolio(form, "https://cdn.test/b.jpg");
    expect(form.images).toEqual(["https://cdn.test/a.jpg"]);
    expect(form.imageUrl).toBe("https://cdn.test/a.jpg");
  });

  it("converte um item existente de volta ao formulário", () => {
    expect(
      portfolioFormFromItem({
        id: "portfolio-1",
        title: "Ensaio",
        category: "Editorial",
        imageUrl: "https://cdn.test/a.jpg",
        images: ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg"],
        collectionId: "collection-1",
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
      images: ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg"],
      collectionId: "collection-1",
      description: "Descrição",
      featured: true,
      published: false,
      sortOrder: "4",
    });
  });
});

describe("formulário de coleções", () => {
  it("normaliza o payload válido da coleção", () => {
    const result = validateCollectionForm({
      ...emptyCollectionForm,
      name: "  Casamentos  ",
      description: "  Cerimônias íntimas  ",
      coverImageUrl: "  /api/media/portfolio/uploads/capa.jpg  ",
      sortOrder: "2",
      published: false,
    });
    expect(result).toMatchObject({
      payload: {
        name: "Casamentos",
        description: "Cerimônias íntimas",
        coverImageUrl: "/api/media/portfolio/uploads/capa.jpg",
        sortOrder: 2,
        published: false,
      },
    });
  });

  it("permite coleção sem capa e valida nome, URL e ordem", () => {
    expect(
      validateCollectionForm({
        ...emptyCollectionForm,
        name: "Gastronomia",
      }),
    ).toMatchObject({ payload: { coverImageUrl: null, sortOrder: 0 } });
    expect(
      validateCollectionForm({ ...emptyCollectionForm, name: "A" }),
    ).toMatchObject({ error: expect.stringContaining("nome") });
    expect(
      validateCollectionForm({
        ...emptyCollectionForm,
        name: "Editoriais",
        coverImageUrl: "ftp://cdn.test/capa.jpg",
      }),
    ).toMatchObject({ error: expect.stringContaining("capa") });
    expect(
      validateCollectionForm({
        ...emptyCollectionForm,
        name: "Editoriais",
        sortOrder: "-1",
      }),
    ).toMatchObject({ error: expect.stringContaining("ordem") });
  });

  it("converte uma coleção existente de volta ao formulário", () => {
    expect(
      collectionFormFromItem({
        id: "collection-1",
        name: "Casamentos",
        description: "Descrição",
        coverImageUrl: null,
        sortOrder: 3,
        published: true,
        createdAt: "2026-01-01T10:00:00.000Z",
      }),
    ).toEqual({
      name: "Casamentos",
      description: "Descrição",
      coverImageUrl: "",
      sortOrder: "3",
      published: true,
    });
  });

  it("valida URLs internas de mídia e http(s)", () => {
    expect(isValidContentImageUrl("/api/media/portfolio/uploads/foto.jpg")).toBe(
      true,
    );
    expect(isValidContentImageUrl("/api/media/portfolio/../secret.jpg")).toBe(
      false,
    );
    expect(isValidContentImageUrl("https://cdn.test/foto.jpg")).toBe(true);
    expect(isValidContentImageUrl("ftp://cdn.test/foto.jpg")).toBe(false);
  });
});

describe("formulário de depoimentos", () => {
  it("normaliza o payload válido com nota e imagem", () => {
    const result = validateTestimonialForm({
      ...emptyTestimonialForm,
      clientName: "  Camila  ",
      content: "  Um ensaio cheio de cuidado e escuta.  ",
      rating: "5",
      imageUrl: "  /api/media/testimonials/uploads/ref.jpg  ",
      featured: true,
      published: true,
      sortOrder: "2",
    });

    expect(result).toMatchObject({
      payload: {
        clientName: "Camila",
        content: "Um ensaio cheio de cuidado e escuta.",
        rating: 5,
        imageUrl: "/api/media/testimonials/uploads/ref.jpg",
        featured: true,
        published: true,
        sortOrder: 2,
      },
    });
  });

  it("envia nota nula e imagem nula quando os campos ficam vazios", () => {
    const result = validateTestimonialForm({
      ...emptyTestimonialForm,
      clientName: "Camila",
      content: "Relato suficientemente longo.",
      rating: "",
      imageUrl: "  ",
    });
    expect(result).toMatchObject({
      payload: { rating: null, imageUrl: null },
    });
  });

  it("exige nome e conteúdo mínimo", () => {
    expect(
      validateTestimonialForm({
        ...emptyTestimonialForm,
        clientName: "A",
        content: "Relato suficientemente longo.",
      }),
    ).toMatchObject({ error: expect.stringContaining("nome") });
    expect(
      validateTestimonialForm({
        ...emptyTestimonialForm,
        clientName: "Ana",
        content: "curto",
      }),
    ).toMatchObject({ error: expect.stringContaining("10 caracteres") });
  });

  it("rejeita nota fora de 1 a 5, imagem inválida e ordem inválida", () => {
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
    expect(
      validateTestimonialForm({ ...base, imageUrl: "ftp://cdn.test/a.jpg" }),
    ).toMatchObject({ error: expect.stringContaining("imagem") });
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
        imageUrl: "https://cdn.test/ref.jpg",
        featured: false,
        published: true,
        sortOrder: 1,
        createdAt: "2026-01-01T10:00:00.000Z",
      }),
    ).toEqual({
      clientName: "Camila",
      content: "Relato suficientemente longo.",
      rating: "",
      imageUrl: "https://cdn.test/ref.jpg",
      featured: false,
      published: true,
      sortOrder: "1",
    });
  });
});
