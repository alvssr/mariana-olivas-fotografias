// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AvailabilityCalendar } from "@/presentation/components/home/availability-calendar";
import { DEFAULT_SITE_IMAGE_FRAMING, siteImageStyle } from "@/presentation/components/home/site-image-framing";
import { PortfolioCollectionsShowcase } from "@/presentation/components/portfolio/portfolio-collections-showcase";
import { TestimonialsShowcase } from "@/presentation/components/testimonials/testimonials-showcase";

let container: HTMLDivElement;
let root: Root;
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetchMock.mockReset());
  container = document.createElement("div");
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("exibe depoimentos sem o link de exemplo de proposta", async () => {
  fetchMock.mockResolvedValue(Response.json({ items: [] }));
  await act(async () => root.render(<TestimonialsShowcase />));
  expect(container.textContent).toContain("Histórias de quem viveu o processo");
  expect(container.textContent).not.toMatch(/exemplo de proposta/i);
  expect(container.querySelector('a[href="/proposta"]')).toBeNull();
  expect(container.textContent).toContain("Nenhum depoimento publicado.");
  expect(container.querySelector("img")).toBeNull();
});

it("exibe depoimento persistido com a imagem enviada e sem imagem quando não há", async () => {
  fetchMock.mockResolvedValue(Response.json({
    items: [
      {
        id: "dep-1", clientName: "Ana", content: "Relato persistido no painel.",
        rating: 5, imageUrl: "/api/media/testimonials/foto.jpg",
        featured: true, createdAt: "2026-10-01T12:00:00.000Z",
      },
      {
        id: "dep-2", clientName: "Bia", content: "Relato sem imagem.",
        rating: null, imageUrl: null,
        featured: false, createdAt: "2026-10-02T12:00:00.000Z",
      },
    ],
  }));
  await act(async () => root.render(<TestimonialsShowcase />));
  const cards = container.querySelectorAll("article");
  expect(cards).toHaveLength(2);
  expect(cards[0]?.querySelector("img")?.getAttribute("src")).toBe("/api/media/testimonials/foto.jpg");
  expect(cards[1]?.querySelector("img")).toBeNull();
  expect(container.innerHTML).not.toContain("images.unsplash.com");
});

it("exibe o card cadastrado com a capa persistida e sua contagem de ensaios", async () => {
  fetchMock.mockResolvedValue(Response.json({
    items: [{
      id: "colecao-1", name: "Retratos do studio", description: "Retratos em filme",
      itemCount: 1, coverImageUrl: "/api/media/portfolio/capa.jpg",
    }],
  }));
  await act(async () => root.render(<PortfolioCollectionsShowcase />));
  const card = container.querySelector('a[href="/portfolio?colecao=colecao-1"]');
  expect(card?.textContent).toContain("Retratos em filme");
  expect(card?.textContent).toContain("1 ensaio");
  expect(card?.querySelector("img")?.getAttribute("src")).toBe("/api/media/portfolio/capa.jpg");
  expect(container.textContent).not.toContain("Casamentos Intimistas");
});

it("mostra vazio sem categorias ou imagens chumbadas quando não há coleções", async () => {
  fetchMock.mockResolvedValue(Response.json({ items: [] }));
  await act(async () => root.render(<PortfolioCollectionsShowcase />));
  expect(container.textContent).toContain("Nenhuma coleção publicada.");
  expect(container.textContent).not.toContain("Casamentos Intimistas");
  expect(container.querySelector("img")).toBeNull();
  expect(container.innerHTML).not.toContain("images.unsplash.com");
  expect(container.textContent).not.toContain("32 ensaios");
});

it("preserva foco, zoom e modo de ajuste da imagem", () => {
  expect(siteImageStyle({ focusX: 32, focusY: 70, zoom: 1.25, fitMode: "cover" })).toEqual({
    objectFit: "cover", objectPosition: "32% 70%",
    transformOrigin: "32% 70%", transform: "scale(1.25)",
  });
  expect(siteImageStyle(DEFAULT_SITE_IMAGE_FRAMING.hero).objectFit).toBe("contain");
  expect(siteImageStyle(DEFAULT_SITE_IMAGE_FRAMING.about).objectFit).toBe("cover");
});

it("reconsulta sem cache ao voltar à aba e mostra a ocupação atualizada", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({
    month: "2030-06", days: [{ date: "2030-06-12", status: "pending" }],
  })).mockResolvedValueOnce(Response.json({
    month: "2030-06", days: [{ date: "2030-06-12", status: "occupied" }],
  }));

  await act(async () => root.render(<AvailabilityCalendar initialMonth="2030-06" />));
  expect(container.querySelector("time")?.getAttribute("aria-label")).toContain("Pendente");
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(container.querySelector("time")?.getAttribute("aria-label")).toContain("Ocupada");
  expect(fetchMock).toHaveBeenLastCalledWith("/api/availability?month=2030-06", expect.objectContaining({ cache: "no-store" }));
});
