import { describe, expect, it } from "vitest";
import { searchAlbumsByEventName } from "@/application/use-cases/galleries/search-albums";

describe("Busca de álbuns por nome do evento", () => {
  const albums = [
    { galleryId: "evento-1", title: "Formatura de João" },
    { galleryId: "evento-2", title: "Concerto de Natal" },
  ];

  it("filtra pelo título com busca parcial, sem distinção de acentos e caixa", () => {
    expect(searchAlbumsByEventName(albums, "  JOAO ")).toEqual([albums[0]]);
  });

  it("retorna todos os álbuns para busca em branco", () => {
    expect(searchAlbumsByEventName(albums, "  ")).toEqual(albums);
  });

  it("ignora o código ao filtrar pelo nome", () => {
    expect(searchAlbumsByEventName(albums, "evento-1")).toEqual([]);
  });
});
