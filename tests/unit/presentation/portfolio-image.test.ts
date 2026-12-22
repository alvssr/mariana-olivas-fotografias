import { expect, it } from "vitest";
import {
  resolvePortfolioImage,
  resolvePortfolioItemImages,
} from "@/presentation/components/portfolio/portfolio-image";

it("usa a imagem persistida exibível", () => {
  expect(resolvePortfolioImage({ imageUrl: " /api/media/portfolio/capa.jpg " })).toBe(
    "/api/media/portfolio/capa.jpg",
  );
});

it("não usa imagem externa fixa quando a URL persistida é inválida ou ausente", () => {
  expect(resolvePortfolioImage({ imageUrl: "" })).toBeNull();
  expect(resolvePortfolioImage({ imageUrl: "https://example.com/portfolio/a.jpg" })).toBeNull();
  expect(resolvePortfolioItemImages({ imageUrl: "https://example.com/a.jpg" })).toEqual([]);
});
