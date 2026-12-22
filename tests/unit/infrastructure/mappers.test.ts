import { describe, expect, it, vi } from "vitest";
import { ProposalItem } from "@/domain/entities/proposal";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { Money } from "@/domain/value-objects/money";
import {
  proposalFromRow,
  proposalToRow,
  quoteRequestFromRow,
} from "@/infrastructure/db/mappers";
import type { QuoteRequestRow } from "@/infrastructure/db/schema";
import { aProposal } from "../../support/in-memory";

function aRow(overrides: Partial<QuoteRequestRow> = {}): QuoteRequestRow {
  return {
    id: "quote-legacy",
    clientName: "Ana Souza",
    email: ".ana@example.com",
    phone: "11912345678",
    eventType: "Casamento",
    eventDate: new Date("2026-09-12T12:00:00.000Z"),
    location: "São Paulo",
    message: "Quero fotos",
    status: QuoteRequestStatus.NEW,
    linkedProposalId: null,
    linkedGalleryId: null,
    createdAt: new Date("2026-05-01T12:00:00.000Z"),
    ...overrides,
  };
}

describe("quoteRequestFromRow", () => {
  it("reconstrói registro legado com e-mail inválido e sinaliza o problema", () => {
    const onLegacyEmail = vi.fn();

    const quote = quoteRequestFromRow(aRow(), { onLegacyEmail });

    expect(quote.email.value).toBe(".ana@example.com");
    expect(onLegacyEmail).toHaveBeenCalledOnce();
    expect(onLegacyEmail).toHaveBeenCalledWith({ quoteRequestId: "quote-legacy" });
  });

  it("não sinaliza e-mail válido como legado", () => {
    const onLegacyEmail = vi.fn();

    const quote = quoteRequestFromRow(
      aRow({ email: "Ana@Example.com" }),
      { onLegacyEmail },
    );

    expect(quote.email.value).toBe("ana@example.com");
    expect(onLegacyEmail).not.toHaveBeenCalled();
  });
});

describe("proposalToRow / proposalFromRow", () => {
  it("preserva plano comercial, código público e contra-proposta no round-trip", () => {
    const proposal = aProposal({
      publicCode: "PROP-ABC123",
      items: [
        ProposalItem.create({
          description: "Cobertura 8h",
          quantity: 2,
          unitPrice: Money.fromCents(200000),
        }),
        ProposalItem.create({
          description: "Álbum 30x30",
          quantity: 1,
          unitPrice: Money.fromCents(100000),
        }),
      ],
      discount: Money.fromCents(50000),
      total: Money.fromCents(450000),
      depositAmount: Money.fromCents(150000),
      paymentTerms: "50% no aceite, 50% na entrega",
      deadlineDays: 30,
    });
    proposal.send(new Date("2026-05-02T12:00:00.000Z"));
    proposal.counterPropose(
      "Podemos incluir o álbum impresso?",
      new Date("2026-05-03T12:00:00.000Z"),
    );

    const row = proposalToRow(proposal);
    expect(row.publicCode).toBe("PROP-ABC123");
    expect(row.discountCents).toBe(50000);
    expect(row.items).toEqual([
      { description: "Cobertura 8h", quantity: 2, unitPriceCents: 200000 },
      { description: "Álbum 30x30", quantity: 1, unitPriceCents: 100000 },
    ]);

    const restored = proposalFromRow(row);

    expect(restored.publicCode).toBe("PROP-ABC123");
    expect(restored.items).toHaveLength(2);
    expect(restored.subtotal.toCents()).toBe(500000);
    expect(restored.discount.toCents()).toBe(50000);
    expect(restored.total.toCents()).toBe(450000);
    expect(restored.paymentTerms).toBe("50% no aceite, 50% na entrega");
    expect(restored.deadlineDays).toBe(30);
    expect(restored.counterProposalMessage).toBe(
      "Podemos incluir o álbum impresso?",
    );
    expect(restored.counterProposedAt?.toISOString()).toBe(
      "2026-05-03T12:00:00.000Z",
    );
  });

  it("tolera itens legados inválidos no JSON sem quebrar a leitura", () => {
    const row = proposalToRow(aProposal({ publicCode: "PROP-LEG123" }));
    const restored = proposalFromRow({
      ...row,
      items: [
        { description: "Válido", quantity: 1, unitPriceCents: 500000 },
        { description: 123, quantity: 1, unitPriceCents: 1000 },
        { description: "Sem preço", quantity: 1 },
        null,
      ],
    });

    expect(restored.items).toHaveLength(1);
    expect(restored.items[0]?.description).toBe("Válido");
  });
});
