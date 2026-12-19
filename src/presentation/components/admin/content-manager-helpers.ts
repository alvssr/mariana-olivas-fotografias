import type {
  AdminPortfolioCollection,
  AdminPortfolioItem,
  AdminTestimonial,
} from "@/application/dtos/content";
import { MAX_PORTFOLIO_IMAGES } from "@/domain/entities/portfolio-item";

const MEDIA_PATH = /^\/api\/media\/[A-Za-z0-9._/-]+$/;

/**
 * Valida URLs de imagem editorial aceitas pelo servidor: URL pública
 * http(s) herdada ou caminho interno `/api/media/...` gerado pelo upload.
 */
export function isValidContentImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  if (trimmed.startsWith("/api/media/")) {
    return (
      MEDIA_PATH.test(trimmed) &&
      !trimmed.includes("..") &&
      !trimmed.includes("//")
    );
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function parseSortOrder(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return 0;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0) return null;
  return value;
}

function uniqueImages(images: readonly string[]): string[] {
  const result: string[] = [];
  for (const image of images) {
    const trimmed = image.trim();
    if (trimmed.length > 0 && !result.includes(trimmed)) {
      result.push(trimmed);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Portfólio
// ---------------------------------------------------------------------------

export type PortfolioFormState = {
  title: string;
  category: string;
  imageUrl: string;
  images: string[];
  collectionId: string;
  description: string;
  featured: boolean;
  published: boolean;
  sortOrder: string;
};

export const emptyPortfolioForm: PortfolioFormState = {
  title: "",
  category: "",
  imageUrl: "",
  images: [],
  collectionId: "",
  description: "",
  featured: false,
  published: true,
  sortOrder: "0",
};

export function portfolioFormFromItem(
  item: AdminPortfolioItem,
): PortfolioFormState {
  const images =
    item.images.length > 0
      ? item.images
      : item.imageUrl
        ? [item.imageUrl]
        : [];
  return {
    title: item.title,
    category: item.category,
    imageUrl: item.imageUrl,
    images,
    collectionId: item.collectionId ?? "",
    description: item.description,
    featured: item.featured,
    published: item.published,
    sortOrder: String(item.sortOrder),
  };
}

export function addImagesToPortfolio(
  values: PortfolioFormState,
  urls: readonly string[],
): PortfolioFormState {
  const next = uniqueImages([...values.images, ...urls]).slice(
    0,
    MAX_PORTFOLIO_IMAGES,
  );
  const imageUrl =
    values.imageUrl && next.includes(values.imageUrl)
      ? values.imageUrl
      : (next[0] ?? "");
  return { ...values, images: next, imageUrl };
}

export function removeImageFromPortfolio(
  values: PortfolioFormState,
  url: string,
): PortfolioFormState {
  const next = values.images.filter((image) => image !== url);
  const imageUrl =
    values.imageUrl === url ? (next[0] ?? "") : values.imageUrl;
  return { ...values, images: next, imageUrl };
}

export function moveImageInPortfolio(
  values: PortfolioFormState,
  index: number,
  direction: -1 | 1,
): PortfolioFormState {
  const target = index + direction;
  if (
    index < 0 ||
    index >= values.images.length ||
    target < 0 ||
    target >= values.images.length
  ) {
    return values;
  }
  const next = [...values.images];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return { ...values, images: next };
}

export function setCoverImageInPortfolio(
  values: PortfolioFormState,
  url: string,
): PortfolioFormState {
  if (!values.images.includes(url)) return values;
  return { ...values, imageUrl: url };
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
  const images = uniqueImages(values.images);
  if (images.length === 0) {
    return { error: "Envie ao menos uma imagem para o ensaio." } as const;
  }
  if (images.length > MAX_PORTFOLIO_IMAGES) {
    return {
      error: `O ensaio pode ter no máximo ${MAX_PORTFOLIO_IMAGES} imagens.`,
    } as const;
  }
  if (images.some((image) => !isValidContentImageUrl(image))) {
    return { error: "Uma das imagens enviadas é inválida." } as const;
  }
  const requestedCover = values.imageUrl.trim();
  if (requestedCover && !isValidContentImageUrl(requestedCover)) {
    return { error: "A capa selecionada é inválida." } as const;
  }
  const cover = requestedCover || images[0]!;
  if (!images.includes(cover)) {
    return { error: "A capa deve ser uma das imagens do ensaio." } as const;
  }
  const sortOrder = parseSortOrder(values.sortOrder);
  if (sortOrder === null) {
    return { error: "A ordem deve ser um inteiro maior ou igual a zero." } as const;
  }
  return {
    payload: {
      title,
      category,
      imageUrl: cover,
      images,
      collectionId: values.collectionId.trim() || null,
      description: values.description.trim(),
      featured: values.featured,
      published: values.published,
      sortOrder,
    },
  } as const;
}

// ---------------------------------------------------------------------------
// Coleções do portfólio
// ---------------------------------------------------------------------------

export type CollectionFormState = {
  name: string;
  description: string;
  coverImageUrl: string;
  sortOrder: string;
  published: boolean;
};

export const emptyCollectionForm: CollectionFormState = {
  name: "",
  description: "",
  coverImageUrl: "",
  sortOrder: "0",
  published: true,
};

export function collectionFormFromItem(
  item: AdminPortfolioCollection,
): CollectionFormState {
  return {
    name: item.name,
    description: item.description,
    coverImageUrl: item.coverImageUrl ?? "",
    sortOrder: String(item.sortOrder),
    published: item.published,
  };
}

export function validateCollectionForm(values: CollectionFormState) {
  const name = values.name.trim();
  if (name.length < 2) {
    return { error: "Informe um nome de coleção com pelo menos 2 caracteres." } as const;
  }
  const coverImageUrl = values.coverImageUrl.trim();
  if (coverImageUrl && !isValidContentImageUrl(coverImageUrl)) {
    return { error: "A capa da coleção é inválida." } as const;
  }
  const sortOrder = parseSortOrder(values.sortOrder);
  if (sortOrder === null) {
    return { error: "A ordem deve ser um inteiro maior ou igual a zero." } as const;
  }
  return {
    payload: {
      name,
      description: values.description.trim(),
      coverImageUrl: coverImageUrl || null,
      sortOrder,
      published: values.published,
    },
  } as const;
}

// ---------------------------------------------------------------------------
// Depoimentos
// ---------------------------------------------------------------------------

export type TestimonialFormState = {
  clientName: string;
  content: string;
  rating: string;
  imageUrl: string;
  featured: boolean;
  published: boolean;
  sortOrder: string;
};

export const emptyTestimonialForm: TestimonialFormState = {
  clientName: "",
  content: "",
  rating: "",
  imageUrl: "",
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
    imageUrl: item.imageUrl ?? "",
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
  const imageUrl = values.imageUrl.trim();
  if (imageUrl && !isValidContentImageUrl(imageUrl)) {
    return { error: "A imagem de referência é inválida." } as const;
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
      imageUrl: imageUrl || null,
      featured: values.featured,
      published: values.published,
      sortOrder,
    },
  } as const;
}
