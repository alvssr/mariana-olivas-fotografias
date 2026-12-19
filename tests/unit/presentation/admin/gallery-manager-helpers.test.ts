import { describe, expect, it } from "vitest";
import { GalleryType } from "@/domain/enums/gallery-type";
import {
  MAX_MEDIA_SELECTION,
  clientPreviewHref,
  emptyGalleryForm,
  isMediaSelectable,
  selectAllMedia,
  validateGalleryForm,
  type GalleryFormState,
  type SelectableMediaLike,
} from "@/presentation/components/admin/gallery-manager-helpers";

function publicForm(overrides: Partial<GalleryFormState> = {}): GalleryFormState {
  return {
    ...emptyGalleryForm,
    title: "Festa do evento",
    type: GalleryType.PUBLIC_EVENT,
    photoPrice: "30,00",
    videoPrice: "15,50",
    ...overrides,
  };
}

function media(overrides: Partial<SelectableMediaLike> = {}): SelectableMediaLike {
  return {
    photoId: "photo-1",
    paid: false,
    reserved: false,
    includedInPackage: false,
    ...overrides,
  };
}

describe("validateGalleryForm", () => {
  it("persiste o valor do vídeo no álbum público mantendo a cota inclusa zerada", () => {
    const result = validateGalleryForm(
      publicForm({ includedPhotos: "20", includedVideos: "7" }),
      { privatePinRequired: false },
    );

    expect(result).toMatchObject({
      payload: {
        type: GalleryType.PUBLIC_EVENT,
        includedPhotos: 0,
        includedVideos: 0,
        photoPriceCents: 3000,
        videoPriceCents: 1550,
      },
    });
  });

  it("mantém cota e valor do vídeo no álbum privado", () => {
    const result = validateGalleryForm(
      {
        ...emptyGalleryForm,
        title: "Casamento",
        type: GalleryType.PRIVATE,
        includedPhotos: "20",
        includedVideos: "2",
        videoPrice: "10,00",
        pin: "Dom007",
      },
      { privatePinRequired: true },
    );

    expect(result).toMatchObject({
      payload: {
        includedPhotos: 20,
        includedVideos: 2,
        videoPriceCents: 1000,
      },
    });
  });

  it("rejeita valor de vídeo inválido", () => {
    const result = validateGalleryForm(publicForm({ videoPrice: "abc" }), {
      privatePinRequired: false,
    });

    expect(result).toMatchObject({
      error: expect.stringContaining("preço válido"),
    });
  });
});

describe("seleção em lote de mídias", () => {
  it("marca apenas mídias elegíveis", () => {
    const items = [
      media(),
      media({ photoId: "paga", paid: true }),
      media({ photoId: "reservada", reserved: true }),
      media({ photoId: "inclusa", includedInPackage: true }),
      media({ photoId: "photo-2" }),
    ];

    expect(selectAllMedia(items, [])).toEqual(["photo-1", "photo-2"]);
  });

  it("preserva a seleção atual e respeita o teto de 500 mídias", () => {
    const items = Array.from({ length: MAX_MEDIA_SELECTION + 5 }, (_, index) =>
      media({ photoId: `photo-${index}` }),
    );
    const selected = selectAllMedia(items, ["manual"]);

    expect(selected).toHaveLength(MAX_MEDIA_SELECTION);
    expect(selected).toContain("manual");
    expect(isMediaSelectable(items.at(-1)!, selected)).toBe(false);
  });

  it("bloqueia mídia paga, reservada ou inclusa no pacote", () => {
    expect(isMediaSelectable(media({ paid: true }), [])).toBe(false);
    expect(isMediaSelectable(media({ reserved: true }), [])).toBe(false);
    expect(isMediaSelectable(media({ includedInPackage: true }), [])).toBe(false);
    expect(isMediaSelectable(media(), [])).toBe(true);
  });
});

describe("clientPreviewHref", () => {
  it("abre a galeria privada direta e a vitrine unificada para álbum público", () => {
    expect(clientPreviewHref({ id: "album 1", type: GalleryType.PRIVATE })).toBe(
      "/galeria/album%201",
    );
    expect(clientPreviewHref({ id: "album 1", type: GalleryType.PUBLIC_EVENT })).toBe(
      "/galeria",
    );
  });
});
