import { describe, expect, it, vi } from "vitest";
import { generateGalleryPin } from "@/application/shared/access-pin";
import { GalleryType } from "@/domain/enums/gallery-type";
import {
  MAX_MEDIA_SELECTION,
  buildGalleryShareMessage,
  gallerySharePath,
  emptyGalleryForm,
  isMediaSelectable,
  sanitizePinInput,
  selectAllMedia,
  validateGalleryForm,
  type GalleryFormState,
  type SelectableMediaLike,
} from "@/presentation/components/admin/gallery/gallery-manager-helpers";
import { buildProposalWhatsAppUrl } from "@/presentation/components/admin/crm/proposal-sharing";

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

  it("sanitiza o PIN digitado e omite o PIN em branco ao editar", () => {
    expect(sanitizePinInput("a-b!c 123")).toBe("abc123");
    const result = validateGalleryForm(
      { ...emptyGalleryForm, title: "Casamento", pin: "" },
      { privatePinRequired: false },
    );
    expect(result).toMatchObject({ payload: { pin: undefined } });
    expect(validateGalleryForm(
      { ...emptyGalleryForm, title: "Casamento", pin: "abc" },
      { privatePinRequired: false },
    )).toMatchObject({ error: expect.stringContaining("6 caracteres") });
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

describe("compartilhamento de álbuns", () => {
  it("monta links distintos sem incluir credenciais", () => {
    expect(gallerySharePath({ id: "album 1", type: GalleryType.PRIVATE })).toBe(
      "/galeria/album%201",
    );
    expect(gallerySharePath({ id: "album 1", type: GalleryType.PUBLIC_EVENT })).toBe(
      "/galeria?album=album%201",
    );
  });

  it("descarta PINs fracos e o PIN anterior ao regenerar", () => {
    const random = vi.spyOn(crypto, "getRandomValues")
      .mockReturnValueOnce(Uint8Array.of(0, 0, 0, 0, 0, 0))
      .mockReturnValueOnce(Uint8Array.of(24, 25, 26, 27, 28, 29))
      .mockReturnValueOnce(Uint8Array.of(0, 1, 2, 24, 25, 26))
      .mockReturnValueOnce(Uint8Array.of(3, 4, 5, 27, 28, 29));
    try {
      expect(generateGalleryPin("ABC234")).toBe("DEF567");
      expect(random).toHaveBeenCalledTimes(4);
    } finally {
      random.mockRestore();
    }
    expect(generateGalleryPin()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it("personaliza a mensagem e codifica o link do álbum no WhatsApp", () => {
    const link = "https://fotos.example/galeria/album";
    const message = buildGalleryShareMessage(" Ana & João ", link);
    const whatsapp = new URL(buildProposalWhatsAppUrl("(41) 98765-4321", message));
    expect(message).toContain("Olá, Ana & João!");
    expect(message).toContain(`Acesse: ${link}`);
    expect(message).toContain("mensagem separada");
    expect(whatsapp.origin + whatsapp.pathname).toBe("https://wa.me/5541987654321");
    expect(whatsapp.searchParams.get("text")).toBe(message);
  });
});
