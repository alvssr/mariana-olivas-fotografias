// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminQuoteRequest } from "@/application/dtos/admin";
import type { AdminProposal } from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { ProposalPrepModal } from "@/presentation/components/admin/crm/proposal-prep-modal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const quote: AdminQuoteRequest = {
  id: "quote-1",
  clientName: "Ana Souza",
  email: "ana@example.com",
  phone: "11912345678",
  eventType: "Casamento",
  eventDate: "2026-09-12T12:00:00.000Z",
  eventTime: "16:30",
  location: "São Paulo",
  message: "Cerimônia ao ar livre",
  status: QuoteRequestStatus.NEW,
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
    { description: "Deslocamento e adicionais", quantity: 1, unitPriceCents: 50000, subtotalCents: 50000 },
  ],
  subtotalCents: 450000,
  discountCents: 30000,
  totalCents: 420000,
  depositCents: 100000,
  paymentTerms: "Saldo na entrega",
  deadlineDays: 30,
  serviceType: "Casamento",
  durationMinutes: 480,
  includedPhotos: 300,
  extraPhotoPriceCents: 4500,
  travelFeeCents: 50000,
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

function buttonByText(container: HTMLElement, label: string): HTMLButtonElement {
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

describe("ProposalPrepModal", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("salva rascunho com PIN na criação sem chamar o envio e sem exibir ação de e-mail", async () => {
    const onSaved = vi.fn();
    const onProposalSent = vi.fn();
    const onProposalAccess = vi.fn();
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/admin/proposals" && init?.method === "POST") {
        return Response.json({
          id: "proposal-1",
          quoteRequestId: "quote-1",
          publicCode: "PROP-ABC123",
          pin: "K7M2Q9",
          title: "Pacote Casamento",
          status: ProposalStatus.DRAFT,
          items: draftProposal.items,
          subtotalCents: 450000,
          discountCents: 30000,
          totalCents: 420000,
          depositCents: 0,
          paymentTerms: "",
          deadlineDays: 15,
          serviceType: "Casamento",
          durationMinutes: 0,
          includedPhotos: 0,
          extraPhotoPriceCents: 0,
          travelFeeCents: 0,
          scopeNotes: "",
          paymentCondition: "Pix",
          expiresAt: "2099-06-01T23:59:59.000Z",
          createdAt: "2026-05-01T12:00:00.000Z",
        }, { status: 201 });
      }
      throw new Error(`Requisição inesperada: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => {
      root.render(
        <ProposalPrepModal
          quote={quote}
          proposal={null}
          onClose={vi.fn()}
          onSaved={onSaved}
          onProposalSent={onProposalSent}
          onProposalAccess={onProposalAccess}
        />,
      );
    });

    const baseInput = container.querySelector<HTMLInputElement>('input[name="baseValue"]')!;
    const locationInput = container.querySelector<HTMLInputElement>('input[name="eventLocation"]')!;
    expect(locationInput.value).toBe("São Paulo");
    expect(container.textContent).toContain("Cerimônia ao ar livre");
    expect(container.querySelector<HTMLTextAreaElement>('textarea[name="includedScope"]')?.value).toBe("");
    expect(container.textContent).not.toContain("Arquivos brutos (RAW)");
    await act(async () => setInputValue(baseInput, "1500,00"));
    await act(async () => setInputValue(locationInput, "Rua das Flores, 123"));

    await act(async () => buttonByText(container, "Salvar rascunho").click());
    await act(async () => buttonByText(container, "Confirmar").click());
    await flush();

    const calledUrls = fetchMock.mock.calls.map(([path]) => path);
    expect(calledUrls).toEqual(["/api/admin/proposals"]);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({
      serviceDetails: { eventLocation: "Rua das Flores, 123", eventTime: "16:30" },
      scopeNotes: "",
    });
    expect(body.serviceDetails).not.toHaveProperty("includesRaw");
    expect(calledUrls).not.toContain("/api/admin/proposals/send");
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onProposalSent).not.toHaveBeenCalled();

    expect(container.textContent).toContain("Copiar link / código / PIN");
    expect(container.textContent).toContain("Enviar por WhatsApp");
    expect(container.textContent).toContain("K7M2Q9");
    expect(container.textContent).toContain("Copiar PIN");
    expect(onProposalAccess).toHaveBeenCalledWith({
      proposalId: "proposal-1",
      publicCode: "PROP-ABC123",
      pin: "K7M2Q9",
    });
    expect(container.textContent).not.toContain("Enviar por E-mail");
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it("confirma o envio real e chama onProposalSent somente após a resposta de sucesso", async () => {
    const onSaved = vi.fn();
    const onProposalSent = vi.fn();
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/admin/proposals/proposal-1" && init?.method === "PATCH") {
        return Response.json(draftProposal);
      }
      if (path === "/api/admin/proposals/send" && init?.method === "POST") {
        return Response.json({
          id: "proposal-1",
          status: ProposalStatus.SENT,
          sentAt: "2026-05-02T12:00:00.000Z",
          pin: "A2B3C4",
        });
      }
      throw new Error(`Requisição inesperada: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => {
      root.render(
        <ProposalPrepModal
          quote={{ ...quote, linkedProposalId: "proposal-1" }}
          proposal={draftProposal}
          onClose={vi.fn()}
          onSaved={onSaved}
          onProposalSent={onProposalSent}
        />,
      );
    });

    await act(async () => buttonByText(container, "Gerar e enviar proposta").click());
    await act(async () => buttonByText(container, "Confirmar envio").click());
    await flush();

    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      "/api/admin/proposals/proposal-1",
      "/api/admin/proposals/send",
    ]);
    expect(onProposalSent).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Copiar código");
    expect(container.textContent).toContain("Copiar PIN");
    expect(container.textContent).toContain("A2B3C4");
    expect(container.textContent).not.toContain("Enviar por E-mail");
  });

  it("não chama onProposalSent quando o envio falha", async () => {
    const onSaved = vi.fn();
    const onProposalSent = vi.fn();
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/admin/proposals/proposal-1" && init?.method === "PATCH") {
        return Response.json(draftProposal);
      }
      if (path === "/api/admin/proposals/send") {
        return Response.json({ message: "Falha ao enviar." }, { status: 500 });
      }
      throw new Error(`Requisição inesperada: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => {
      root.render(
        <ProposalPrepModal
          quote={{ ...quote, linkedProposalId: "proposal-1" }}
          proposal={draftProposal}
          onClose={vi.fn()}
          onSaved={onSaved}
          onProposalSent={onProposalSent}
        />,
      );
    });

    await act(async () => buttonByText(container, "Gerar e enviar proposta").click());
    await act(async () => buttonByText(container, "Confirmar envio").click());
    await flush();

    expect(container.textContent).toContain("Falha ao enviar.");
    expect(onProposalSent).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("fechar ou cancelar o modal não dispara requisições nem callbacks de salvamento", async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const onProposalSent = vi.fn();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => {
      root.render(
        <ProposalPrepModal
          quote={quote}
          proposal={null}
          onClose={onClose}
          onSaved={onSaved}
          onProposalSent={onProposalSent}
        />,
      );
    });

    await act(async () => buttonByText(container, "Fechar").click());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onProposalSent).not.toHaveBeenCalled();
  });
});
