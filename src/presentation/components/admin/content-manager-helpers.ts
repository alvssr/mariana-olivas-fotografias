import type {
  AdminPortfolioItem,
  AdminTestimonial,
} from "@/application/dtos/content";

const HTTP_URL = /^https?:\/\/\S+$/i;

export type PortfolioFormState = {
  title: string;
  category: string;
  imageUrl: string;
  description: string;
  featured: boolean;
  published: boolean;
  sortOrder: string;
};

export const emptyPortfolioForm: PortfolioFormState = {
  title: "",
  category: "",
  imageUrl: "",
  description: "",
  featured: false,
  published: true,
  sortOrder: "0",
};

export function portfolioFormFromItem(
  item: AdminPortfolioItem,
): PortfolioFormState {
  return {
    title: item.title,
    category: item.category,
    imageUrl: item.imageUrl,
    description: item.description,
    featured: item.featured,
    published: item.published,
    sortOrder: String(item.sortOrder),
  };
}

function parseSortOrder(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return 0;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0) return null;
  return value;
}

export function validatePortfolioForm(values: PortfolioFormState) {
  const title = values.title.trim();
  if (title.length < 2) {
    return { error: "Informe um título com pelo menos 2 caracteres." } as const;
  }
  const category = values.category.trim();
  if (category.length < 2) {
    return { error: "Informe uma categoria com pelo menos 2 caracteres." } as const;
  }
  const imageUrl = values.imageUrl.trim();
  if (!HTTP_URL.test(imageUrl)) {
    return { error: "Informe uma URL de imagem válida (http/https)." } as const;
  }
  const sortOrder = parseSortOrder(values.sortOrder);
  if (sortOrder === null) {
    return { error: "A ordem deve ser um inteiro maior ou igual a zero." } as const;
  }
  return {
    payload: {
      title,
      category,
      imageUrl,
      description: values.description.trim(),
      featured: values.featured,
      published: values.published,
      sortOrder,
    },
  } as const;
}

export type TestimonialFormState = {
  clientName: string;
  content: string;
  rating: string;
  featured: boolean;
  published: boolean;
  sortOrder: string;
};

export const emptyTestimonialForm: TestimonialFormState = {
  clientName: "",
  content: "",
  rating: "",
  featured: false,
  published: true,
  sortOrder: "0",
};

export function testimonialFormFromItem(
  item: AdminTestimonial,
): TestimonialFormState {
  return {
    clientName: item.clientName,
    content: item.content,
    rating: item.rating === null ? "" : String(item.rating),
    featured: item.featured,
    published: item.published,
    sortOrder: String(item.sortOrder),
  };
}

export function validateTestimonialForm(values: TestimonialFormState) {
  const clientName = values.clientName.trim();
  if (clientName.length < 2) {
    return { error: "Informe o nome do cliente (mínimo 2 caracteres)." } as const;
  }
  const content = values.content.trim();
  if (content.length < 10) {
    return { error: "O depoimento deve ter pelo menos 10 caracteres." } as const;
  }
  let rating: number | null = null;
  if (values.rating.trim().length > 0) {
    const parsed = Number(values.rating);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
      return { error: "A nota deve ser um inteiro de 1 a 5 (ou vazia)." } as const;
    }
    rating = parsed;
  }
  const sortOrder = parseSortOrder(values.sortOrder);
  if (sortOrder === null) {
    return { error: "A ordem deve ser um inteiro maior ou igual a zero." } as const;
  }
  return {
    payload: {
      clientName,
      content,
      rating,
      featured: values.featured,
      published: values.published,
      sortOrder,
    },
  } as const;
}
