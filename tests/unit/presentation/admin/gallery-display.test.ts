import { describe, expect, it } from "vitest";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import {
  formatBytes,
  formatPrice,
  galleryStatusBadge,
  galleryTypeLabel,
} from "@/presentation/components/admin/gallery/gallery-display";

describe("gallery-display", () => {
  it("formata preços em BRL e tamanhos em KB/MB", () => {
    expect(formatPrice(3250).replace(/\u00a0/g, " ")).toBe("R$ 32,50");
    expect(formatBytes(512)).toBe("1 KB");
    expect(formatBytes(1536)).toBe("2 KB");
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MB");
  });

  it("traduz tipo e status do álbum com fallback seguro", () => {
    expect(galleryTypeLabel(GalleryType.PRIVATE)).toBe("Privada");
    expect(galleryTypeLabel(GalleryType.PUBLIC_EVENT)).toBe("Evento público");
    expect(galleryTypeLabel("DESCONHECIDO")).toBe("DESCONHECIDO");

    expect(galleryStatusBadge(GalleryStatus.READY)).toEqual({
      label: "Publicado",
      tone: "primary",
    });
    expect(galleryStatusBadge(GalleryStatus.DELIVERED)).toEqual({
      label: "Publicado",
      tone: "primary",
    });
    expect(galleryStatusBadge(GalleryStatus.DRAFT)).toEqual({
      label: "Rascunho",
      tone: "muted",
    });
    expect(galleryStatusBadge(GalleryStatus.EXPIRED)).toEqual({
      label: "Expirada",
      tone: "error",
    });
  });
});
