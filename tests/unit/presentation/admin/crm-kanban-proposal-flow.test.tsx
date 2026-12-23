// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminQuoteRequest } from "@/application/dtos/admin";
import type { AdminProposal } from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { CrmKanban } from "@/presentation/components/admin/crm/crm-kanban";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const baseQuote: AdminQuoteRequest = {
  id: "quote-1",
  clientName: "Ana Souza",
  email: "ana@example.com",
  phone: "11912345678",
  eventType: "Casamento",
  eventDate: "2026-09-12T12:00:00.000Z",
  location: "São Paulo",
  message: "Cerimônia ao ar livre",
  status: QuoteRequestStatus.IN_REVIEW,
  linkedProposalId: null,
  createdAt: "2026-05-01T12:00:00.000Z",
};

const draftProposal: AdminProposal = {
  id: "proposal-1",
  quoteRequestId: "quote-1",
  publicCode: "PROP-ABC123",
  title: "Pacote Casamento",
  status: ProposalStatus.DRAFT,
  items: [
    { description: "Pacote — Casamento", quantity: 1, unitPriceCents: 400000, subtotalCents: 400000 },
  ],
  subtotalCents: 400000,
  discountCents: 0,
  totalCents: 400000,
  depositCents: 100000,
  paymentTerms: "",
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
  sentAt: null,
  acceptedAt: null,
  declinedAt: null,
  counterProposalMessage: null,
  counterProposedAt: null,
};

const metrics = {
  totalProposals: 0,
  openCount: 0,
  openValueCents: 0,
  acceptedCount: 0,
  closedRevenueCents: 0,
  averageTicketCents: 0,
  conversionRatePct: 0,
  byStatus: [],
};

function proposalsPayload(proposals: AdminProposal[]) {
  return { items: proposals, metrics };
}

function buttonByText(container: ParentNode, label: string): HTMLButtonElement {
  const match = Array.from(container.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === label,
  );
  if (!match) throw new Error(`Botão não encontrado: ${label}`);
  return match;
}

function section(container: HTMLElement, label: string): HTMLElement {
  const match = Array.from(container.querySelectorAll("section")).find(
    (element) => element.getAttribute("aria-label") === label,
  );
  if (!match) throw new Error(`Coluna não encontrada: ${label}`);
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

describe("CrmKanban — transição estrita para Proposta Enviada", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("cancelar/fechar o modal de auto-abertura mantém a coluna original sem estado otimista", async () => {
    const quotesState = [{ ...baseQuote }];
    const fetchMock = vi.fn(async (path: string) => {
      if (path === "/api/admin/quotes") return Response.json({ items: quotesState });
      if (path === "/api/admin/proposals") return Response.json(proposalsPayload([]));
      throw new Error(`Requisição inesperada: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => root.render(<CrmKanban />));
    await flush();

    expect(section(container, "Em Análise").textContent).toContain("Ana Souza");
    await act(async () => buttonByText(section(container, "Em Análise"), "Proposta enviada").click());
    expect(container.textContent).toContain("Preparar proposta");

    await act(async () => buttonByText(container, "Fechar").click());
    await flush();

    expect(section(container, "Em Análise").textContent).toContain("Ana Souza");
    expect(section(container, "Proposta Enviada").textContent).not.toContain("Ana Souza");
    const urls = fetchMock.mock.calls.map(([path]) => path);
    expect(urls).not.toContain("/api/admin/quotes/status");
    expect(urls).not.toContain("/api/admin/proposals/send");
  });

  it("salvar rascunho vincula a proposta mas mantém o card na coluna atual", async () => {
    let quotesState = [{ ...baseQuote, status: QuoteRequestStatus.NEW }];
    let proposalsState: AdminProposal[] = [];
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/admin/quotes") return Response.json({ items: quotesState });
      if (path === "/api/admin/proposals") {
        if (init?.method === "POST") {
          proposalsState = [draftProposal];
          quotesState = [{ ...baseQuote, status: QuoteRequestStatus.NEW, linkedProposalId: "proposal-1" }];
          return Response.json({
            ...draftProposal,
            pin: "K7M2Q9",
            sentAt: undefined,
            acceptedAt: undefined,
            declinedAt: undefined,
            counterProposalMessage: undefined,
            counterProposedAt: undefined,
          }, { status: 201 });
        }
        return Response.json(proposalsPayload(proposalsState));
      }
      throw new Error(`Requisição inesperada: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => root.render(<CrmKanban />));
    await flush();

    await act(async () => buttonByText(section(container, "Novo Orçamento"), "Preparar proposta").click());
    const baseInput = container.querySelector<HTMLInputElement>('input[name="baseValue"]')!;
    await act(async () => setInputValue(baseInput, "1500,00"));
    await act(async () => buttonByText(container, "Salvar rascunho").click());
    await act(async () => buttonByText(container, "Confirmar").click());
    await flush();

    expect(section(container, "Novo Orçamento").textContent).toContain("Ana Souza");
    expect(section(container, "Novo Orçamento").textContent).toContain("Editar / Enviar proposta");
    expect(section(container, "Novo Orçamento").textContent).toContain("PROP-ABC123");
    expect(section(container, "Novo Orçamento").textContent).toContain("K7M2Q9");
    expect(
      section(container, "Novo Orçamento").querySelector('[data-proposal-total="proposal-1"]')?.textContent,
    ).toBe(new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(4000));
    expect(section(container, "Proposta Enviada").textContent).not.toContain("Ana Souza");
    const urls = fetchMock.mock.calls.map(([path]) => path);
    expect(urls).not.toContain("/api/admin/proposals/send");
    expect(urls).not.toContain("/api/admin/quotes/status");

    await act(async () => buttonByText(container, "Fechar").click());
    await flush();
    expect(section(container, "Novo Orçamento").querySelector('[data-proposal-pin="proposal-1"]')?.textContent).toBe("—");
    expect(JSON.stringify(window.sessionStorage)).not.toContain("K7M2Q9");
  });

  it("exige confirmação e mantém o lead em análise quando o envio falha", async () => {
    const linkedQuote = { ...baseQuote, linkedProposalId: draftProposal.id };
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/admin/quotes") return Response.json({ items: [linkedQuote] });
      if (path === "/api/admin/proposals") return Response.json(proposalsPayload([draftProposal]));
      if (path === "/api/admin/proposals/proposal-1" && init?.method === "PATCH") {
        return Response.json(draftProposal);
      }
      if (path === "/api/admin/proposals/send" && init?.method === "POST") {
        return Response.json({ message: "Não foi possível enviar." }, { status: 409 });
      }
      throw new Error(`Requisição inesperada: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => root.render(<CrmKanban />));
    await act(async () => buttonByText(section(container, "Em Análise"), "Proposta enviada").click());

    const formTitle = container.querySelector('input[name="proposalTitle"]');
    expect(document.activeElement).toBe(formTitle);
    const urls = () => fetchMock.mock.calls.map(([path]) => path);
    await act(async () => buttonByText(container, "Gerar e enviar proposta").click());
    expect(urls()).toEqual(["/api/admin/quotes", "/api/admin/proposals"]);

    await act(async () => buttonByText(container, "Confirmar envio").click());
    expect(urls()).toEqual([
      "/api/admin/quotes",
      "/api/admin/proposals",
      "/api/admin/proposals/proposal-1",
      "/api/admin/proposals/send",
    ]);
    expect(fetchMock.mock.calls.at(-1)?.[1]?.body).toBe(JSON.stringify({
      proposalId: draftProposal.id,
      issuePin: false,
    }));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Não foi possível enviar.");
    expect(section(container, "Em Análise").textContent).toContain("Ana Souza");
    expect(section(container, "Proposta Enviada").textContent).not.toContain("Ana Souza");
    expect(buttonByText(container, "Gerar e enviar proposta").disabled).toBe(false);
  });

  it("move o card para Proposta Enviada e recarrega métricas somente após o envio confirmado", async () => {
    let quotesState = [{ ...baseQuote, linkedProposalId: "proposal-1" }];
    let proposalsState: AdminProposal[] = [draftProposal];
    let resolveSend!: (response: Response) => void;
    const sendResponse = new Promise<Response>((resolve) => {
      resolveSend = resolve;
    });
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/admin/quotes") return Response.json({ items: quotesState });
      if (path === "/api/admin/proposals") return Response.json(proposalsPayload(proposalsState));
      if (path === "/api/admin/proposals/proposal-1" && init?.method === "PATCH") {
        return Response.json(draftProposal);
      }
      if (path === "/api/admin/proposals/send" && init?.method === "POST") {
        return sendResponse;
      }
      throw new Error(`Requisição inesperada: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => root.render(<CrmKanban />));
    await flush();

    await act(async () => buttonByText(section(container, "Em Análise"), "Proposta enviada").click());
    expect(container.textContent).toContain("Editar / Enviar proposta");

    await act(async () => buttonByText(container, "Gerar e enviar proposta").click());
    await act(async () => {
      buttonByText(container, "Confirmar envio").click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // Antes da resposta do envio real, o card permanece na coluna original.
    expect(section(container, "Em Análise").textContent).toContain("Ana Souza");
    expect(section(container, "Proposta Enviada").textContent).not.toContain("Ana Souza");
    const requestsBeforeSend = fetchMock.mock.calls.length;

    quotesState = [{ ...baseQuote, status: QuoteRequestStatus.PROPOSAL_SENT, linkedProposalId: "proposal-1" }];
    proposalsState = [{ ...draftProposal, status: ProposalStatus.SENT, sentAt: "2026-05-02T12:00:00.000Z" }];
    await act(async () => {
      resolveSend(Response.json({
        id: "proposal-1",
        status: ProposalStatus.SENT,
        sentAt: "2026-05-02T12:00:00.000Z",
        pin: "A2B3C4",
      }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await flush();

    expect(section(container, "Proposta Enviada").textContent).toContain("Ana Souza");
    expect(section(container, "Proposta Enviada").textContent).toContain("PROP-ABC123");
    expect(section(container, "Proposta Enviada").textContent).toContain("A2B3C4");
    expect(section(container, "Em Análise").textContent).not.toContain("Ana Souza");
    const urlsAfterSend = fetchMock.mock.calls.slice(requestsBeforeSend).map(([path]) => path);
    expect(urlsAfterSend).toContain("/api/admin/quotes");
    expect(urlsAfterSend).toContain("/api/admin/proposals");
    expect(fetchMock.mock.calls.map(([path]) => path)).not.toContain("/api/admin/quotes/status");
  });
});
