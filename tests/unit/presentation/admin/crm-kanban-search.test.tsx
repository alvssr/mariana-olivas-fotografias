// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminQuoteRequest } from "@/application/dtos/admin";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { CrmKanban } from "@/presentation/components/admin/crm/crm-kanban";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const quotes: AdminQuoteRequest[] = [
  {
    id: "QUOTE-ABC123",
    clientName: "Ana Souza",
    email: "ana@example.com",
    phone: "11912345678",
    eventType: "Casamento",
    eventDate: "2026-09-12T12:00:00.000Z",
    location: "São Paulo",
    message: "Cerimônia ao ar livre",
    status: QuoteRequestStatus.IN_REVIEW,
    linkedProposalId: null,
    createdAt: "2026-05-02T12:00:00.000Z",
  },
  {
    id: "QUOTE-XYZ999",
    clientName: "Bruno Lima",
    email: "bruno@example.com",
    phone: "11987654321",
    eventType: "Ensaio",
    eventDate: "2026-10-03T12:00:00.000Z",
    location: "Campinas",
    message: "Ensaio externo",
    status: QuoteRequestStatus.NEW,
    linkedProposalId: null,
    createdAt: "2026-05-01T12:00:00.000Z",
  },
];

function proposalsPayload() {
  return {
    items: [],
    metrics: {
      totalProposals: 0,
      openCount: 0,
      openValueCents: 0,
      acceptedCount: 0,
      closedRevenueCents: 0,
      averageTicketCents: 0,
      conversionRatePct: 0,
      byStatus: [],
    },
  };
}

function searchInput(container: HTMLElement): HTMLInputElement {
  return container.querySelector<HTMLInputElement>(
    'input[placeholder="Buscar por protocolo, nome ou e-mail..."]',
  )!;
}

function buttonByText(container: ParentNode, label: string): HTMLButtonElement {
  const match = Array.from(container.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === label,
  );
  if (!match) throw new Error(`Botão não encontrado: ${label}`);
  return match;
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function typeSearch(container: HTMLElement, value: string) {
  await act(async () => setInputValue(searchInput(container), value));
}

describe("CrmKanban — busca por protocolo", () => {
  let container: HTMLDivElement;
  let root: Root;
  const writeText = vi.fn(async () => undefined);

  beforeEach(() => {
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      if (path === "/api/admin/quotes") return Response.json({ items: quotes });
      if (path === "/api/admin/proposals") return Response.json(proposalsPayload());
      throw new Error(`Requisição inesperada: ${path}`);
    }));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("agrupa Ganho e Evento agendado legado na mesma coluna, com avanço direto para edição", async () => {
    vi.mocked(fetch).mockImplementation(async (path) =>
      Response.json(path === "/api/admin/quotes"
        ? { items: [
          { ...quotes[0], status: QuoteRequestStatus.WON },
          { ...quotes[1], status: QuoteRequestStatus.EVENT_SCHEDULED },
        ] }
        : proposalsPayload()),
    );
    await act(async () => root.render(<CrmKanban />));
    await flush();

    const headings = Array.from(container.querySelectorAll("h2"));
    expect(headings.some((heading) => heading.textContent === "Em edição")).toBe(true);
    const merged = headings.filter((heading) => heading.textContent === "Ganho / Evento agendado");
    expect(merged).toHaveLength(1);
    expect(headings.some((heading) => heading.textContent === "Evento agendado")).toBe(false);
    const cards = merged[0].closest("section")?.querySelectorAll("article");
    expect(cards).toHaveLength(2);
    for (const card of cards ?? []) {
      expect(buttonByText(card, "Em edição")).toBeDefined();
    }
  });

  it("mostra Novo Orçamento só no cabeçalho da coluna e sem ação de retorno", async () => {
    await act(async () => root.render(<CrmKanban />));
    await flush();

    const column = container.querySelector('section[aria-label="Novo Orçamento"]');
    expect(column?.querySelector("h2")?.textContent).toBe("Novo Orçamento");
    const card = column?.querySelector('[data-protocol="QUOTE-XYZ999"]');
    expect(card).not.toBeNull();
    expect(card?.textContent).not.toMatch(/novo orçamento|voltar etapa/i);
  });

  it("volta da entrega para Em edição e mantém o link do álbum no card", async () => {
    const options = { status: QuoteRequestStatus.ALBUM_DELIVERED, linkedGalleryId: "album-1" };
    vi.mocked(fetch).mockImplementation(async (path) => {
      if (path === "/api/admin/quotes") return Response.json({
        items: [{ ...quotes[0], ...options }],
        privateAlbums: [{ id: "album-1", title: "Álbum", status: GalleryStatus.DELIVERED, hasPin: true }],
      });
      if (path === "/api/admin/proposals") return Response.json(proposalsPayload());
      if (path === "/api/admin/quotes/status") return Response.json({
        id: quotes[0].id, status: QuoteRequestStatus.EDITING_AND_ALBUM,
      });
      throw new Error(`Requisição inesperada: ${path}`);
    });
    await act(async () => root.render(<CrmKanban />));
    await flush();

    const deliveredCard = container.querySelector('section[aria-label="Álbum entregue"] article')!;
    await act(async () => buttonByText(deliveredCard, "← Voltar etapa").click());

    expect(fetch).toHaveBeenCalledWith("/api/admin/quotes/status", expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({
        quoteRequestId: quotes[0].id,
        status: QuoteRequestStatus.EDITING_AND_ALBUM,
        expectedStatus: QuoteRequestStatus.ALBUM_DELIVERED,
      }),
    }));
    const editingCard = container.querySelector('section[aria-label="Em edição"] article');
    expect(editingCard?.querySelector('a[href="/galeria/album-1"]')).not.toBeNull();
    expect(container.querySelector('section[aria-label="Álbum entregue"] article')).toBeNull();
  });

  it("exibe o protocolo no card de forma visível, copiável e com data-protocol", async () => {
    await act(async () => root.render(<CrmKanban />));
    await flush();

    const card = container.querySelector<HTMLElement>('[data-protocol="QUOTE-ABC123"]');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain("QUOTE-ABC123");

    await act(async () => {
      buttonByText(card!, "Copiar").click();
    });
    expect(writeText).toHaveBeenCalledWith("QUOTE-ABC123");
  });

  it("mostra e copia o link dedicado do álbum vinculado sem o PIN", async () => {
    vi.mocked(fetch).mockImplementation(async (path) =>
      Response.json(path === "/api/admin/quotes"
        ? {
          items: [{ ...quotes[0], status: QuoteRequestStatus.WON, linkedGalleryId: "album-1" }],
          privateAlbums: [{ id: "album-1", title: "Álbum", status: GalleryStatus.DELIVERED, hasPin: true }],
        }
        : proposalsPayload()),
    );
    await act(async () => root.render(<CrmKanban />));
    await flush();

    const card = container.querySelector('[data-protocol="QUOTE-ABC123"]')!;
    expect(card.querySelector('a[href="/galeria/album-1"]')).not.toBeNull();
    expect(buttonByText(card, "Gerar PIN e compartilhar")).toBeDefined();
    await act(async () => buttonByText(card, "Copiar link do álbum").click());
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/galeria/album-1`);
  });

  it.each(["opened", "blocked", "failed"] as const)("shares a linked album after saving its PIN (%s)", async (scenario) => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
    const tab = { opener: window as Window | null, location: { replace: vi.fn() }, close: vi.fn() };
    const open = vi.fn(() => scenario === "blocked" ? null : tab);
    vi.stubGlobal("open", open);
    let finishSave!: (response: Response) => void;
    vi.mocked(fetch).mockImplementation(async (path) => {
      if (path === "/api/admin/quotes") return Response.json({
        items: [{
          ...quotes[0], phone: "+55 (11) 91234-5678", status: QuoteRequestStatus.WON, linkedGalleryId: "album-1",
        }],
        privateAlbums: [{ id: "album-1", title: "Álbum do casamento", status: GalleryStatus.READY, hasPin: false }],
      });
      if (path === "/api/admin/proposals") return Response.json(proposalsPayload());
      if (path === "/api/admin/galleries/album-1") {
        return new Promise<Response>((resolve) => { finishSave = resolve; });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    await act(async () => root.render(<CrmKanban />));
    await flush();
    const card = container.querySelector('[data-protocol="QUOTE-ABC123"]')!;
    await act(async () => buttonByText(card, "Gerar PIN e compartilhar").click());

    const dialog = card.querySelector("dialog")!;
    const field = (name: string) => dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`)!.value;
    const link = `${location.origin}/galeria/album-1`;
    expect(field("gallery-client-name")).toBe("Ana Souza");
    expect(field("gallery-client-email")).toBe("ana@example.com");
    expect(field("gallery-client-phone")).toBe("(11) 91234-5678");
    expect(field("gallery-share-album")).toBe("Álbum do casamento");
    expect(field("gallery-share-link")).toBe(link);
    const originalPin = field("gallery-share-pin");
    await act(async () => buttonByText(dialog, "Regenerar PIN").click());
    const pin = field("gallery-share-pin");
    expect(pin).not.toBe(originalPin);

    await act(async () => buttonByText(dialog, "Salvar PIN").click());
    expect(open).toHaveBeenCalledWith("about:blank", "_blank");
    expect(tab.location.replace).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith("/api/admin/galleries/album-1", expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ pin }),
    }));
    await act(async () => finishSave(scenario === "failed"
      ? Response.json({ message: "PIN inválido." }, { status: 400 })
      : Response.json({ id: "album-1" })));

    const fallback = dialog.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]');
    if (scenario === "failed") {
      expect(tab.close).toHaveBeenCalledOnce();
      expect(tab.location.replace).not.toHaveBeenCalled();
      expect(fallback).toBeNull();
      expect(buttonByText(dialog, "Salvar PIN").disabled).toBe(false);
      return;
    }
    const url = new URL(fallback!.href);
    expect(`${url.origin}${url.pathname}`).toBe("https://wa.me/5511912345678");
    expect(url.searchParams.get("text")).toContain(link);
    expect(url.searchParams.get("text")).not.toContain(pin);
    expect(fallback!.target).toBe("_blank");
    expect(fallback!.rel).toBe("noopener noreferrer");
    if (scenario === "opened") {
      expect(tab.opener).toBeNull();
      expect(tab.location.replace).toHaveBeenCalledWith(fallback!.href);
    }
    await act(async () => buttonByText(dialog, "Copiar PIN").click());
    expect(writeText).toHaveBeenCalledWith(pin);
  });

  it("filtra por protocolo exato ignorando caixa, espaços e # inicial", async () => {
    await act(async () => root.render(<CrmKanban />));
    await flush();

    await typeSearch(container, "  #quote-abc123  ");

    expect(container.textContent).toContain("Ana Souza");
    expect(container.textContent).not.toContain("Bruno Lima");
    expect(container.querySelector('[data-protocol="QUOTE-XYZ999"]')).toBeNull();
    expect(container.textContent).toContain('1 resultado para "quote-abc123"');
  });

  it("aceita protocolo parcial, nome ou e-mail e informa quando não há resultados", async () => {
    await act(async () => root.render(<CrmKanban />));
    await flush();

    await typeSearch(container, "xyz9");
    expect(container.textContent).toContain("Bruno Lima");
    expect(container.textContent).not.toContain("Ana Souza");
    expect(container.textContent).toContain('1 resultado para "xyz9"');

    await typeSearch(container, "ANA@EXAMPLE");
    expect(container.textContent).toContain("Ana Souza");
    expect(container.textContent).not.toContain("Bruno Lima");

    await typeSearch(container, "inexistente");
    expect(container.textContent).toContain("0 resultados para \"inexistente\"");
    expect(container.querySelectorAll("article")).toHaveLength(0);
  });

  it("limpa o filtro e restaura todos os cards", async () => {
    await act(async () => root.render(<CrmKanban />));
    await flush();

    await typeSearch(container, "QUOTE-ABC123");
    expect(container.querySelectorAll("article")).toHaveLength(1);

    await act(async () => buttonByText(container, "Limpar").click());

    expect(searchInput(container).value).toBe("");
    expect(container.querySelectorAll("article")).toHaveLength(2);
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(
      Array.from(container.querySelectorAll("button")).some(
        (button) => button.textContent?.trim() === "Limpar",
      ),
    ).toBe(false);
  });
});
