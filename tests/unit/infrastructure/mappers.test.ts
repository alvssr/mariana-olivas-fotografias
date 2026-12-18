import { describe, expect, it, vi } from "vitest";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { quoteRequestFromRow } from "@/infrastructure/db/mappers";
import type { QuoteRequestRow } from "@/infrastructure/db/schema";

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
