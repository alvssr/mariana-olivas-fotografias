import { describe, expect, it } from "vitest";
import type { AdminQuoteRequest } from "@/application/dtos/admin";
import type { AdminProposal } from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import * as proposalPrep from "@/presentation/components/admin/crm/proposal-prep";
import {
  buildProposalItems,
  buildProposalPayload,
  buildProposalPublicPath,
  buildProposalPublicUrl,
  buildProposalShareMessage,
  buildProposalWhatsAppUrl,
  calculateProposalTotals,
  cardProposalCtaLabel,
  defaultExpirationDate,
  formatCentsForInput,
  fromDateInputToIso,
  isProposalPrepColumn,
  parseCurrencyToCents,
  proposalPrepValuesFrom,
  shouldOpenProposalModalOnMove,
  toDateInputValue,
  validateProposalPrep,
  type ProposalPrepValues,
} from "@/presentation/components/admin/crm/proposal-prep";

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

const proposal: AdminProposal = {
  id: "proposal-1",
  quoteRequestId: "quote-1",
  publicCode: "PROP-ABC123",
  title: "Pacote Casamento",
  status: ProposalStatus.SENT,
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
  expiresAt: "2026-06-01T23:59:59.000Z",
  createdAt: "2026-05-01T12:00:00.000Z",
  sentAt: "2026-05-02T12:00:00.000Z",
  acceptedAt: null,
  declinedAt: null,
  counterProposalMessage: null,
  counterProposedAt: null,
};

function validValues(overrides: Partial<ProposalPrepValues> = {}): ProposalPrepValues {
  return {
    ...proposalPrepValuesFrom(quote, proposal),
    title: "Pacote Casamento",
    serviceType: "Casamento",
    durationMinutes: 480,
    includedPhotos: 300,
    deadlineDays: 30,
    scopeNotes: "Cobertura completa",
    baseValueCents: 400000,
    extraPhotoPriceCents: 4500,
    discountCents: 30000,
    travelFeeCents: 50000,
    paymentCondition: "Pix",
    paymentTerms: "Sinal via Pix e saldo na entrega",
    depositCents: 100000,
    expiresAt: "2099-06-01",
    ...overrides,
  };
}

describe("cálculo e payload da proposta", () => {
  it("calcula subtotal, total e saldo em centavos inteiros", () => {
    expect(
      calculateProposalTotals({
        baseValueCents: 400000,
        travelFeeCents: 50000,
        additionalFeeCents: 20000,
        discountCents: 30000,
        depositCents: 100000,
      }),
    ).toEqual({
      subtotalCents: 470000,
      totalCents: 440000,
      remainingCents: 340000,
    });
  });

  it("monta itens do pacote e do deslocamento somente quando necessários", () => {
    expect(buildProposalItems(validValues({ additionalFeeCents: 20000 }))).toEqual([
      { description: "Pacote — Pacote Casamento", quantity: 1, unitPriceCents: 400000 },
      { description: "Taxa de deslocamento", quantity: 1, unitPriceCents: 50000 },
      { description: "Outros adicionais", quantity: 1, unitPriceCents: 20000 },
    ]);
    expect(
      buildProposalItems(validValues({ travelFeeCents: 0 })),
    ).toEqual([
      { description: "Pacote — Pacote Casamento", quantity: 1, unitPriceCents: 400000 },
    ]);
  });

  it("converte moeda digitada em reais para centavos e formata de volta", () => {
    expect(parseCurrencyToCents("1.500,50")).toBe(150050);
    expect(parseCurrencyToCents("1500")).toBe(150000);
    expect(parseCurrencyToCents("1500.50")).toBe(150050);
    expect(parseCurrencyToCents("R$ 2.000,00")).toBe(200000);
    expect(parseCurrencyToCents("")).toBe(0);
    expect(parseCurrencyToCents("-50,00")).toBeNaN();
    expect(parseCurrencyToCents("50 reais")).toBeNaN();
    expect(formatCentsForInput(150050)).toBe("1500,50");
  });

  it("valida campos obrigatórios, desconto, sinal e validade", () => {
    expect(validateProposalPrep(validValues())).toEqual([]);
    expect(validateProposalPrep(validValues({ title: "x" }))).toContain(
      "Informe o título/pacote da proposta.",
    );
    const values = validValues();
    expect(validateProposalPrep({
      ...values, serviceDetails: { ...values.serviceDetails, eventTime: "24:00" },
    })).toContain("Informe um horário válido no formato HH:mm.");
    expect(validateProposalPrep(validValues({ extraHourPriceCents: -1 })))
      .toContain("Informe um valor válido para a hora extra.");
    expect(validateProposalPrep(validValues({ baseValueCents: 0 }))).toContain(
      "Informe um valor base maior que zero.",
    );
    expect(
      validateProposalPrep(validValues({ discountCents: 500000 })),
    ).toContain("O desconto não pode exceder o valor base com adicionais.");
    expect(
      validateProposalPrep(validValues({ depositCents: 500000 })),
    ).toContain("O sinal não pode exceder o total da proposta.");
    expect(
      validateProposalPrep(validValues({ expiresAt: "2020-01-01" })),
    ).toContain("A validade deve ser uma data futura.");
  });

  it("monta o payload de criação/atualização com os detalhes do serviço", () => {
    const payload = buildProposalPayload(validValues());
    expect(payload).toMatchObject({
      title: "Pacote Casamento",
      serviceType: "Casamento",
      durationMinutes: 480,
      includedPhotos: 300,
      extraPhotoPriceCents: 4500,
      travelFeeCents: 50000,
      discountCents: 30000,
      depositCents: 100000,
      paymentCondition: "Pix",
      paymentTerms: "Sinal via Pix e saldo na entrega",
      scopeNotes: "Cobertura completa",
      deadlineDays: 30,
      expiresAt: "2099-06-01T23:59:59.000Z",
    });
    expect(payload.items).toHaveLength(2);
  });

  it("converte datas entre input e ISO e sugere validade futura", () => {
    expect(toDateInputValue("2026-06-01T23:59:59.000Z")).toBe("2026-06-01");
    expect(fromDateInputToIso("2026-06-01")).toBe("2026-06-01T23:59:59.000Z");
    expect(fromDateInputToIso("inválida")).toBe("");
    expect(defaultExpirationDate(new Date("2026-05-01T12:00:00.000Z"))).toBe(
      "2026-05-15",
    );
  });
});

describe("abertura do modal no CRM", () => {
  it("abre o modal ao mover para Proposta Enviada sem proposta ou com rascunho", () => {
    expect(
      shouldOpenProposalModalOnMove(QuoteRequestStatus.PROPOSAL_SENT, null),
    ).toBe(true);
    expect(
      shouldOpenProposalModalOnMove(
        QuoteRequestStatus.PROPOSAL_SENT,
        ProposalStatus.DRAFT,
      ),
    ).toBe(true);
    expect(
      shouldOpenProposalModalOnMove(
        QuoteRequestStatus.PROPOSAL_SENT,
        ProposalStatus.SENT,
      ),
    ).toBe(false);
    expect(
      shouldOpenProposalModalOnMove(QuoteRequestStatus.IN_REVIEW, null),
    ).toBe(false);
    expect(
      shouldOpenProposalModalOnMove(QuoteRequestStatus.WON, null),
    ).toBe(false);
  });

  it("habilita o CTA de proposta nas colunas Novo Orçamento, Em Análise e Proposta Enviada", () => {
    expect(isProposalPrepColumn(QuoteRequestStatus.NEW)).toBe(true);
    expect(isProposalPrepColumn(QuoteRequestStatus.IN_REVIEW)).toBe(true);
    expect(isProposalPrepColumn(QuoteRequestStatus.PROPOSAL_SENT)).toBe(true);
    expect(isProposalPrepColumn(QuoteRequestStatus.WON)).toBe(false);
    expect(isProposalPrepColumn(QuoteRequestStatus.LOST)).toBe(false);
    expect(cardProposalCtaLabel(false)).toBe("Preparar proposta");
    expect(cardProposalCtaLabel(true)).toBe("Editar / Enviar proposta");
  });

  it("pré-preenche o formulário com dados do lead e da proposta existente", () => {
    const fromProposal = proposalPrepValuesFrom(quote, proposal);
    expect(fromProposal).toMatchObject({
      title: "Pacote Casamento",
      serviceType: "Casamento",
      durationMinutes: 480,
      includedPhotos: 300,
      baseValueCents: 400000,
      serviceDetails: { finalDeliveryBusinessDays: null },
      travelFeeCents: 50000,
      extraPhotoPriceCents: 4500,
      discountCents: 30000,
      depositCents: 100000,
      paymentCondition: "Pix",
      expiresAt: "2026-06-01",
    });

    const fromQuote = proposalPrepValuesFrom(
      quote,
      null,
      new Date("2026-05-01T12:00:00.000Z"),
    );
    expect(fromQuote).toMatchObject({
      title: "Ensaio Casamento — Ana Souza",
      serviceType: "Casamento",
      scopeNotes: "",
      serviceDetails: { eventTime: "16:30", eventLocation: "São Paulo", includedScope: "" },
      baseValueCents: 0,
      expiresAt: "2026-05-15",
    });
    expect(fromQuote.serviceDetails).not.toHaveProperty("includesRaw");
  });
});

describe("código público, PIN e links de envio", () => {
  it("gera link direto de acompanhamento pelo código público", () => {
    expect(buildProposalPublicPath("PROP-ABC123")).toBe(
      "/proposta?codigo=PROP-ABC123",
    );
    expect(
      buildProposalPublicUrl("PROP-ABC123", "https://studio.test/"),
    ).toBe("https://studio.test/proposta?codigo=PROP-ABC123");
  });

  it("monta mensagem pronta com nome, código, link e PIN", () => {
    const message = buildProposalShareMessage({
      clientName: "Ana Souza",
      publicCode: "PROP-ABC123",
      link: "https://studio.test/proposta?codigo=PROP-ABC123",
      pin: "A2B3C4",
    });
    expect(message).toContain("Ana Souza");
    expect(message).toContain("PROP-ABC123");
    expect(message).toContain("https://studio.test/proposta?codigo=PROP-ABC123");
    expect(message).toContain("A2B3C4");
  });

  it("gera link de WhatsApp com mensagem codificada e não expõe envio por e-mail", () => {
    const message = buildProposalShareMessage({
      clientName: "Ana Souza",
      publicCode: "PROP-ABC123",
      link: "https://studio.test/proposta?codigo=PROP-ABC123",
      pin: "A2B3C4",
    });
    const whatsapp = buildProposalWhatsAppUrl("(11) 91234-5678", message);
    expect(whatsapp.startsWith("https://wa.me/5511912345678?text=")).toBe(true);
    expect(decodeURIComponent(whatsapp.split("?text=")[1]!)).toBe(message);
    expect(
      buildProposalWhatsAppUrl("+55 11 91234-5678", message).startsWith(
        "https://wa.me/5511912345678?text=",
      ),
    ).toBe(true);

    expect("buildProposalMailtoUrl" in proposalPrep).toBe(false);
  });
});
