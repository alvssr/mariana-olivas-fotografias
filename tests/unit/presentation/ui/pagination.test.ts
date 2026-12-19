import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  paginateItems,
  selectionRangeOnPage,
} from "@/presentation/components/ui/pagination";

function numbered(total: number): string[] {
  return Array.from({ length: total }, (_, index) => `media-${index + 1}`);
}

describe("paginação de mídias (10, 30 e 50 por página)", () => {
  it("expõe exatamente as opções 10, 30 e 50 com padrão 30", () => {
    expect(PAGE_SIZE_OPTIONS).toEqual([10, 30, 50]);
    expect(DEFAULT_PAGE_SIZE).toBe(30);
  });

  it("pagina 55 mídias em 10 por página", () => {
    const items = numbered(55);
    const first = paginateItems(items, 1, 10);
    expect(first).toMatchObject({
      page: 1,
      totalPages: 6,
      totalItems: 55,
      startIndex: 0,
      endIndex: 10,
    });
    expect(first.items).toEqual(items.slice(0, 10));

    const last = paginateItems(items, 6, 10);
    expect(last).toMatchObject({
      page: 6,
      totalPages: 6,
      startIndex: 50,
      endIndex: 55,
    });
    expect(last.items).toEqual(items.slice(50));
  });

  it("pagina 55 mídias em 30 por página", () => {
    const items = numbered(55);
    const first = paginateItems(items, 1, 30);
    expect(first).toMatchObject({
      page: 1,
      totalPages: 2,
      startIndex: 0,
      endIndex: 30,
    });
    expect(first.items).toHaveLength(30);

    const second = paginateItems(items, 2, 30);
    expect(second).toMatchObject({
      page: 2,
      totalPages: 2,
      startIndex: 30,
      endIndex: 55,
    });
    expect(second.items).toEqual(items.slice(30));
  });

  it("pagina 55 mídias em 50 por página", () => {
    const items = numbered(55);
    const first = paginateItems(items, 1, 50);
    expect(first).toMatchObject({
      page: 1,
      totalPages: 2,
      startIndex: 0,
      endIndex: 50,
    });
    expect(first.items).toHaveLength(50);

    const second = paginateItems(items, 2, 50);
    expect(second).toMatchObject({
      page: 2,
      totalPages: 2,
      startIndex: 50,
      endIndex: 55,
    });
    expect(second.items).toEqual(items.slice(50));
  });

  it("limita a página ao intervalo válido e trata lista vazia", () => {
    const items = numbered(25);
    expect(paginateItems(items, 0, 10).page).toBe(1);
    expect(paginateItems(items, 99, 10).page).toBe(3);
    expect(paginateItems(items, 99, 10).items).toEqual(items.slice(20));

    const empty = paginateItems([], 4, 10);
    expect(empty).toMatchObject({
      page: 1,
      totalPages: 1,
      totalItems: 0,
      startIndex: 0,
      endIndex: 0,
      items: [],
    });
  });
});

describe("seleção por intervalo na página visível", () => {
  const visible = ["a", "b", "c", "d", "e"];

  it("seleciona o intervalo contíguo entre âncora e alvo", () => {
    expect(selectionRangeOnPage(visible, "b", "d")).toEqual(["b", "c", "d"]);
    expect(selectionRangeOnPage(visible, "d", "b")).toEqual(["b", "c", "d"]);
  });

  it("sem âncora na página atual seleciona apenas o alvo", () => {
    expect(selectionRangeOnPage(visible, null, "c")).toEqual(["c"]);
    expect(selectionRangeOnPage(visible, "fora-da-pagina", "c")).toEqual(["c"]);
  });

  it("retorna vazio quando o alvo não está na página visível", () => {
    expect(selectionRangeOnPage(visible, "a", "fora")).toEqual([]);
  });
});
