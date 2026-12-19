import { describe, expect, it } from "vitest";
import { resolvePublicMediaKey } from "@/presentation/http/media-key";

describe("resolvePublicMediaKey", () => {
  it("aceita chaves públicas de portfólio e depoimentos", () => {
    expect(resolvePublicMediaKey(["portfolio", "uploads", "foto.jpg"])).toBe(
      "portfolio/uploads/foto.jpg",
    );
    expect(
      resolvePublicMediaKey(["testimonials", "uploads", "ref.webp"]),
    ).toBe("testimonials/uploads/ref.webp");
    expect(
      resolvePublicMediaKey(["site", "uploads", "hero.jpg"]),
    ).toBe("site/uploads/hero.jpg");
  });

  it("bloqueia galerias privadas, path traversal e segmentos inválidos", () => {
    expect(
      resolvePublicMediaKey(["galleries", "gallery-1", "originals", "a.jpg"]),
    ).toBeNull();
    expect(resolvePublicMediaKey(["portfolio", "..", "secret.jpg"])).toBeNull();
    expect(resolvePublicMediaKey(["portfolio", "a/../b.jpg"])).toBeNull();
    expect(resolvePublicMediaKey(["portfolio", "uploads", "a\\b.jpg"])).toBeNull();
    expect(resolvePublicMediaKey(["portfolio", "", "foto.jpg"])).toBeNull();
    expect(resolvePublicMediaKey([])).toBeNull();
    expect(resolvePublicMediaKey(undefined)).toBeNull();
  });
});
