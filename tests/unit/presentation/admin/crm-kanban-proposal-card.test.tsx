// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminQuoteRequest } from "@/application/dtos/admin";
import type { AdminProposal, CrmProposalMetrics } from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { CrmKanban } from "@/presentation/components/admin/crm/crm-kanban";
import { buildProposalWhatsAppUrl } from "@/presentation/components/admin/crm/proposal-sharing";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const baseQuote: AdminQuoteRequest = {
  id: "QUOTE-ABC123",
  clientName: "Ana Souza",
  email: "ana@example.com",
  phone: "11912345678",
  eventType: "Casamento",
  eventDate: "2026-09-12T12:00:00.000Z",
  location: "São Paulo",
  message: "Cerimônia ao ar livre",
  status: QuoteRequestStatus.PROPOSAL_SENT,
  linkedProposalId: "proposal-1",
  createdAt: "2026-05-01T12:00:00.000Z",
};

const sentProposal: AdminProposal = {
  id: "proposal-1",
  quoteRequestId: "QUOTE-ABC123",
  publicCode: "PROP-ABC123",
  title: "Pacote Casamento",
  status: ProposalStatus.SENT,
  items: [
    { description: "Pacote — Casamento", quantity: 1, unitPriceCents: 120000, subtotalCents: 120000 },
  ],
  subtotalCents: 120000,
  discountCents: 0,
  totalCents: 120000,
  depositCents: 30000,
  paymentTerms: "Sinal via Pix",
  deadlineDays: 30,
  serviceType: "Casamento",
  durationMinutes: 480,
  includedPhotos: 300,
  extraPhotoPriceCents: 4500,
  travelFeeCents: 0,
  scopeNotes: "Cobertura completa",
  paymentCondition: "Pix",
  expiresAt: "2099-06-01T23:59:59.000Z",
  createdAt: "2026-05-01T12:00:00.000Z",
  sentAt: "2026-05-02T12:00:00.000Z",
  acceptedAt: null,
  declinedAt: null,
  counterProposalMessage: null,
  counterProposedAt: null,
};

const baseMetrics: CrmProposalMetrics = {
  totalProposals: 2,
  openCount: 1,
  openValueCents: 120000,
  acceptedCount: 1,
  closedRevenueCents: 240000,
  averageTicketCents: 240000,
  conversionRatePct: 50,
  byStatus: [],
};

function proposalsPayload(
  proposals: AdminProposal[],
  metrics: CrmProposalMetrics = baseMetrics,
) {
  return { items: proposals, metrics };
}

function buttonByLabel(container: ParentNode, label: string): HTMLButtonElement {
  const match = container.querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"]`,
  );
  if (!match) throw new Error(`Botão não encontrado: ${label}`);
  return match;
}

function metricValue(container: HTMLElement, label: string): string | undefined {
  const term = Array.from(container.querySelectorAll("dt")).find(
    (element) => element.textContent?.trim() === label,
  );
  return term?.parentElement?.querySelector("dd")?.textContent ?? undefined;
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("CrmKanban — bloco da proposta no card", () => {
  let container: HTMLDivElement;
  let root: Root;
  const writeText = vi.fn(async () => undefined);

  beforeEach(() => {
    window.sessionStorage.clear();
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("exibe código, PIN, valor total e sinal em pt-BR, copia e alterna visibilidade do PIN", async () => {
    vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/admin/quotes") return Response.json({ items: [baseQuote] });
      if (path === "/api/admin/proposals") {
        return Response.json(proposalsPayload([sentProposal]));
      }
      if (path === "/api/admin/proposals/send" && init?.method === "POST") {
        return Response.json({
          id: "proposal-1",
          status: ProposalStatus.SENT,
          sentAt: "2026-05-02T12:00:00.000Z",
          pin: "K7M2Q9",
        });
      }
      throw new Error(`Requisição inesperada: ${path}`);
    }));

    await act(async () => root.render(<CrmKanban />));
    await flush();

    const card = container.querySelector<HTMLElement>('[data-protocol="QUOTE-ABC123"]')!;
    expect(card.querySelector('[data-proposal-pin="proposal-1"]')?.textContent).toBe("—");
    await act(async () => buttonByLabel(card, "Regenerar PIN de PROP-ABC123").click());
    await flush();

    const block = card.querySelector<HTMLElement>('[data-proposal-block="proposal-1"]');
    expect(block).not.toBeNull();
    expect(block?.textContent).toContain("PROP-ABC123");
    expect(card.querySelector('[data-proposal-pin="proposal-1"]')?.textContent).toBe("K7M2Q9");
    expect(card.querySelector('[data-proposal-total="proposal-1"]')?.textContent).toBe(
      brl.format(1200),
    );
    expect(card.querySelector('[data-proposal-deposit="proposal-1"]')?.textContent).toBe(
      brl.format(300),
    );
    expect(
      card.querySelector('[data-proposal-total="proposal-1"]')?.textContent?.replace(/\u00a0/g, " "),
    ).toBe("R$ 1.200,00");
    expect(
      card.querySelector('[data-proposal-deposit="proposal-1"]')?.textContent?.replace(/\u00a0/g, " "),
    ).toBe("R$ 300,00");

    expect(metricValue(container, "Pipeline aberto")).toBe(brl.format(1200));
    expect(metricValue(container, "Valor das propostas aceitas")).toBe(brl.format(2400));
    expect(metricValue(container, "Ticket médio")).toBe(brl.format(2400));

    await act(async () => {
      buttonByLabel(card, "Copiar código da proposta PROP-ABC123").click();
    });
    expect(writeText).toHaveBeenCalledWith("PROP-ABC123");
    expect(buttonByLabel(card, "Copiar código da proposta PROP-ABC123").textContent).toBe("Copiado");

    await act(async () => {
      buttonByLabel(card, "Ocultar PIN de PROP-ABC123").click();
    });
    expect(card.querySelector('[data-proposal-pin="proposal-1"]')?.textContent).toBe("••••••");

    await act(async () => {
      buttonByLabel(card, "Mostrar PIN de PROP-ABC123").click();
    });
    expect(card.querySelector('[data-proposal-pin="proposal-1"]')?.textContent).toBe("K7M2Q9");

    await act(async () => {
      buttonByLabel(card, "Copiar PIN de PROP-ABC123").click();
    });
    expect(writeText).toHaveBeenCalledWith("K7M2Q9");
  });

  it("regenera o PIN no card sem persistir em sessionStorage", async () => {
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/admin/quotes") return Response.json({ items: [baseQuote] });
      if (path === "/api/admin/proposals") {
        return Response.json(proposalsPayload([sentProposal]));
      }
      if (path === "/api/admin/proposals/send" && init?.method === "POST") {
        return Response.json({
          id: "proposal-1",
          status: ProposalStatus.SENT,
          sentAt: "2026-05-02T12:00:00.000Z",
          pin: "H7J2K9",
        });
      }
      throw new Error(`Requisição inesperada: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => root.render(<CrmKanban />));
    await flush();

    const card = container.querySelector<HTMLElement>('[data-protocol="QUOTE-ABC123"]')!;
    expect(card.querySelector('[data-proposal-pin="proposal-1"]')?.textContent).toBe("—");

    const regenerate = buttonByLabel(card, "Regenerar PIN de PROP-ABC123");
    expect(regenerate.textContent).toBe("Regenerar PIN");
    await act(async () => regenerate.click());
    await flush();

    const sendCall = fetchMock.mock.calls.find(
      ([path]) => path === "/api/admin/proposals/send",
    );
    expect(sendCall).toBeDefined();
    expect(JSON.parse(String(sendCall?.[1]?.body))).toEqual({
      proposalId: "proposal-1",
      issuePin: true,
    });
    expect(card.querySelector('[data-proposal-pin="proposal-1"]')?.textContent).toBe("H7J2K9");
    expect(JSON.stringify(window.sessionStorage)).not.toContain("H7J2K9");

    // Recarregar o componente não recupera o PIN: ele existe apenas em memória.
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(<CrmKanban />));
    await flush();
    const reloadedCard = container.querySelector<HTMLElement>('[data-protocol="QUOTE-ABC123"]')!;
    expect(reloadedCard.querySelector('[data-proposal-pin="proposal-1"]')?.textContent).toBe("—");
  });

  it("exibe o telefone do lead como link do WhatsApp formatado, sem mensagem quando a proposta não foi aceita", async () => {
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      if (path === "/api/admin/quotes") return Response.json({ items: [baseQuote] });
      if (path === "/api/admin/proposals") {
        return Response.json(proposalsPayload([sentProposal]));
      }
      throw new Error(`Requisição inesperada: ${path}`);
    }));

    await act(async () => root.render(<CrmKanban />));
    await flush();

    const card = container.querySelector<HTMLElement>('[data-protocol="QUOTE-ABC123"]')!;
    const link = card.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]')!;
    expect(link).not.toBeNull();
    expect(link.textContent).toContain("(11) 91234-5678");
    expect(link.href).toBe("https://wa.me/5511912345678");
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
    expect(link.title).toBe("Abrir conversa no WhatsApp");
    expect(card.querySelector('a[href^="/admin/crm/contratos/"]')).toBeNull();
  });

  it("pré-preenche a mensagem de WhatsApp quando a proposta está aceita com sinal", async () => {
    const acceptedQuote = { ...baseQuote, status: QuoteRequestStatus.WON };
    const acceptedProposal = { ...sentProposal, status: ProposalStatus.ACCEPTED };
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      if (path === "/api/admin/quotes") return Response.json({ items: [acceptedQuote] });
      if (path === "/api/admin/proposals") {
        return Response.json(proposalsPayload([acceptedProposal]));
      }
      throw new Error(`Requisição inesperada: ${path}`);
    }));

    await act(async () => root.render(<CrmKanban />));
    await flush();

    const card = container.querySelector<HTMLElement>('[data-protocol="QUOTE-ABC123"]')!;
    expect(card.querySelector('a[href="/admin/crm/contratos/proposal-1"]')?.textContent).toBe("Editar contrato");
    const link = card.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]')!;
    expect(link).not.toBeNull();
    expect(link.href).toBe(
      buildProposalWhatsAppUrl(
        "11912345678",
        "Olá, Ana Souza! Aqui é da Mariana Olivas Fotografias. Confirmamos o aceite da proposta PROP-ABC123 e o pagamento do sinal — vamos combinar os próximos passos da reserva?",
      ),
    );
    const url = new URL(link.href);
    expect(url.origin + url.pathname).toBe("https://wa.me/5511912345678");
    expect(url.searchParams.get("text")).toBe(
      "Olá, Ana Souza! Aqui é da Mariana Olivas Fotografias. Confirmamos o aceite da proposta PROP-ABC123 e o pagamento do sinal — vamos combinar os próximos passos da reserva?",
    );
  });
});

describe("buildProposalWhatsAppUrl", () => {
  it("limpa a formatação, garante o DDI 55 e omite a mensagem quando ausente", () => {
    expect(buildProposalWhatsAppUrl("+55 (11) 91234-5678")).toBe(
      "https://wa.me/5511912345678",
    );
    expect(buildProposalWhatsAppUrl("(11) 91234-5678", "Oi & tudo bem?"))
      .toBe("https://wa.me/5511912345678?text=Oi%20%26%20tudo%20bem%3F");
  });
});
