import { expect, it } from "vitest";
import { adminHeaders, setupHttpHarness } from "./http-test-helpers";
import { GET as publicMedia } from "@/app/api/media/[...key]/route";
import {
  aPortfolioCollection,
  aPortfolioItem,
  aSiteContent,
  aTestimonial,
} from "../../support/in-memory";

const getHarness = setupHttpHarness();

function mediaRequest(key: string | string[], headers?: HeadersInit) {
  const segments = Array.isArray(key) ? key : key.split("/");
  return publicMedia(
    new Request(`https://studio.test/api/media/${segments.join("/")}`, { headers }),
    { params: Promise.resolve({ key: segments }) },
  );
}

it("serve mídia referenciada por conteúdo publicado sem autenticação", async () => {
  const h = getHarness();
  h.repositories.portfolio.seed(aPortfolioItem({
    id: "published-item",
    imageUrl: "/api/media/portfolio/uploads/pub.jpg",
    images: ["/api/media/portfolio/uploads/pub.jpg", "/api/media/portfolio/uploads/pub-2.jpg"],
  }));
  h.repositories.portfolioCollections.seed(aPortfolioCollection({
    id: "published-collection",
    coverImageUrl: "/api/media/portfolio/uploads/capa.jpg",
  }));
  h.repositories.testimonials.seed(aTestimonial({
    id: "published-testimonial",
    imageUrl: "/api/media/testimonials/uploads/ref.jpg",
  }));
  h.repositories.siteContent.seed(aSiteContent());

  for (const key of [
    "portfolio/uploads/pub.jpg",
    "portfolio/uploads/pub-2.jpg",
    "portfolio/uploads/capa.jpg",
    "testimonials/uploads/ref.jpg",
    "site/uploads/hero.jpg",
    "site/uploads/sobre.jpg",
  ]) {
    const response = await mediaRequest(key);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `https://r2.test/${key}?sig=test&ttl=300`,
    );
  }
});

it("exige autenticação admin para chaves de rascunho ou não referenciadas", async () => {
  const h = getHarness();
  h.repositories.portfolio.seed(
    aPortfolioItem({
      id: "published-item",
      imageUrl: "/api/media/portfolio/uploads/pub.jpg",
    }),
    aPortfolioItem({
      id: "draft-item",
      published: false,
      imageUrl: "/api/media/portfolio/uploads/draft.jpg",
    }),
  );
  h.repositories.portfolioCollections.seed(
    aPortfolioCollection({
      id: "draft-collection",
      published: false,
      coverImageUrl: "/api/media/portfolio/uploads/capa-draft.jpg",
    }),
  );
  h.repositories.testimonials.seed(
    aTestimonial({
      id: "draft-testimonial",
      published: false,
      imageUrl: "/api/media/testimonials/uploads/draft.jpg",
    }),
  );
  h.repositories.siteContent.seed(aSiteContent());
  const headers = await adminHeaders();

  for (const key of [
    "portfolio/uploads/draft.jpg",
    "portfolio/uploads/capa-draft.jpg",
    "testimonials/uploads/draft.jpg",
    "site/uploads/nao-referenciada.jpg",
    "portfolio/uploads/sem-referencia.jpg",
  ]) {
    expect((await mediaRequest(key)).status).toBe(404);
    const authorized = await mediaRequest(key, headers);
    expect(authorized.status).toBe(307);
    expect(authorized.headers.get("location")).toBe(
      `https://r2.test/${key}?sig=test&ttl=300`,
    );
  }
  expect(h.storage.downloads).toHaveLength(5);
});

it("mantém bloqueados prefixos privados e path traversal mesmo com admin", async () => {
  const headers = await adminHeaders();
  expect((await mediaRequest(["galleries", "gallery-1", "originals", "a.jpg"], headers)).status)
    .toBe(404);
  expect((await mediaRequest(["portfolio", "..", "secret.jpg"], headers)).status).toBe(404);
});

it("checks cross-prefix references on every request", async () => {
  const { portfolio } = getHarness().repositories;
  const key = "site/uploads/reused.jpg";
  const item = { id: "reused", imageUrl: `/api/media/${key}` };
  portfolio.seed(aPortfolioItem(item));
  expect((await mediaRequest(key)).status).toBe(307);
  portfolio.seed(aPortfolioItem({ ...item, published: false }));
  expect((await mediaRequest(key)).status).toBe(404);
});
